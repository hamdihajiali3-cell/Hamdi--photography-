import { createLiveApi, liveSettings } from './hamdi-live.mjs';

const MAX_BODY_BYTES = 2048;
const WAIT_MS = 180000;
const MAX_WAITING = 200;
const MAX_PER_IP = 10;
const RETRY_MS = 5000;
// The provider request has a 12-second timeout. A longer durable lease also
// recovers a claim left behind by a terminated Worker without rapid retries.
const PENDING_STALE_MS = 30000;
const STORAGE_KEY = 'voice-quota-v1';
const GLOBAL_GUARD_NAME = 'hamdi-ai-voice-global-v1';
const PUBLIC_ERRORS = new Set([
  'voice-not-configured', 'same-origin-required', 'json-required', 'invalid-json',
  'consent-required', 'unexpected-fields', 'pilot-limit', 'invalid-server-config',
  'provider-quota', 'provider-unavailable', 'invalid-provider-response',
  'provider-key-rejected', 'provider-permission', 'provider-model-unavailable',
  'provider-model-not-found', 'provider-auth', 'provider-forbidden',
  'provider-model', 'provider-network',
]);

function json(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    },
  });
}

function settingsFor(env) {
  const settings = liveSettings(env);
  // Durable counters are integers even when a dashboard value contains decimals.
  return { ...settings, daily: Math.min(10000, Math.max(1, Math.floor(settings.daily))), concurrent: Math.min(5, Math.max(1, Math.floor(Number(env.VOICE_CONCURRENT) || 5))) };
}

function validServerConfig(settings) {
  return /^[a-zA-Z0-9._-]+$/.test(settings.model)
    && ['v1alpha', 'v1beta'].includes(settings.version);
}

function statusResponse(settings, guardReady = true) {
  return json({
    configured: guardReady && settings.enabled && Boolean(settings.key) && validServerConfig(settings),
    maxSeconds: settings.seconds,
    pilot: true,
  });
}

function isVoiceRoute(url, method) {
  return (url.pathname === '/api/status' && method === 'GET')
    || (['/api/live-token','/api/live-release'].includes(url.pathname) && method === 'POST');
}

// The public Worker forwards the original URL and headers. The Durable Object
// never accepts a client-supplied upstream URL or proxies an arbitrary target.
export async function handleVoiceRequest(request, env) {
  const url = new URL(request.url);
  if (!isVoiceRoute(url, request.method)) return json({ error: 'not-found' }, 404);
  const settings = settingsFor(env);
  // The read-only status is derived entirely from env configuration.
  // Bypass the globally shared Durable Object so frequent page readiness
  // checks cannot contend with quota-protected voice session admissions.
  if (url.pathname === '/api/status') {
    return statusResponse(settings, Boolean(env.VOICE_SESSION_GUARD));
  }
  if (!env.VOICE_SESSION_GUARD) return json({ error: 'voice-not-configured' }, 503);
  try {
    const id = env.VOICE_SESSION_GUARD.idFromName(GLOBAL_GUARD_NAME);
    return await env.VOICE_SESSION_GUARD.get(id).fetch(request);
  } catch {
    return json({ error: 'voice-temporarily-unavailable' }, 503);
  }
}

async function boundedJson(request) {
  const length = Number(request.headers.get('content-length'));
  if (Number.isFinite(length) && length > MAX_BODY_BYTES) {
    return { error: 'payload-too-large', status: 413 };
  }
  if (!request.body) return { error: 'invalid-json', status: 400 };
  const reader = request.body.getReader();
  const chunks = [];
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_BODY_BYTES) {
        await reader.cancel().catch(() => {});
        return { error: 'payload-too-large', status: 413 };
      }
      chunks.push(value);
    }
    const data = new Uint8Array(bytes);
    let offset = 0;
    for (const chunk of chunks) { data.set(chunk, offset); offset += chunk.byteLength; }
    return { body: JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(data)) };
  } catch {
    return { error: 'invalid-json', status: 400 };
  } finally {
    reader.releaseLock();
  }
}

function quotaState(raw, now) {
  const day = new Date(now).toISOString().slice(0, 10);
  const used = raw?.day === day && Number.isSafeInteger(raw.used) && raw.used >= 0 ? raw.used : 0;
  const entries = Array.isArray(raw?.entries) ? raw.entries.filter(e =>
    typeof e?.id === 'string' && typeof e.owner === 'string' && ['waiting','pending','active'].includes(e.stage) && Number.isFinite(e.expires) && e.expires > now
  ) : [];
  // Respect a pending admission left behind by the previous version until it expires.
  const legacy = raw?.pending;
  if (typeof legacy?.id === 'string' && Number.isFinite(legacy.at) && now-legacy.at<PENDING_STALE_MS && !entries.some(e=>e.id===legacy.id)) {
    entries.unshift({id:legacy.id,owner:'legacy',stage:'pending',expires:legacy.at+PENDING_STALE_MS});
  }
  return {day,used,entries,backoffUntil:Number.isFinite(raw?.backoffUntil)&&raw.backoffUntil>now?raw.backoffUntil:0};
}
const validTicket = id => typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
async function ownerKey(request,secret){
  const input=new TextEncoder().encode(secret+'|'+(request.headers.get('cf-connecting-ip')||'unknown'));
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',input)),b=>b.toString(16).padStart(2,'0')).join('');
}

export class VoiceSessionGuard {
  constructor(ctx, env, dependencies = {}) {
    this.ctx = ctx;
    this.env = env;
    // Optional injected functions are used only by the local mock tests.
    this.fetchImpl = dependencies.fetch || fetch;
    this.now = dependencies.now || Date.now;
    this.uuid = dependencies.uuid || (() => crypto.randomUUID());
  }

  async claim(settings, ticket, owner) {
    const now = this.now();
    return this.ctx.storage.transaction(async storage => {
      const state = quotaState(await storage.get(STORAGE_KEY), now);
      const save = async result => { await storage.put(STORAGE_KEY,state); return result; };
      let entry;
      if (ticket) {
        entry = state.entries.find(e=>e.id===ticket);
        if (!entry || entry.owner!==owner) return save({error:'queue-expired',status:410});
        if (entry.stage!=='waiting') return save({error:'queue-ticket-used',status:409});
      }
      if (state.used>=settings.daily) {
        if(entry)state.entries=state.entries.filter(e=>e.id!==entry.id);
        return save({error:'pilot-limit',status:429});
      }
      if (!entry) {
        if (state.entries.filter(e=>e.owner===owner).length>=MAX_PER_IP) return save({error:'pilot-limit',status:429});
        if (state.entries.filter(e=>e.stage==='waiting').length>=MAX_WAITING) return save({error:'queue-full',status:503});
        entry={id:this.uuid(),owner,stage:'waiting',expires:now+WAIT_MS};
        state.entries.push(entry);
      }
      const waiting=state.entries.filter(e=>e.stage==='waiting');
      const inflight=state.entries.filter(e=>e.stage==='pending').length;
      const occupied=state.entries.length-waiting.length;
      if(waiting[0]!==entry||occupied>=settings.concurrent||state.used+inflight>=settings.daily||state.backoffUntil>now){
        return save({queued:true,ticket:entry.id,position:waiting.indexOf(entry)+1,retryAfterMs:RETRY_MS});
      }
      entry.stage='pending';entry.expires=now+PENDING_STALE_MS;
      return save({id:entry.id});
    });
  }

  async finish(id, successful, settings, providerQuota=false) {
    const now=this.now();
    return this.ctx.storage.transaction(async storage=>{
      const state=quotaState(await storage.get(STORAGE_KEY),now);
      const entry=state.entries.find(e=>e.id===id&&e.stage==='pending');
      if(!entry)return false;
      const accepted=successful&&state.used<settings.daily;
      if(accepted){state.used++;entry.stage='active';entry.expires=now+(settings.seconds+65)*1000;}
      else state.entries=state.entries.filter(e=>e.id!==id);
      if(providerQuota)state.backoffUntil=now+30000;
      await storage.put(STORAGE_KEY,state);
      return accepted;
    });
  }

  async release(id) {
    const now=this.now();
    return this.ctx.storage.transaction(async storage=>{
      const state=quotaState(await storage.get(STORAGE_KEY),now);
      state.entries=state.entries.filter(e=>e.id!==id);
      await storage.put(STORAGE_KEY,state);
    });
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (!isVoiceRoute(url, request.method)) return json({ error: 'not-found' }, 404);
    const settings = settingsFor(this.env);
    if (url.pathname === '/api/status') return statusResponse(settings);
    if (!settings.enabled || !settings.key) return json({ error: 'voice-not-configured' }, 503);
    if (!validServerConfig(settings)) return json({ error: 'invalid-server-config' }, 503);
    if (request.headers.get('origin') !== url.origin
      || request.headers.get('sec-fetch-site') === 'cross-site') {
      return json({ error: 'same-origin-required' }, 403);
    }
    if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
      return json({ error: 'json-required' }, 415);
    }
    const parsed = await boundedJson(request);
    if (parsed.error) return json({ error: parsed.error }, parsed.status);
    const body = parsed.body;
    if(url.pathname==='/api/live-release'){
      if(!body||!validTicket(body.ticket)||Object.keys(body).length!==1)return json({error:'invalid-ticket'},400);
      try{await this.release(body.ticket);return json({ok:true});}
      catch{return json({error:'voice-temporarily-unavailable'},503);}
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)
      || body.adult !== true || body.consent !== true || !['ar', 'tr'].includes(body.language)) {
      return json({ error: 'consent-required' }, 400);
    }
    if (Object.keys(body).some(key => !['adult', 'consent', 'language','ticket'].includes(key))) {
      return json({ error: 'unexpected-fields' }, 400);
    }

    if(body.ticket!==undefined&&!validTicket(body.ticket))return json({error:'invalid-ticket'},400);
    let claim;
    try { claim = await this.claim(settings,body.ticket,await ownerKey(request,settings.key)); }
    catch { return json({ error: 'voice-temporarily-unavailable' }, 503); }
    if(claim.error)return json({error:claim.error},claim.status);
    if(claim.queued)return json(claim,202);
    const claimId=claim.id;

    let result;
    try {
      const headers = new Headers(request.headers);
      headers.delete('content-length');
      headers.set('content-type', 'application/json');
      const validated = new Request(request.url, {
        method: 'POST', headers, body: JSON.stringify({adult:true,consent:true,language:body.language}), signal: request.signal,
      });
      // A new handler for each request leaves the persistent global quota solely
      // in durable storage, rather than a Worker isolate's process memory.
      const response = await createLiveApi(settings, this.fetchImpl, this.now)(validated);
      const data = await response.json();
      if (response.ok && typeof data.token === 'string'
        && data.token.startsWith('auth_tokens/') && !/\s/.test(data.token) && data.token.length <= 8192) {
        result = { token: data.token };
      } else {
        result = {
          error: PUBLIC_ERRORS.has(data.error) ? data.error : 'provider-unavailable',
          status: [400, 403, 404, 415, 429, 502, 503].includes(response.status) ? response.status : 503,
        };
      }
    } catch {
      result = { error: 'provider-unavailable', status: 503 };
    }

    try {
      const accepted = await this.finish(claimId, Boolean(result.token), settings, result.error==='provider-quota');
      if (result.token && !accepted) return json({ error: 'voice-session-expired' }, 503);
    } catch {
      return json({ error: 'voice-temporarily-unavailable' }, 503);
    }
    return result.token
      ? json({ token: result.token, model: `models/${settings.model}`, version: settings.version, maxSeconds: settings.seconds, ticket:claimId })
      : json({ error: result.error }, result.status);
  }
}
