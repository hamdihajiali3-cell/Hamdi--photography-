import { attachNurMouth } from './nur-mouth.mjs?v=portrait-v2';
const trialDesign = new URLSearchParams(location.search).get('nur') ?? 'waves';
const waveTrial = trialDesign === 'waves' || trialDesign === 'arcs';
if (waveTrial) document.documentElement.dataset.nurWaves = trialDesign;

import { mountTurkishDateTime } from '../booking-date-time.mjs?v=turkish-schedule-20261116';
import { AutomaticVoice, activateVoiceAudio } from './automatic-voice.mjs?v=voice-withdrawal-v2';

const CONTACT = Object.freeze({ displayPhone: '0537 742 36 71', email: 'hamdihajiali76@gmail.com' });
const SERVICES = Object.freeze({
  color: { ar: 'تعديل ألوان الصور', tr: 'Fotoğraf renk düzenleme' },
  graduation: { ar: 'تصوير التخرّج', tr: 'Mezuniyet çekimi' },
  hair: { ar: 'تصوير الحلاقة وقصّات الشعر', tr: 'Berber ve saç kesimi çekimi' },
  id: { ar: 'صور الجواز والهويات', tr: 'Pasaport ve kimlik fotoğrafları' },
  portrait: { ar: 'تصوير شخصي', tr: 'Portre çekimi' },
});

function localDate(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function validateBooking(input, today = localDate()) {
  const text = (value, length) => typeof value === 'string' ? value.trim().slice(0, length) : '';
  const data = {
    service: text(input.service, 30), name: text(input.name, 100),
    date: text(input.date, 10), time: text(input.time, 5), notes: text(input.notes, 500),
  };
  const errors = [];
  if (!Object.hasOwn(SERVICES, data.service)) errors.push('service');
  if (!data.name) errors.push('name');
  if (data.date) {
    const date = new Date(`${data.date}T12:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data.date) || Number.isNaN(date.valueOf()) || date.toISOString().slice(0, 10) !== data.date || data.date < today) errors.push('date');
  }
  if (data.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(data.time)) errors.push('time');
  if (data.time && !data.date) errors.push('date');
  return { data, errors: [...new Set(errors)], valid: errors.length === 0 };
}

function bookingMessage(data, lang = 'ar') {
  if (!Object.hasOwn(SERVICES, data.service)) throw new Error('Unknown service');
  const ar = lang !== 'tr';
  const fields = ar
    ? [['الخدمة', SERVICES[data.service].ar], ['الاسم', data.name], ['التاريخ المقترح', data.date], ['الوقت المقترح', data.time], ['ملاحظات', data.notes]]
    : [['Hizmet', SERVICES[data.service].tr], ['Ad', data.name], ['Önerilen tarih', data.date], ['Önerilen saat', data.time], ['Notlar', data.notes]];
  return [ar ? 'طلب جلسة — Hamdi Photography' : 'Çekim talebi — Hamdi Photography', '', ...fields.filter(([, value]) => value).map(([label, value]) => `${label}: ${value}`), '', ar ? 'هذا طلب للتنسيق، وليس تأكيدًا للموعد. بانتظار تأكيد الاستوديو.' : 'Bu bir planlama talebidir; randevu onayı değildir. Stüdyonun onayını bekliyorum.'].join('\n');
}

function gmailUrl(message) {
  const subject = message.split('\n', 1)[0];
  return `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(CONTACT.email)}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`;
}

function pcmSamples(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const result = new Float32Array(Math.floor(bytes.byteLength / 2));
  for (let i = 0; i < result.length; i++) result[i] = view.getInt16(i * 2, true) / 32768;
  return result;
}

function failureState(error) {
  if (error.name === 'NotAllowedError') return 'permission';
  if (['pilot-limit', 'provider-quota'].includes(error.message)) return 'quota';
  if (['queue-full','queue-expired','queue-ticket-used'].includes(error.message)) return 'queue-unavailable';
  if (error.message === 'connection-timeout') return 'provider-network';
  return ['unsupported', 'activation-required', 'provider-auth', 'provider-model', 'provider-network'].includes(error.message) ? error.message : 'unavailable';
}

function providerFailure(error) {
  if (error.code === 429 || error.status === 'RESOURCE_EXHAUSTED') return 'provider-quota';
  if ([401, 403].includes(error.code) || ['UNAUTHENTICATED', 'PERMISSION_DENIED'].includes(error.status)) return 'provider-auth';
  if ([400, 404].includes(error.code) || ['INVALID_ARGUMENT', 'NOT_FOUND'].includes(error.status)) return 'provider-model';
  return 'unavailable';
}

function confirmsBooking(text, language) {
  const words = text.toLowerCase().normalize('NFKC')
    .replace(/[\u0307\u0640\u064b-\u065f\u0670]/g, '').replace(/[أإآ]/g, 'ا')
    .replace(/[.,!،؛]/g, ' ').replace(/\s+/g, ' ').trim();
  if (/[?؟]/.test(words)) return false;
  if (language === 'tr') {
    return !/\b(?:istemiyorum|istemem|değil|degil|iptal|ama|sonra)\b/u.test(words)
      && /^(?:(?:tamam|evet|peki) )?(?:(?:bu çekim için )?randevu (?:almak|oluşturmak) istiyorum|(?:bu )?çekimi rezerve etmek istiyorum)(?: |$)/u.test(words);
  }
  return !/(?:^| )(?:لا|ما|مو|مش|بس|الغ|الغي|بعدين)(?: |$)/u.test(words)
    && /^(?:(?:طيب|تمام|اي|نعم|اوكي) )?(?:(?:بدي|بدي اني|اريد|حابب|حابة) (?:احجز|احجزها|احجزلي|اطلب موعد)|احجزلي|احجز لي|افتح طلب الموعد)(?: |$)/u.test(words);
}


function attachWaveResponse(audio, output) {
  const wave = document.querySelector('.nur-live-waves');
  if (!wave || !audio.createAnalyser || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const analyser = audio.createAnalyser();
  const samples = new Float32Array(analyser.fftSize);
  let frame;
  let level = 0;
  output.connect(analyser);
  function tick() {
    analyser.getFloatTimeDomainData(samples);
    const rms = Math.sqrt(samples.reduce((sum,value) => sum+value*value, 0) / samples.length);
    level += (Math.min(1,rms*10)-level)*.33;
    wave.style.setProperty('--nur-wave-level', String(.85+level*1.6));
    frame = requestAnimationFrame(tick);
  }
  frame = requestAnimationFrame(tick);
  return () => {
    cancelAnimationFrame(frame);
    output.disconnect(analyser);
    wave.style.removeProperty('--nur-wave-level');
  };
}
class CustomerVoice {
  constructor({ onState, onTranscript, onOrder, matchService }) { this.onState = onState; this.onTranscript = onTranscript; this.onOrder = onOrder; this.matchService = matchService; this.run = 0; this.players = new Set(); this.muted = false; }
  async start(language, { microphone = true } = {}) {
    this.stop(false);
    const run = ++this.run;
    this.active = true; this.muted = false; this.ticketAbort = new AbortController();
    this.outputOnly = !microphone; this.outputTurnComplete = false; this.playedAudio = false;
    this.introPending = microphone; this.introCompleted = false;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext || (microphone && (!navigator.mediaDevices?.getUserMedia || !window.AudioWorkletNode
        || (window.document?.permissionsPolicy || window.document?.featurePolicy)?.allowsFeature?.('microphone') === false))) {
        throw new Error('unsupported');
      }
      this.onState('connecting');
      this.audio = new AudioContext();
      // A modest output lift with a native peak limiter; microphone stays untouched.
      this.voiceOutput = this.audio.createGain();
      this.voiceOutput.gain.value = 1.22;
      this.voiceLimiter = this.audio.createDynamicsCompressor();
      this.voiceLimiter.threshold.value = -12;
      this.voiceLimiter.knee.value = 8;
      this.voiceLimiter.ratio.value = 3;
      this.voiceLimiter.attack.value = 0.004;
      this.voiceLimiter.release.value = 0.16;
      this.voiceOutput.connect(this.voiceLimiter);
      this.voiceLimiter.connect(this.audio.destination);
      this.detachMouth = waveTrial ? attachWaveResponse(this.audio, this.voiceLimiter) : attachNurMouth(this.audio, this.voiceLimiter);
      const activated = activateVoiceAudio(this.audio);
      if (microphone) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false });
        if (run !== this.run) { stream.getTracks().forEach(track => track.stop()); return; }
        this.stream = stream;
        stream.getAudioTracks().forEach(track=>{track.enabled=false;});
      }
      if (!(await activated) && this.audio?.state !== 'running' && !(await activateVoiceAudio(this.audio, 6000))) throw new Error('activation-required');
      if (run !== this.run) return;
      const config = await this.requestTicket(language, run, this.ticketAbort.signal);
      if (run !== this.run) return;
      this.onState('connecting');
      this.stream?.getAudioTracks().forEach(track=>{track.enabled=!this.muted;});
      if (typeof config.token !== 'string' || !config.token.startsWith('auth_tokens/') || !['v1alpha', 'v1beta'].includes(config.version)) throw new Error('unavailable');
      const socket = new WebSocket(`wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.${config.version}.GenerativeService.BidiGenerateContentConstrained?access_token=${encodeURIComponent(config.token)}`);
      this.socket = socket;
      let discussedService = '';
      const openOrder = service => { this.stop(false); this.onOrder(service); };
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('connection-timeout')), 15000);
        socket.addEventListener('open', () => {
          if (run === this.run && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ setup: { model: config.model } }));
        });
        socket.addEventListener('message', async event => {
          if (run !== this.run) return;
          try {
            const text = event.data instanceof Blob ? await event.data.text() : event.data instanceof ArrayBuffer ? new TextDecoder().decode(event.data) : event.data;
            if (run !== this.run) return;
            const message = JSON.parse(text);
            if (message.error) { const error = new Error(providerFailure(message.error)); clearTimeout(timer); reject(error); this.stop(false); this.onState(failureState(error)); return; }
            if (message.setupComplete) { clearTimeout(timer); resolve(); return; }
            if (message.toolCall?.functionCalls) {
              for (const call of message.toolCall.functionCalls.slice(0, 4)) {
                const args = call.args || {};
                const service = args.service || '';
                const allowed = call.name === 'start_order' && !this.outputOnly && typeof this.onOrder === 'function'
                  && args && typeof args === 'object' && !Array.isArray(args) && Object.keys(args).every(key => key === 'service')
                  && ['', 'color', 'graduation', 'hair', 'id', 'portrait'].includes(service);
                socket.send(JSON.stringify({ toolResponse: { functionResponses: [{ id:call.id, name:call.name, response:{ result:allowed ? 'opening_separate_order_workflow' : 'unavailable' } }] } }));
                if (allowed) { openOrder(service || discussedService); return; }
              }
            }
            const content = message.serverContent;
            const spoken = content?.inputTranscription?.text;
            if (this.active && !this.outputOnly && !this.muted && typeof this.onOrder === 'function'
              && typeof spoken === 'string' && spoken.length <= 500) {
              const service = this.matchService?.(spoken) || '';
              if (confirmsBooking(spoken, language)) { openOrder(service || discussedService); return; }
              discussedService = service || discussedService;
            }
            if (content?.interrupted) this.clearPlayback();
            for (const part of content?.modelTurn?.parts || []) if (part.inlineData?.data && part.inlineData.mimeType?.startsWith('audio/pcm')) this.play(part.inlineData);
            if (content?.outputTranscription?.text) this.onTranscript(content.outputTranscription.text);
            if (content?.turnComplete) {
              this.introCompleted = true;
              if (this.players.size === 0) { this.introPending = false; clearTimeout(this.introReleaseTimer); }
              this.outputTurnComplete = true;
              if (!this.completeOutputTest() && this.players.size === 0) this.onState(this.muted ? 'muted' : 'listening');
            }
          } catch { /* Ignore malformed provider messages; never log audio or token data. */ }
        });
        socket.addEventListener('error', () => { clearTimeout(timer); reject(new Error('provider-network')); if (run === this.run) { this.stop(false); this.onState('provider-network'); } });
        socket.addEventListener('close', event => { clearTimeout(timer); const quota=/quota|resource.exhausted|rate.limit/i.test(event.reason||''); reject(new Error(quota?'provider-quota':'unavailable')); if (run === this.run) { this.stop(false); this.onState(quota?'quota':event.code === 1000 ? 'ended' : event.code === 1006 ? 'provider-network' : 'unavailable'); } });
      });
      if (run !== this.run) return;
      if (microphone) {
        await this.audio.audioWorklet.addModule(new URL('./microphone.js?v=mobile-audio-20261110', window.location.href).href);
        if (run !== this.run) return;
        this.source = this.audio.createMediaStreamSource(this.stream);
        this.microphone = new AudioWorkletNode(this.audio, 'hamdi-microphone', {processorOptions:{outputRate:16000}});
        this.silence = this.audio.createGain();
        this.silence.gain.value = 0;
        this.microphone.port.onmessage = event => {
          if (!this.active || this.muted || this.introPending || socket.readyState !== WebSocket.OPEN || socket.bufferedAmount > 262144) return;
          const bytes = new Uint8Array(event.data);
          let binary = ''; for (const byte of bytes) binary += String.fromCharCode(byte);
          socket.send(JSON.stringify({ realtimeInput: { audio: { data: btoa(binary), mimeType: 'audio/pcm;rate=16000' } } }));
        };
        this.source.connect(this.microphone); this.microphone.connect(this.silence); this.silence.connect(this.audio.destination);
      }
      this.onState(microphone ? 'connecting' : 'listening');
      if (microphone) this.introReleaseTimer = setTimeout(() => {
        if (run === this.run && this.active && this.introPending) {
          this.introPending = false;
          this.onState('listening');
        }
      }, 10000);
      socket.send(JSON.stringify({ clientContent: { turns: [{ role: 'user', parts: [{ text: language === 'tr' ? 'Kendini tek kısa cümlede tanıt ve fotoğraf hizmetleriyle ilgili nasıl yardımcı olabileceğini sor.' : 'عرّف عن نفسك بجملة قصيرة واسأل كيف تساعدني في معرفة خدمات التصوير.' }] }], turnComplete: true } }));
      this.limit = setTimeout(() => this.stop('limit'), Math.min(microphone ? 180 : 30, config.maxSeconds || 120) * 1000);
    } catch (error) {
      if (run !== this.run) return;
      this.stop(false);
      this.onState(failureState(error));
    }
  }
  async requestTicket(language,run,signal) {
    const deadline=Date.now()+180000;
    let ticket;
    for(;;){
      if(run!==this.run||signal.aborted)throw Error('cancelled');
      if(Date.now()>=deadline)throw Error('queue-expired');
      const response=await fetch('/api/live-token',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({language,adult:true,consent:true,...(ticket?{ticket}:{})}),signal}).catch(()=>{throw Error('provider-network');});
      const config=await response.json();
      if(typeof config.ticket==='string')ticket=config.ticket;
      if(run!==this.run||signal.aborted){if(ticket)this.releaseTicket(ticket);throw Error('cancelled');}
      if(ticket)this.ticket=ticket;
      if(!response.ok)throw Error(config.error||'unavailable');
      if(!config.queued)return config;
      if(!ticket)throw Error('unavailable');
      this.onState('queued',Math.max(1,Number(config.position)||1));
      await new Promise((resolve,reject)=>{
        if(signal.aborted){reject(Error('cancelled'));return;}
        const abort=()=>{clearTimeout(timer);reject(Error('cancelled'));};
        const timer=setTimeout(()=>{signal.removeEventListener('abort',abort);resolve();},Math.max(5000,Math.min(8000,Number(config.retryAfterMs)||5000))+Math.floor(Math.random()*800));
        signal.addEventListener('abort',abort,{once:true});
      });
    }
  }
  releaseTicket(ticket) {
    if(!ticket)return;
    void fetch('/api/live-release',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({ticket}),keepalive:true}).catch(()=>{});
  }
  play(inline) {
    if (!this.audio || this.audio.state === 'closed') return;
    const decoded = atob(inline.data);
    const bytes = new Uint8Array(decoded.length);
    for (let i = 0; i < decoded.length; i++) bytes[i] = decoded.charCodeAt(i);
    const samples = pcmSamples(bytes);
    const rate = Number(/rate=(\d+)/.exec(inline.mimeType)?.[1]) || 24000;
    const buffer = this.audio.createBuffer(1, samples.length, rate);
    buffer.copyToChannel(samples, 0);
    const player = this.audio.createBufferSource(); player.buffer = buffer; player.connect(this.voiceOutput || this.audio.destination);
    // Hold a tiny playout cushion so network timing variations do not create
    // audible holes between successive streamed PCM chunks.
    const now = this.audio.currentTime;
    const queuedUntil = this.nextAudio || 0;
    const underflow = queuedUntil <= now;
    const start = underflow ? now + 0.17 : Math.max(queuedUntil, now + 0.015);
    this.nextAudio = start + buffer.duration;
    this.players.add(player);
    if (this.players.size === 1) this.onState('speaking');
    player.onended = () => {
      this.players.delete(player); player.disconnect(); this.playedAudio = true;
      if (this.introPending && this.introCompleted && this.players.size === 0) {
        this.introPending = false; clearTimeout(this.introReleaseTimer);
      }
      if (this.active && this.players.size === 0 && !this.introPending && !this.completeOutputTest()) this.onState(this.muted ? 'muted' : 'listening');
    };
    player.start(start);
  }
  completeOutputTest() {
    if (!this.outputOnly || !this.outputTurnComplete || this.players.size) return false;
    this.stop(this.playedAudio ? 'test-complete' : 'unavailable');
    return true;
  }
  clearPlayback() { for (const player of this.players) { player.onended = null; try { player.stop(); } catch {} player.disconnect(); } this.players.clear(); this.nextAudio = 0; }
  mute() {
    if (!this.active || !this.stream || !this.socket || this.socket.readyState!==WebSocket.OPEN) return;
    this.muted = !this.muted;
    this.stream?.getAudioTracks().forEach(track => { track.enabled = !this.muted; });
    if (this.muted && this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
    this.onState(this.muted ? 'muted' : 'listening');
    return this.muted;
  }
  stop(reason = 'ended') {
    this.run++; this.active = false; this.introPending = false; this.ticketAbort?.abort(); this.ticketAbort=null; const ticket=this.ticket;this.ticket=null; clearTimeout(this.limit); clearTimeout(this.introReleaseTimer); this.clearPlayback();
    if (this.socket) { try { this.socket.close(); } catch {} this.socket = null; }
    this.releaseTicket(ticket);
    this.stream?.getTracks().forEach(track => track.stop()); this.stream = null;
    this.source?.disconnect(); this.microphone?.disconnect(); this.silence?.disconnect();
    this.source = null; this.microphone = null; this.silence = null;
    this.detachMouth?.();
    this.detachMouth = null;
    this.voiceOutput?.disconnect(); this.voiceLimiter?.disconnect();
    this.voiceOutput = null; this.voiceLimiter = null;
    if (this.audio) { this.audio.close().catch(() => {}); this.audio = null; }
    if (reason) this.onState(reason);
  }
}

function orderService(value) {
  const s=value.toLowerCase().normalize('NFKC').replace(/[\u0307\u0640\u064b-\u065f\u0670]/g,'').replace(/[أإآ]/g,'ا');
  const matches=[['color',/color|renk|düzen|duzen|الوان|لون|تعديل/],['graduation',/graduation|mezun|تخرج/],['hair',/hair|berber|saç|sac|حلاق|شعر|قصات/],['id',/\bid\b|pasaport|kimlik|هوي|جواز/]].filter(([,re])=>re.test(s));
  // "صورة شخصية للجواز" still belongs to the document-photo service.
  if (!matches.some(([key])=>key === 'id') && /\b(?:portrait|portre)\b|بورتريه|بورتري|(?:تصوير|صور[ةه]?|جلس[ةه])\s+شخصي[ةه]?|صور[ةه]?\s+(?:رسمي[ةه]\s+)?ل(?:لشغل|لعمل|لبروفايل|لسير[ةه])|\b(?:iş|is|profil|cv) için (?:resmi )?(?:bir )?fotoğraf|\b(?:profesyonel|profil|cv) fotoğraf/u.test(s)) {
    matches.push(['portrait']);
  }
  return matches.length===1?matches[0][0]:'';
}
function orderChannel(value) {
  const s=normalizedOrderReply(value);
  if (/(?:^|\s)(?:لا|ما|مو|مش|hayır|hayir|değil|degil|istemiyorum)(?:\s|[،,.!?؟]|$)/u.test(s)) return '';
  const matches=[
    ['whatsapp',/واتس|الوتس|whats/],
    ['email',/بريد|ايميل|email|e-mail|posta/],
    ['sms',/sms|اس\s*ام\s*اس|اسمس|رسالة\s+قصيرة|kısa mesaj|kisa mesaj/]
  ].filter(([,pattern])=>pattern.test(s));
  return matches.length===1 ? matches[0][0] : '';
}
function orderEmail(value) {
  const email = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
  const address = value.trim();
  if (email.test(address)) return address;
  const spoken = normalizedOrderReply(address)
    .replace(/^(?:بريدي(?: الالكتروني)?|ايميلي|e-posta adresim)\s*[:،]?\s*/,'')
    .replace(/\s+(?:at|ات|ات ساين|et|kuyruklu a)\s+/g,'@')
    .replace(/\s+(?:dot|دوت|نقطة|nokta)\s+/g,'.')
    .replace(/\s*([@.])\s*/g,'$1')
    .replace(/@(?:جي ?ميل|جي مايل|g mail)(?=\.)/g,'@gmail')
    .replace(/\.(?:كوم|kom)[.!؟]?$/g,'.com')
    .replace(/[.!؟]$/,'');
  if (/^[\x21-\x7e]+$/.test(spoken) && email.test(spoken)) return spoken;
  return '';
}
function orderWav(chunks) {
  const size=chunks.reduce((n,c)=>n+c.length,0),bytes=new Uint8Array(44+size),v=new DataView(bytes.buffer);
  const word=(offset,text)=>{for(let i=0;i<text.length;i++)bytes[offset+i]=text.charCodeAt(i);};
  word(0,'RIFF');v.setUint32(4,36+size,true);word(8,'WAVEfmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,16000,true);v.setUint32(28,32000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);word(36,'data');v.setUint32(40,size,true);
  let at=44;for(const c of chunks){bytes.set(c,at);at+=c.length;}return bytes;
}

function orderPromptUrl(language,key) {
  if (!['ar','tr'].includes(language) || !['service','name','channel','email','when','review','sent','received','delivered'].includes(key)) return null;
  const version = key === 'service' || ['channel','sent','when','received','delivered'].includes(key) ? 'aoede-v2' : 'aoede-v1';
  return '/api/order/prompt/'+version+'/'+language+'/'+key+'.wav';
}

function normalizedOrderReply(value) {
  return value.toLowerCase().normalize('NFKC').replace(/[\u0640\u064b-\u065f\u0670]/g,'').replace(/[أإآ]/g,'ا').trim();
}

function isOrderCancellation(text) {
  return /(?:لا|ما)\s*(?:ترسل|تبعت)|(?:الغاء|الغي|الغ|وقف)\s*(?:ال)?(?:طلب|حجز)|\b(?:iptal(?: et)?|gönderme|gonderme)\b/i.test(text);
}


const orderCopy = {
  ar:{
    title:'طلبك مع حمدي', intro:'اختَر قناة الإرسال بصوتك. بعد الإجابة، راجع الطلب وحدّد خانة قراءة إشعار الخصوصية قبل المتابعة.',
    typedIntro:'جاوب خطوة بخطوة وراجع التفاصيل قبل ما ترسل طلبك.',
    privacy:'عند بدء الحجز بالصوت، يُحوّل Cloudflare أجوبتك إلى نص. باختيار قناة الإرسال بصوتك، توافق على إرسال تفاصيل الطلب عبرها فور اكتمالها. يمكنك قول «ألغِ الطلب» قبل الإرسال.',
    inlinePrivacy:'الصوت بيتحوّل لنص عبر Cloudflare. بعد آخر جواب، راجع الطلب وأكّد المتابعة بنفسك. قل «ألغِ الطلب» لإيقافه.',
    start:'ابدأ الحجز بالصوت', typed:'المتابعة كتابة', mute:'أوقف الميكروفون', replay:'اسمع السؤال', close:'إغلاق',
    service:'الخدمة', name:'اسمك', nameRequired:'اكتب اسمك حتى نكمّل.', channel:'قناة إرسال الطلب لحمدي', contact:'بريدك الإلكتروني', invalidEmail:'أدخل بريدًا إلكترونيًا صحيحًا حتى يقدر حمدي يتواصل معك.', when:'الموعد المقترح (اختياري)', date:'التاريخ (اختياري)', time:'الوقت (اختياري)', notes:'ملاحظات (اختياري)',
    choose:'اختر', next:'التالي', skip:'نتفق على الموعد لاحقًا', review:'راجع التفاصيل وقناة الإرسال قبل التأكيد.',
    send:'أرسل الطلب', pending:'هذا طلب للتنسيق. يؤكد حمدي الموعد والسعر بعد التواصل.',
    speaking:'عم اسألك…', listening:'عم اسمعك… احكي هلّق.', processing:'عم أفهم جوابك…', typedHint:'يمكنك كتابة الجواب والمتابعة.',
    connectingMic:'عم جهّز الميكروفون… احكي لما يظهر «عم اسمعك».',
    microphoneOff:'الميكروفون مغلق. اضغط «ابدأ الحجز بالصوت» لتحكي.',
    noVoice:'ما وصلني صوت. بتقدر تعيد المحاولة أو تكتب جوابك.',
    spokenName:'الاسم اللي سمعته:',
    invalid:'راجع جوابك أو قلْه مرة ثانية بعد سماع السؤال.', micUnavailable:'الميكروفون غير متاح هون. فيك تتابع كتابة، أو تفتح نفس الموقع في Safari أو Chrome وتسمح بالميكروفون.',
    channelUnavailable:'قناة الإرسال هذه غير مفعّلة. اختَر إحدى القنوات المتاحة إذا كانت تناسبك.',
    smsLimit:'نص الطلب طويل لرسالة SMS أو يحتوي رابطًا. اختصر التفاصيل واحذف الروابط.',
    error:'تعذّرت المتابعة. يمكنك الكتابة أو المحاولة لاحقًا.', limit:'وصلنا لحد الجلسات اليوم. يمكنك التواصل مباشرة مع الاستوديو.',
    sessionsBusy:'كل جلسات الحجز مشغولة حاليًا. جرّب بعد شوي.',
    expired:'انتهت جلسة الطلب قبل الإرسال. افتح طلبًا جديدًا إذا أردت المتابعة.',
    mailBusy:'خدمة البريد طلبت الانتظار. تعذّر إكمال إرسال الطلب الآن.',
    mailRejected:'خدمة البريد رفضت الإرسال. تواصل مع الاستوديو لمتابعة طلبك.',
    sending:'عم نرسل طلبك عبر', accepted:'وصل طلبك لخدمة الإرسال عبر', delivered:'وصل طلبك لحمدي عبر',
    receiptTitle:'ملخص طلبك', cancelled:'تم إلغاء الطلب قبل الإرسال.',
    unknown:'لم نتمكن من تأكيد الإرسال. تواصل مع الاستوديو قبل إعادة الطلب لتجنب تكراره.',
    reference:'رقم الطلب', qService:'شو الخدمة اللي بدك ياها؟ تعديل ألوان، تصوير تخرج، تصوير الحلاقة، صور جواز وهويات، أو تصوير شخصي؟', qName:'شو اسمك؟',
    qChannel:'بأي طريقة بدك المساعد يرسل طلبك لحمدي؟ اختار من القنوات المتاحة.',
    qEmail:'قول بريدك الإلكتروني أو اكتبه حتى يقدر حمدي يتواصل معك.',
    qWhen:'أي يوم ووقت بتفضّل؟ إذا بدك نتفق بعدين، قول «بدون موعد».',
    directQuestions: {
      qChannel:'كيف بتحب تبعت طلبك لحمدي؟',
      qEmail:'اكتب بريدك الإلكتروني حتى يقدر حمدي يتواصل معك.',
      qWhen:'اختار التاريخ أو الوقت اللي بيناسبك. فيك تترك الخانتين فاضيين.'
    }
  },
  tr:{
    title:'Hamdi ile talebin', intro:'Gönderim kanalını sesle seç. Yanıtların bitince talebini incele ve gizlilik bilgisini okuduğunu belirt.',
    typedIntro:'Soruları sırayla yanıtla ve göndermeden önce talebini incele.',
    privacy:'Sesli talebi başlattığında Cloudflare yanıtlarını metne dönüştürür. Kanalı sesle seçtiğinde, ayrıntılar tamamlanınca o kanalla gönderilmesine izin verirsin. Gönderimden önce “talebi iptal et” diyebilirsin.',
    inlinePrivacy:'Cloudflare sesi metne dönüştürür. Son yanıttan sonra talebini inceleyip kendin gönderirsin. Durdurmak için “talebi iptal et” de.',
    start:'Sesli talebi başlat', typed:'Yazarak devam et', mute:'Mikrofonu kapat', replay:'Soruyu dinle', close:'Kapat',
    service:'Hizmet', name:'Adın', nameRequired:'Devam etmek için adını yaz.', channel:'Talebin Hamdi’ye iletileceği kanal', contact:'E-posta adresin', invalidEmail:'Hamdi’nin sana ulaşabilmesi için geçerli bir e-posta adresi gir.', when:'Önerilen zaman (isteğe bağlı)', date:'Tarih (isteğe bağlı)', time:'Saat (isteğe bağlı)', notes:'Notlar (isteğe bağlı)',
    choose:'Seç', next:'İleri', skip:'Zamanı sonra kararlaştıralım', review:'Onaylamadan önce ayrıntıları ve gönderim kanalını incele.',
    send:'Talebi gönder', pending:'Bu bir planlama talebidir. Zamanı ve fiyatı Hamdi görüşmeden sonra onaylar.',
    speaking:'Soruyu okuyorum…', listening:'Dinliyorum… Şimdi konuşabilirsin.', processing:'Yanıtın anlaşılıyor…', typedHint:'Yanıtını yazarak devam edebilirsin.',
    connectingMic:'Mikrofon hazırlanıyor… “Dinliyorum” yazınca konuşabilirsin.',
    microphoneOff:'Mikrofon kapalı. Konuşmak için “Sesli talebi başlat”a bas.',
    noVoice:'Ses duyamadım. Tekrar deneyebilir veya yanıtını yazabilirsin.',
    spokenName:'Duyduğum isim:',
    invalid:'Yanıtı kontrol et veya soruyu dinleyip tekrar söyle.', micUnavailable:'Mikrofon burada kullanılamıyor. Yazarak devam edebilir veya aynı siteyi Safari ya da Chrome’da açıp mikrofona izin verebilirsin.',
    channelUnavailable:'Bu gönderim kanalı etkin değil. Sana uygunsa kullanılabilir bir kanal seç.',
    smsLimit:'SMS için metin fazla uzun veya bağlantı içeriyor. Ayrıntıları kısalt ve bağlantıları kaldır.',
    error:'Devam edilemedi. Yazabilir veya daha sonra deneyebilirsin.', limit:'Bugünkü oturum sınırına ulaşıldı. Stüdyoyla doğrudan iletişim kurabilirsin.',
    sessionsBusy:'Tüm talep oturumları şu anda dolu. Biraz sonra tekrar dene.',
    expired:'Talep gönderilmeden oturum sona erdi. Devam etmek için yeni bir talep aç.',
    mailBusy:'E-posta hizmeti beklemeyi istedi. Talep şu anda gönderilemedi.',
    mailRejected:'E-posta hizmeti gönderimi reddetti. Talebin için stüdyoyla iletişime geç.',
    sending:'Talep şu kanalla gönderiliyor:', accepted:'Gönderim sağlayıcısı talebini aldı:', delivered:'Talep Hamdi’ye şu kanalla teslim edildi:',
    receiptTitle:'Talep özeti', cancelled:'Talep gönderilmeden iptal edildi.',
    unknown:'Gönderim doğrulanamadı. Tekrarlamadan önce stüdyoyla iletişime geç.',
    reference:'Talep numarası', qService:'Hangi hizmeti istiyorsun? Renk düzenleme, mezuniyet, berber çekimi, pasaport ve kimlik fotoğrafı veya portre çekimi?', qName:'Adın nedir?',
    qChannel:'Asistan talebini Hamdi’ye nasıl göndersin? Kullanılabilir kanallardan birini seç.',
    qEmail:'Hamdi sana ulaşabilsin diye e-posta adresini söyle veya yaz.',
    qWhen:'Hangi gün ve saati tercih edersin? İstersen “zamanı sonra kararlaştıralım” de.',
    directQuestions: {
      qChannel:'Talebini Hamdi’ye nasıl göndermek istersin?',
      qEmail:'Hamdi’nin sana ulaşabilmesi için e-posta adresini yaz.',
      qWhen:'Sana uygun tarihi veya saati seç. İkisini de boş bırakabilirsin.'
    }
  }
};
function bookingDisclosure(tr, voice) {
  const panel = document.createElement('details');
  panel.className = 'kvkk-read';
  const title = document.createElement('summary');
  title.textContent = tr ? 'KVKK · Talep bilgileri ve haklarınız' : 'KVKK · بيانات الحجز وحقوقك';
  panel.append(title);
  const lines = tr ? [
    'Hamdi Photography • Çekim talepleri için bilgilendirme. Veri sorumlusunun yasal kimliği ve yurt dışı aktarım koşulları henüz doğrulanmamıştır.',
    'Hizmet seçiminiz, adınız, e-posta adresiniz ve isteğe bağlı tarih, saat ve notlarınız elektronik ortamda bir e-posta taslağına eklenir. Taslağı açtığınızda posta uygulamanız bu içeriği işleyebilir. Mesajı gönderdiğinizde talebiniz Gmail üzerinden stüdyoya ulaşır.',
    'Talebinizi yanıtlamak ve çekim zamanını planlamak için sözleşmenin kurulmasıyla doğrudan ilgili ve gerekli bilgiler bakımından Kanun’un 5/2-c maddesi uygulanabilir. Notlara kimlik, sağlık veya ödeme bilgisi eklemeyin.',
    'Siteyi sunan Cloudflare, IP adresi ve teknik istek bilgilerini işleyebilir. Gmail ve Cloudflare hizmetlerinde yurt dışında işleme söz konusu olabilir.' + (voice ? ' Sesli girişi seçip ayrıca izin verirseniz sesiniz metne dönüştürülmek üzere Cloudflare’a iletilir. Yazarak da devam edebilirsiniz.' : ''),
    '6698 sayılı Kanun’un 11. maddesi kapsamında verilerinizin işlenip işlenmediğini öğrenebilir, bilgi isteyebilir, işleme amacını ve amaca uygun kullanımı sorgulayabilir, yurt içindeki ve dışındaki alıcıları öğrenebilirsiniz. Eksik veya yanlış verilerin düzeltilmesini, şartları varsa silinmesini veya yok edilmesini ve bu işlemlerin alıcılara bildirilmesini isteyebilirsiniz. Yalnızca otomatik analizle aleyhinize çıkan sonuca itiraz edebilir, hukuka aykırı işleme nedeniyle uğradığınız zararın giderilmesini talep edebilirsiniz.',
    'İletişim ve başvuru yöntemleri hakkında bilgi için '+CONTACT.email+'. Okuma kutusu pazarlama veya yurt dışına aktarım izni değildir.'
  ] : [
    'Hamdi Photography • معلومات طلب التصوير. لم تُؤكَّد بعد الهوية القانونية للمسؤول عن البيانات وشروط نقلها خارج تركيا.',
    'تُضاف الخدمة والاسم والبريد الإلكتروني والموعد والملاحظات الاختيارية إلى مسودة إلكترونية. قد يعالج تطبيق البريد هذه البيانات عند فتح المسودة. تصل الرسالة إلى الاستوديو عبر Gmail عندما ترسلها بنفسك.',
    'الغرض هو الرد على طلبك وتنسيق موعد التصوير. قد تنطبق المادة 5/2-c من القانون 6698 على المعلومات الضرورية المرتبطة مباشرة بإبرام العقد. تجنّب كتابة بيانات الهوية أو الصحة أو الدفع.',
    'قد تعالج Cloudflare عنوان الإنترنت ومعلومات الاتصال التقنية لتشغيل الموقع. قد تعالج Gmail وCloudflare البيانات خارج تركيا.' + (voice ? ' إذا اخترت الإدخال الصوتي ووافقت عليه بشكل منفصل، يُرسل الصوت إلى Cloudflare لتحويله إلى نص. يمكنك المتابعة كتابةً.' : ''),
    'بموجب المادة 11 يمكنك الاستفسار عن معالجة بياناتك والغرض منها ومدى استخدامها لهذا الغرض والجهات التي تلقتها داخل تركيا وخارجها. يمكنك طلب تصحيحها أو حذفها أو إتلافها عند تحقق الشروط وإبلاغ الجهات المستلمة بذلك، والاعتراض على نتيجة تضرّ بك مبنية حصراً على التحليل الآلي، وطلب تعويض عن ضرر المعالجة المخالفة للقانون.',
    'للاستفسار عن طرق تقديم الطلبات تواصل عبر '+CONTACT.email+'. تأكيد القراءة لا يمنح إذناً بالتسويق أو بنقل البيانات خارج تركيا.'
  ];
  for (const line of lines) {
    const paragraph = document.createElement('p');
    paragraph.textContent = line;
    panel.append(paragraph);
  }
  return panel;
}
function readingBox(id, tr, notice) {
  const box = document.createElement('div');
  box.className = 'kvkk-read';
  box.id = id;
  box.innerHTML = '<details><summary></summary><p></p></details><label><input type="checkbox" required><span></span></label>';
  box.querySelector('summary').textContent = tr ? 'KVKK · Gizlilik bilgisi' : 'KVKK · إشعار الخصوصية';
  box.querySelector('details').replaceWith(bookingDisclosure(tr, id === 'order-kvkk'));
  box.querySelector('span').textContent = tr ? 'KVKK gizlilik bilgisini okudum.' : 'قرأت إشعار الخصوصية (KVKK).';
  return box;
}
const orderFields = ['service','name','channel','contact','when'];
const orderServiceKeys = ['color','graduation','hair','id','portrait'];
const orderChannels = ['email'];
const chunkMs = 32;
const maxAnswerBytes = 480000;

async function fetchOrder(url, timeout, options = {}, controller = new AbortController()) {
  const timer = setTimeout(()=>controller.abort(),timeout);
  try {
    const response = await fetch(url,{...options,signal:controller.signal});
    return {response,result:await response.json()};
  } finally {
    clearTimeout(timer);
  }
}

function releaseOrderSession(token) {
  if (!token) return;
  fetch('/api/order/session/close',{
    method:'POST',keepalive:true,headers:{authorization:'Bearer '+token}
  }).catch(()=>{});
}

class OrderAssistant {
  constructor({ getLanguage, stopOtherVoice, onState, onPromptRequested }) {
    Object.assign(this,{getLanguage,stopOtherVoice,onState,onPromptRequested,enabled:false,run:0,captureRun:0,turnRun:0,channels:{}});
    this.dialog = document.createElement('dialog');
    this.dialog.className = 'order-dialog';
    this.dialog.id = 'order-dialog';
    this.dialog.setAttribute('aria-labelledby','order-title');
    document.body.append(this.dialog);
    this.dialog.addEventListener('cancel',event=>{
      event.preventDefault();
      if (!this.sending) this.close();
    });
    window.addEventListener('pagehide',()=>this.close());
    document.addEventListener('visibilitychange',()=>{
      if (document.hidden) {
        this.cancelRecording();
        this.stopPrompt();
      }
    });
  }

  async configure() {
    try {
      let saved;
      try { saved = JSON.parse(sessionStorage.getItem('hamdi-booking-status-v1') || 'null'); } catch {}
      if (saved && Number.isFinite(saved.at) && Date.now() >= saved.at && Date.now() - saved.at < 60000
        && saved.enabled === true && typeof saved.channels?.email === 'boolean') {
        this.channels = { email: saved.channels.email };
        this.enabled = this.channels.email;
        return this.enabled;
      }
      const {response,result} = await fetchOrder('/api/order/status',5000);
      this.channels = Object.fromEntries(orderChannels.map(key=>[key,result.channels?.[key] === true]));
      this.enabled = response.ok && result.enabled === true && Object.values(this.channels).some(Boolean);
      if (this.enabled) {
        try { sessionStorage.setItem('hamdi-booking-status-v1', JSON.stringify({ at: Date.now(), enabled: true, channels: this.channels })); } catch {}
      }
    } catch {
      this.enabled = false;
    }
    return this.enabled;
  }

  get c() { return orderCopy[this.language === 'tr' ? 'tr' : 'ar']; }
  sessionMessage(error) {
    if (error.message === 'order-sessions-busy') return this.c.sessionsBusy;
    if (error.message === 'order-limit') return this.c.limit;
    if (error.message === 'session-required') return this.c.expired;
    return this.c.error;
  }
  field(key) { return this.dialog.querySelector('[name="'+key+'"]'); }
  el(id) { return this.dialog.querySelector('#order-'+id); }
  channelLabel(channel) {
    if (channel === 'email') return this.language === 'tr' ? 'E-posta' : 'البريد الإلكتروني';
    return channel === 'whatsapp' ? 'WhatsApp' : 'SMS';
  }
  setPhase(phase, message) {
    if (this.inline && orderFields[this.stage]) {
      const showStart = !this.stream && this.canRecord();
      this.el('consent').hidden = Boolean(this.stream);
      this.el('start').hidden = !showStart;
      this.el('voice-notice').hidden = !showStart;
      this.el('repeat').hidden = Boolean(this.stream);
    }
    this.el('withdraw-voice').hidden = !(this.voiceStarting || this.stream);
    this.dialog.dataset.phase = phase;
    this.el('status').textContent = message || '';
    this.onState?.(phase === 'listening' ? 'listening' : phase === 'speaking' ? 'speaking' : 'ready');
  }

  stopPrompt() {
    this.promptRun = (this.promptRun || 0)+1;
    clearTimeout(this.promptTimer);
    if (this.promptAudio) {
      const audio = this.promptAudio;
      audio.onplaying = audio.onended = audio.onerror = null;
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    }
    if (this.dialog.dataset) this.dialog.dataset.promptState = 'stopped';
  }

  speak(key, after) {
    this.stopPrompt();
    this.currentPrompt = key;
    const url = orderPromptUrl(this.language,key);
    if (!url || !this.dialog.open || !window.Audio) {
      after?.();
      return;
    }
    const run = this.promptRun;
    const audio = this.promptAudio ||= new window.Audio();
    audio.src = url;
    this.dialog.dataset.promptState = 'loading';
    let finished = false;
    const complete = state=>{
      if (finished || run !== this.promptRun) return;
      finished = true;
      clearTimeout(this.promptTimer);
      if (state === 'unavailable') audio.pause();
      this.dialog.dataset.promptState = state;
      after?.();
    };
    this.promptTimer = setTimeout(()=>complete('unavailable'),14000);
    audio.onplaying = ()=>{
      if (finished || run !== this.promptRun) return;
      this.dialog.dataset.promptState = 'playing';
      clearTimeout(this.promptTimer);
      this.promptTimer = setTimeout(()=>complete('unavailable'),20000);
    };
    audio.onended = ()=>complete('ended');
    audio.onerror = ()=>complete('unavailable');
    audio.play().catch(()=>complete('unavailable'));
  }

  unlockPromptAudio() {
    if (!window.Audio) return;
    const audio = this.promptAudio ||= new window.Audio();
    const silence = orderWav([new Uint8Array(640)]);
    audio.src = 'data:audio/wav;base64,'+btoa(String.fromCharCode(...silence));
    audio.play().catch(()=>{});
  }

  canRecord() {
    return Boolean((window.AudioContext || window.webkitAudioContext) && window.AudioWorkletNode && navigator.mediaDevices?.getUserMedia
      && (document.permissionsPolicy || document.featurePolicy)?.allowsFeature?.('microphone') !== false);
  }

  open(service = '', { typed = false, inline = false } = {}) {
    if (!this.enabled) return;
    this.stopOtherVoice();
    this.close();
    this.language = this.getLanguage();
    this.inline = inline;
    this.automaticSubmission = false;
    this.stage = -1;
    this.sending = false;
    const c = this.c, tr = this.language === 'tr';
    const services = tr
      ? ['Fotoğraf renk düzenleme','Mezuniyet çekimi','Berber ve saç kesimi çekimi','Pasaport ve kimlik fotoğrafları','Portre çekimi']
      : ['تعديل ألوان الصور','تصوير التخرج','تصوير الحلاقة وقصّات الشعر','صور الجواز والهويات','تصوير شخصي'];
    const serviceLabel = services[orderServiceKeys.indexOf(service)];
    const options = orderServiceKeys.map((key,i)=>'<option value="'+key+'">'+services[i]+'</option>').join('');
    const channels = orderChannels.filter(key=>this.channels[key])
      .map(key=>'<option value="'+key+'">'+this.channelLabel(key)+'</option>').join('');
    const privacyCopy = copy[this.language];
    const emailNotice = this.channels.email ? ' '+privacyCopy.bookingEmailPrivacy : '';
    const bookingPrivacy = privacyCopy.bookingDataPrivacy+emailNotice+' '+privacyCopy.privacyContact;
    const intro = inline ? serviceLabel || '' : typed && serviceLabel ? serviceLabel+' · '+c.typedIntro : c.intro;
    const voiceNoticeText = inline ? c.inlinePrivacy : c.privacy;
    const voiceNotice = '<p id="order-voice-notice" class="dialog-alert">'+voiceNoticeText+'</p>';
    const privacy = inline ? '<details class="order-privacy" open><summary>'+(tr ? 'Gizlilik' : 'الخصوصية')+'</summary>'+voiceNotice+'</details>' : voiceNotice;
    const voiceConsent = '<label class="check-label"><input type="checkbox" id="order-voice-consent"><span>'+(tr ? 'Sesli çekim talebi için mikrofon sesimin Cloudflare tarafından metne dönüştürülmesine ve bu amaçla işlenmesine açık rıza veriyorum.' : 'أوافق صراحةً على معالجة صوت الميكروفون وتحويله إلى نص عبر Cloudflare لغرض إعداد طلب التصوير الصوتي.')+'</span></label>';
    const voiceStart = '<button type="button" class="button primary" id="order-start" aria-describedby="order-voice-notice">'+c.start+'</button>';
    const typedButton = '<button type="button" class="'+(inline ? 'button order-write' : 'text-link')+'" id="order-typed">'+c.typed+'</button>';
    const consent = '<section id="order-consent">'+(inline
      ? privacy+voiceConsent+'<div class="order-mode-actions">'+voiceStart+typedButton+'</div>'
      : privacy+voiceConsent+voiceStart+typedButton)+'</section>';
    const whenInput = '<input name="when" maxlength="160">';
    const schedule = inline
      ? '<div data-order-field="when"><div class="order-schedule">'+
        '<label>'+c.date+'<input id="order-date" type="date"></label>'+
        '<label>'+c.time+'<input id="order-time" type="time"></label></div>'+
        '<label id="order-spoken-when" hidden>'+c.when+whenInput+'</label></div>'
      : '<label data-order-field="when">'+c.when+whenInput+'</label>';
    this.dialog.innerHTML = [
      '<button type="button" id="order-close" class="dialog-close" aria-label="'+c.close+'">×</button>',
      '<div class="order-avatar" aria-hidden="true"><div class="orb"><div class="orb-shine"></div>'+
        '<div class="wave"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div></div></div>',
      '<h2 id="order-title">'+(inline ? (tr ? 'Çekim talebi' : 'طلب جلسة') : c.title)+'</h2>'+(intro ? '<p class="order-service-name">'+intro+'</p>' : ''),
      '<p id="order-data-notice">'+bookingPrivacy+'</p>',
      '<p id="order-status" role="status" aria-live="polite"></p>',
      '<button type="button" class="button secondary voice-withdrawal" id="order-withdraw-voice" hidden>'+copy[this.language].withdrawVoice+'</button>',
      inline ? '<p id="order-spoken-name" hidden></p>' : '',
      inline ? '' : consent,
      '<form id="order-form" hidden><p id="order-question" class="order-question" aria-live="polite"></p>',
      inline ? consent : '',
      '<button type="button" class="text-link" id="order-repeat">'+c.replay+'</button>',
      '<button type="button" class="text-link" id="order-mute" hidden>'+c.mute+'</button>',
      '<label data-order-field="service">'+c.service+'<select name="service" required><option value="">'+c.choose+'</option>'+options+'</select></label>',
      '<div data-order-field="name"><label>'+c.name+'<input name="name" maxlength="100" autocomplete="name" dir="auto" required></label>'+
      '<p id="order-name-error" class="order-field-error" hidden>'+c.nameRequired+'</p></div>',
      '<label data-order-field="channel">'+c.channel+'<select name="channel" required><option value="">'+c.choose+'</option>'+channels+'</select></label>',
      '<label data-order-field="contact"><span id="order-contact-label">'+c.contact+'</span><input name="contact" inputmode="email" autocomplete="email" maxlength="120" required dir="ltr"></label>',
      schedule,
      '<label data-order-field="notes">'+c.notes+'<textarea name="notes" maxlength="500" rows="2"></textarea></label>',
      '<div class="order-step-tools" id="order-step-tools"><button type="button" class="button primary" id="order-next">'+c.next+'</button>',
      '<button type="button" class="text-link" id="order-skip">'+c.skip+'</button></div>',
      '<p id="order-pending" hidden>'+c.pending+'</p><button type="submit" class="button primary" id="order-send" hidden>'+(inline ? (this.language === 'tr' ? 'E-posta taslağını hazırla' : 'جهّز مسودة البريد') : c.send)+'</button></form>',
      '<section id="order-receipt" hidden><h3>'+c.receiptTitle+'</h3><dl id="order-summary"></dl><p>'+c.pending+'</p></section>'
    ].join('');
    this.el('close').onclick = ()=>{ if (!this.sending) this.close(); };
    this.el('start').onclick = ()=>{
      if (orderFields[this.stage] === 'name') this.clearNameError();
      this.onPromptRequested?.();
      this.start(true);
    };
    this.el('withdraw-voice').onclick = () => {
      if (this.voiceStarting) {
        this.run++;
        this.starting = this.voiceStarting = false;
        this.el('start').disabled = this.el('typed').disabled = false;
      }
      automaticVoice.revoke();
      this.el('voice-consent').checked = false;
      this.cancelRecording();
      this.stopPrompt();
      this.setPhase('idle',copy[this.language].voiceWithdrawn);
      const nextControl = this.el('form').hidden || this.inline ? this.el('start') : this.el('next');
      nextControl.focus();
    };
    this.el('voice-consent').onchange = () => {
      if (!this.el('voice-consent').checked && (this.voiceStarting || this.stream)) this.el('withdraw-voice').click();
    };
    this.el('typed').onclick = () => {
      if (!inline) {
        this.start(false);
        return;
      }
      const key = orderFields[this.stage];
      if (!key) return;
      this.onPromptRequested?.();
      this.stopPrompt();
      this.setPhase('idle',inline ? '' : c.typedHint);
      const field = key === 'when' ? (this.turkishSchedule?.dateButton || this.el('date')) : this.field(key);
      field.focus();
    };
    this.el('next').onclick = ()=>this.advance();
    this.el('skip').onclick = ()=>{
      this.field('when').value = '';
      if (inline) {
        this.clearSchedule();
        this.el('spoken-when').hidden = true;
      }
      this.review();
    };
    if (inline) {
      if (tr) this.turkishSchedule = mountTurkishDateTime(this.el('date'), this.el('time'));
      this.el('date').onchange = this.el('time').onchange = () => {
        this.field('when').value = [this.el('date').value, this.el('time').value].filter(Boolean).join(' ');
        this.el('spoken-when').hidden = true;
      };
    }
    this.el('mute').onclick = ()=>{
      this.cancelRecording();
      this.setPhase('idle',inline ? '' : c.typedHint);
    };
    this.el('repeat').onclick = ()=>{
      this.onPromptRequested?.();
      if (this.stage < 5) this.ask(this.currentPrompt);
      else this.speak('review');
    };
    this.el('form').oninput = event=>{
      if (this.sending) return;
      this.stopTurn();
      this.stopPrompt();
      if (event.target === this.field('name')) {
        if (this.inline) this.el('spoken-name').hidden = true;
        if (event.target.value.trim()) this.clearNameError();
      }
      if (event.target === this.field('channel')) {
        this.automaticChannel = '';
      }
      if (event.target === this.field('contact')) event.target.removeAttribute('aria-invalid');
      this.setPhase('idle');
    };
    this.el('data-notice').after(bookingDisclosure(tr, true));
    this.el('form').onsubmit = event=>{
      event.preventDefault();
      if (this.stage < 5) this.advance();
      else this.send();
    };
    if (serviceLabel) this.field('service').value = service;
    this.setPhase('idle');
    if (inline) this.dialog.setAttribute('open', '');
    else this.dialog.showModal();
    if (inline) this.beginForm();
    else if (typed && serviceLabel) {
      this.el('start').hidden = true;
      this.start(false);
    } else if (!this.canRecord()) {
      this.el('start').hidden = true;
      this.setPhase('idle',c.micUnavailable);
    }
  }

  clearSchedule() {
    this.el('date').value = this.el('time').value = '';
    this.turkishSchedule?.refresh();
  }

  async requestSession() {
    const {response,result} = await fetchOrder('/api/order/session',10000,{
      method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({language:this.language,consent:true})
    });
    if (!response.ok || !result.token) throw new Error(result.error);
    return result.token;
  }

  beginForm(play = false) {
    this.el('consent').hidden = true;
    this.el('form').hidden = false;
    this.el('mute').hidden = !this.stream;
    this.stage = this.field('service').value ? 1 : 0;
    this.showStep(play);
  }

  async start(withVoice) {
    if (this.starting) return;
    if (withVoice && !this.el('voice-consent').checked) {
      this.setPhase('idle',this.language === 'tr' ? 'Sesli talep için ayrı ses işleme onayını işaretleyin. Yazarak da devam edebilirsiniz.' : 'للحجز الصوتي، حدّد الموافقة المستقلة على معالجة الصوت. يمكنك أيضاً المتابعة كتابة.');
      this.el('voice-consent').focus();
      return;
    }
    this.starting = true;
    this.voiceStarting = withVoice;
    this.el('start').disabled = this.el('typed').disabled = true;
    const run = this.run;
    try {
      if (withVoice) this.setPhase('processing',this.c.connectingMic);
      if (withVoice && this.canRecord()) this.unlockPromptAudio();
      const mic = withVoice && await this.prepareMicrophone();
      if (run !== this.run || !this.dialog.open) return;
      if (this.inline && !mic) {
        this.setPhase('idle',this.c.micUnavailable);
        return;
      }
      const token = this.token || await this.requestSession();
      if (run !== this.run || !this.dialog.open) {
        releaseOrderSession(token);
        return;
      }
      this.token = token;
      if (this.inline && this.stream) {
        this.el('mute').hidden = false;
        this.showStep(true, { listenImmediately: true });
      } else {
        this.beginForm(mic && Boolean(this.stream));
      }
      if (withVoice && !mic) this.setPhase('idle',this.c.micUnavailable);
    } catch(error) {
      if (run !== this.run) return;
      this.cancelRecording();
      this.setPhase('idle',this.sessionMessage(error));
    } finally {
      if (run === this.run) {
        this.starting = this.voiceStarting = false;
        this.el('withdraw-voice').hidden = !this.stream;
        this.el('start').disabled = this.el('typed').disabled = false;
      }
    }
  }

  showStep(play = Boolean(this.stream), { listenImmediately = false } = {}) {
    this.el('pending').hidden = true;
    this.el('kvkk')?.remove();
    const key = orderFields[this.stage];
    this.dialog.querySelectorAll('[data-order-field]').forEach(el=>{ el.hidden = el.dataset.orderField !== key; });
    this.el('skip').hidden = key !== 'when';
    const prompt = key === 'contact' ? 'email' : key;
    const copyKey = {service:'qService',name:'qName',channel:'qChannel',email:'qEmail',when:'qWhen'}[prompt];
    this.el('question').textContent = (this.inline && !play && this.c.directQuestions[copyKey]) || this.c[copyKey];
    this.currentPrompt = prompt;
    if (listenImmediately) {
      this.listenForAnswer();
    } else if (play || (this.inline && key !== 'name')) {
      this.onPromptRequested?.();
      this.ask(prompt);
    } else {
      this.setPhase('idle');
    }
  }

  ask(prompt) {
    this.stopTurn();
    this.setPhase('speaking',this.c.speaking);
    this.speak(prompt,()=>{
      if (this.stream) this.listenForAnswer();
      else this.setPhase('idle');
    });
  }

  validField(key) {
    const value = this.field(key).value.trim();
    if (key === 'service') return orderServiceKeys.includes(value);
    if (key === 'channel') return this.channels[value] === true;
    if (key === 'name') return Boolean(value);
    if (key === 'contact') return Boolean(orderEmail(value));
    return true;
  }

  clearNameError() {
    const field = this.field('name');
    field.removeAttribute('aria-invalid');
    field.removeAttribute('aria-describedby');
    this.el('name-error').hidden = true;
  }

  advance() {
    if (this.starting) return;
    const key = orderFields[this.stage];
    if (!key || !this.validField(key)) {
      if (key === 'name' && !this.stream) {
        const field = this.field(key);
        this.el('name-error').hidden = false;
        field.setAttribute('aria-invalid','true');
        field.setAttribute('aria-describedby','order-name-error');
        this.setPhase('idle');
        field.focus();
      } else if (key === 'contact' && !this.stream) {
        const field = this.field(key);
        field.setAttribute('aria-invalid','true');
        this.setPhase('idle',this.c.invalidEmail);
        field.focus();
      } else {
        this.setPhase('idle',this.c.invalid);
      }
      return;
    }
    if (key === 'name') this.clearNameError();
    this.stopTurn();
    this.stopPrompt();
    this.repeats = 0;
    if (key === 'contact') {
      const field = this.field('contact');
      field.removeAttribute('aria-invalid');
      field.value = orderEmail(field.value);
    }
    this.stage++;
    if (this.stage === orderFields.length) this.review();
    else this.showStep();
  }

  review() {
    const automatically = false;
    if (!this.el('kvkk')) this.el('send').before(readingBox('order-kvkk', this.language === 'tr', this.el('data-notice').textContent));
    this.automaticSubmission = automatically;
    this.stage = orderFields.length;
    this.cancelRecording();
    this.dialog.querySelectorAll('[data-order-field]').forEach(el=>{ el.hidden = false; });
    this.el('step-tools').hidden = true;
    if (this.inline) this.el('consent').hidden = true;
    this.el('send').hidden = automatically;
    this.el('repeat').hidden = automatically;
    this.el('question').textContent = automatically ? this.c.receiptTitle : this.c.review;
    this.el('pending').hidden = false;
    this.setPhase('review');
    if (automatically) this.send();
    else this.speak('review');
  }

  async prepareMicrophone() {
    if (!this.el('voice-consent').checked || !this.canRecord()) return false;
    const run = this.run, capture = ++this.captureRun;
    const current = ()=>run === this.run && capture === this.captureRun && !document.hidden && this.dialog.open;
    let resumeTimer;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      const audio = new AudioContext();
      this.audio = audio;
      // Mobile browsers need resume() to be requested during the Start tap.
      const activated = audio.state === 'running' ? Promise.resolve(true)
        : audio.resume().then(()=>audio.state === 'running',()=>false);
      const stream = await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true},video:false});
      if (!current()) {
        stream.getTracks().forEach(track=>track.stop());
        return false;
      }
      this.stream = stream;
      this.enableTracks(false);
      const resumed = await Promise.race([activated,new Promise(resolve=>{
        resumeTimer = setTimeout(()=>resolve(false),2500);
      })]);
      if (!current()) return false;
      if (!resumed) throw new Error('audio-suspended');
      await audio.audioWorklet.addModule(new URL('./microphone.js?v=mobile-audio-20261110',location.href).href);
      if (!current()) return false;
      this.source = audio.createMediaStreamSource(stream);
      this.worklet = new window.AudioWorkletNode(audio,'hamdi-microphone',{processorOptions:{outputRate:16000}});
      this.silence = audio.createGain();
      this.silence.gain.value = 0;
      this.worklet.port.onmessage = event=>this.receiveAudio(new Uint8Array(event.data));
      this.source.connect(this.worklet);
      this.worklet.connect(this.silence);
      this.silence.connect(audio.destination);
      return true;
    } catch {
      if (current()) this.cancelRecording();
      return false;
    } finally {
      clearTimeout(resumeTimer);
    }
  }

  enableTracks(enabled) {
    this.stream?.getAudioTracks().forEach(track=>{ track.enabled = enabled; });
  }

  listenForAnswer() {
    if (!this.stream || !this.dialog.open || document.hidden || !orderFields[this.stage]) return;
    this.stopTurn();
    this.turn = {chunks:[],lead:[],hits:0,quietMs:0,bytes:0,noise:0.003};
    this.enableTracks(true);
    this.setPhase('listening',this.c.listening);
    this.turnTimer = setTimeout(()=>{
      if (this.turn?.bytes) this.finishRecording();
      else {
        this.cancelRecording();
        this.setPhase('idle',this.c.noVoice);
      }
    },15000);
  }

  receiveAudio(chunk) {
    const turn = this.turn;
    if (!turn) return;
    const samples = new DataView(chunk.buffer,chunk.byteOffset,chunk.byteLength);
    let energy = 0;
    for (let i=0;i<chunk.length;i+=2) energy += (samples.getInt16(i,true)/32768)**2;
    const rms = Math.sqrt(energy/(chunk.length/2));
    const voiced = rms >= Math.max(0.008,Math.min(0.04,turn.noise*2.8));
    if (!turn.bytes) {
      turn.lead.push(chunk);
      if (turn.lead.length > 10) turn.lead.shift();
      turn.hits = voiced ? turn.hits+1 : 0;
      if (!voiced) turn.noise = turn.noise*0.9+rms*0.1;
      if (turn.hits < 3) return;
      turn.chunks = turn.lead;
      turn.bytes = turn.lead.reduce((total,part)=>total+part.length,0);
      return;
    }
    if (turn.bytes+chunk.length > maxAnswerBytes) {
      this.finishRecording();
      return;
    }
    turn.chunks.push(chunk);
    turn.bytes += chunk.length;
    turn.quietMs = voiced ? 0 : turn.quietMs+chunkMs;
    // Keep turn detection below one second, including for a dictated number.
    if (turn.quietMs >= (orderFields[this.stage] === 'contact' ? 864 : 672)) this.finishRecording();
  }

  stopTurn() {
    this.turnRun = (this.turnRun || 0)+1;
    clearTimeout(this.turnTimer);
    this.turn = null;
    this.enableTracks(false);
    this.transcription?.abort();
    this.transcription = null;
  }

  cancelRecording() {
    this.automaticChannel = '';
    this.captureRun = (this.captureRun || 0)+1;
    this.stopTurn();
    this.stream?.getTracks().forEach(track=>track.stop());
    this.stream = null;
    if (this.worklet) this.worklet.port.onmessage = null;
    this.source?.disconnect();
    this.worklet?.disconnect();
    this.silence?.disconnect();
    this.audio?.close().catch(()=>{});
    this.audio = this.source = this.worklet = this.silence = null;
    const mute = this.el('mute');
    if (mute) mute.hidden = true;
  }

  async finishRecording() {
    const chunks = this.turn?.chunks;
    this.stopTurn();
    if (!chunks?.length) return;
    const turn = this.turnRun, run = this.run, key = orderFields[this.stage];
    const controller = new AbortController();
    this.transcription = controller;
    const current = ()=>run === this.run && turn === this.turnRun && this.dialog.open && !document.hidden;
    this.setPhase('processing',this.c.processing);
    try {
      const {response,result} = await fetchOrder('/api/order/transcribe',15000,{
        method:'POST',headers:{'content-type':'audio/wav',authorization:'Bearer '+this.token},
        body:orderWav(chunks)
      },controller);
      if (!current()) return;
      if (!response.ok) throw new Error(result.error);
      const transcript = normalizedOrderReply(result.text);
      if (isOrderCancellation(transcript)) {
        this.cancelRecording();
        this.stopPrompt();
        releaseOrderSession(this.token);
        this.token = '';
        this.stage = -1;
        this.el('form').hidden = true;
        this.setPhase('idle',this.c.cancelled);
        return;
      }
      let value = result.text;
      if (key === 'service') value = orderService(value);
      if (key === 'channel') value = orderChannel(value);
      if (key === 'contact') value = orderEmail(value) || value;
      if (key === 'when' && /بدون موعد|بلا موعد|نتفق لاحقا|نتفق بعدين|sonra kararlaştıralım|zaman fark etmez/i.test(transcript)) value = '';
      if (key === 'channel' && value && !this.channels[value]) {
        this.repeatAnswer(this.c.channelUnavailable);
        return;
      }
      this.field(key).value = value;
      if (this.inline && key === 'when') {
        this.clearSchedule();
        this.el('spoken-when').hidden = !value;
      }
      if (!this.validField(key)) {
        this.repeatAnswer(key === 'contact' ? this.c.invalidEmail : this.c.invalid);
        return;
      }
      if (this.inline && key === 'name') {
        const spokenName = this.el('spoken-name');
        spokenName.textContent = this.c.spokenName+' '+this.field('name').value;
        spokenName.hidden = false;
      }
      if (key === 'channel') this.automaticChannel = value;
      this.advance();
    } catch(error) {
      if (!current()) return;
      if (error.message === 'no-speech') this.repeatAnswer();
      else {
        this.cancelRecording();
        if (['session-required','order-limit'].includes(error.message)) {
          releaseOrderSession(this.token);
          this.token = '';
        }
        this.setPhase('idle',this.sessionMessage(error));
      }
    }
  }

  repeatAnswer(message = this.c.invalid) {
    this.repeats = (this.repeats || 0)+1;
    if (this.repeats < 2 && this.stream) this.listenForAnswer();
    else {
      this.cancelRecording();
      this.setPhase('idle');
    }
    this.el('status').textContent = message+(this.stream?' '+this.c.listening:' '+this.c.typedHint);
  }

  showReceipt(data, id) {
    const c = this.c;
    const rows = [
      [c.reference,id],
      [c.service,this.field('service').selectedOptions[0]?.textContent],
      [c.name,data.name],
      [c.channel,this.channelLabel(data.channel)],
      [this.el('contact-label').textContent,data.contact],
      [c.when,data.when],
      [c.notes,data.notes]
    ];
    const summary = this.el('summary');
    summary.replaceChildren();
    for (const [label,value] of rows) {
      if (!value) continue;
      const term = document.createElement('dt'), detail = document.createElement('dd');
      term.textContent = label;
      detail.textContent = value;
      detail.dir = 'auto';
      summary.append(term,detail);
    }
    this.el('receipt').hidden = false;
  }

  async send() {
    if (this.sending || this.stage !== orderFields.length) return;
    if (!this.el('kvkk')?.querySelector('input')?.checked) {
      this.el('kvkk')?.querySelector('input')?.reportValidity();
      return;
    }
    if (!this.el('form').reportValidity()) {
      this.el('send').hidden = false;
      return;
    }
    for (const key of ['service','name','channel','contact']) {
      if (this.validField(key)) continue;
      this.field(key).focus();
      this.setPhase('review',key === 'contact' ? this.c.invalidEmail : this.c.invalid);
      this.el('send').hidden = false;
      return;
    }
    const data = Object.fromEntries(new FormData(this.el('form')));
    data.contact = orderEmail(data.contact);
    Object.assign(data,{language:this.language,confirmed:true});
    if (data.channel === 'email') {
      this.stopPrompt();
      const tr = this.language === 'tr';
      const subject = tr ? 'Fotoğraf çekimi talebi' : 'طلب حجز تصوير';
      const body = [
        this.c.service + ': ' + (this.field('service').selectedOptions[0]?.textContent || data.service),
        this.c.name + ': ' + data.name,
        this.el('contact-label').textContent + ': ' + data.contact,
        this.c.when + ': ' + (data.when || ''),
        this.c.notes + ': ' + (data.notes || '')
      ].join('\n');
      if (inlineBooking) {
        this.setPhase('review', tr ? 'Taslak hazır. E-posta taslağını aç düğmesine basın.' : 'المسودة جاهزة. اضغط «افتح مسودة البريد».');
        window.parent.postMessage({type:'hamdi-ai:booking-email-draft',subject,body}, embeddedParent);
      } else {
        this.setPhase('review', tr ? 'E-posta uygulamanızda mesajı gönderin. Henüz gönderim doğrulanmadı.' : 'أرسل الرسالة من تطبيق البريد. لم يتم تأكيد الإرسال بعد.');
        window.location.href = 'mailto:hamdihajiali76@gmail.com?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
      }
      return;
    }
    this.stopPrompt();
    this.sending = this.el('send').disabled = this.el('close').disabled = true;
    const run = this.run;
    this.setPhase('processing',this.c.sending+' '+this.channelLabel(data.channel));
    try {
      if (this.inline && !this.token) {
        try {
          const token = await this.requestSession();
          if (run !== this.run) {
            releaseOrderSession(token);
            return;
          }
          this.token = token;
        } catch (error) {
          if (run !== this.run) return;
          this.setPhase('review',this.sessionMessage(error));
          this.el('send').disabled = false;
          return;
        }
      }
      const {response,result} = await fetchOrder('/api/order/send',35000,{
        method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+this.token},
        body:JSON.stringify(data)
      });
      if (run !== this.run) return;
      if (result.error === 'order-limit' || result.error === 'session-required') {
        this.setPhase('idle',result.error === 'order-limit' ? this.c.limit : this.c.expired);
        this.el('send').hidden = true;
        return;
      }
      if (result.error === 'mail-rate-limited' || result.error === 'mail-server-rejected') {
        this.setPhase('idle',result.error === 'mail-rate-limited' ? this.c.mailBusy : this.c.mailRejected);
        this.el('send').hidden = true;
        return;
      }
      if (result.error === 'channel-unavailable' || result.error === 'sms-content-limit') {
        this.setPhase('review',result.error === 'channel-unavailable' ? this.c.channelUnavailable : this.c.smsLimit);
        this.el('send').disabled = false;
        this.el('send').hidden = false;
        return;
      }
      if (!response.ok || result.accepted !== true || result.channel !== data.channel) throw new Error('unconfirmed');
      this.stage++;
      this.el('form').hidden = true;
      const delivered = result.state === 'delivered';
      const status = delivered ? this.c.delivered : this.c.accepted;
      this.setPhase('review',status+' '+this.channelLabel(result.channel)+'.');
      this.showReceipt(data,result.id);
      if (!this.inline || this.automaticSubmission) this.speak(delivered?'delivered':'received');
    } catch {
      if (run !== this.run) return;
      this.setPhase('idle',this.c.unknown);
      this.el('send').hidden = true;
    } finally {
      if (run === this.run) {
        this.sending = false;
        this.el('close').disabled = false;
      }
    }
  }

  close() {
    this.run++;
    this.starting = this.voiceStarting = false;
    this.repeats = 0;
    this.cancelRecording();
    this.stopPrompt();
    this.promptAudio = null;
    this.turkishSchedule = null;
    if (this.dialog.open) this.dialog.close();
    if (!this.sending) releaseOrderSession(this.token);
    this.token = '';
    this.dialog.innerHTML = '';
  }
}


const copy = {
  ar: {
    skip:'انتقل للمحتوى', preview:'المساعد الصوتي', kicker:'مكتب استقبال الاستوديو', title:'اسأل براحتك.<br><em>والطلب بيوصل.</em>', intro:'تعرّف على خدمات Hamdi Photography، ثم جهّز طلب جلستك وراجعه قبل إرساله إلى بريد الاستوديو عبر Gmail.', requestAction:'جهّز طلب جلسة ↙', servicesAction:'شوف خدمات التصوير', note1:'عربي · Türkçe', note2:'أنت تراجع وترسل', note3:'الموعد بتأكيد الاستوديو', unavailable:'قيد الإعداد', voiceKicker:'مساعدة الاستوديو الصوتية', voiceTitle:'أهلًا، أنا نور، المساعدة الذكية للاستوديو.', voiceDescription:'أسئلة عن الخدمات؟ المحادثة للمعلومات العامة، وطلبك الشخصي إله نموذج مستقل.', talkAction:'تحدّث مع نور', voiceOffline:'الصوت غير متاح حالياً. يمكنك متابعة الطلب كتابةً.', voiceReady:'نور جاهزة للمحادثة لمدة تصل إلى دقيقتين.', mute:'كتم الميكروفون', unmute:'تشغيل الميكروفون', endCall:'إنهاء المحادثة', servicesKicker:'خدمات التصوير', servicesTitle:'شو حابب نصوّر؟', noPrices:'التفاصيل والأسعار تُنسّق مباشرة مع الاستوديو.', colorDesc:'تعديل الإضاءة والألوان لصورك الرقمية.', graduationDesc:'للشخص واللحظة اللي بدك تتذكّرها.', hairDesc:'تفاصيل القصّة والملمس من الزاوية المناسبة.', idDesc:'صور شخصية بحسب متطلبات معاملتك.', portraitDesc:'جلسة بورتريه تبرز شخصيتك.', requestKicker:'من هون بيبدأ التنسيق', requestTitle:'طلبك مرتب.<br><em>وكله قدامك.</em>', requestIntro:'اختر الخدمة واكتب التفاصيل المهمة. سنجهّز لك رسالة، وأنت تقرّر متى ترسلها.', step1:'املأ الطلب', step2:'راجع الرسالة', step3:'أرسلها داخل Gmail', studioPhone:'رقم الاستوديو', formPrivacy:'راجع طلبك قبل فتح مسودة Gmail. ترسل الرسالة بنفسك.', formTitle:'طلب جلسة', formTag:'موعد مقترح، غير مؤكد', serviceLabel:'الخدمة المطلوبة *', chooseService:'اختر الخدمة', nameLabel:'اسمك *', namePlaceholder:'كيف نناديك؟', dateLabel:'التاريخ المقترح (اختياري)', timeLabel:'الوقت المقترح (اختياري)', notesLabel:'تفاصيل إضافية (اختياري)', notesPlaceholder:'اكتب اللي بيساعدنا ننسّق جلستك…', reviewAction:'راجع الطلب قبل الإرسال', formNote:'ما في إرسال تلقائي. تأكيد الموعد بيجيك من الاستوديو.', faqKicker:'تفاصيل بتهمّك', faqTitle:'قبل ما ترسل.', faq1:'هل الطلب بيأكد الموعد؟', faq1Answer:'لا. الطلب بداية للتنسيق فقط، والاستوديو بيأكد معك الوقت والتفاصيل مباشرة.', faq2:'وين بتوصل معلوماتي؟', faq2Answer:'النموذج يجهّز رسالة على جهازك. لما تفتح Gmail، بتظهر التفاصيل هناك، ولازم تضغط إرسال بنفسك. المعلومات ما بتروح للمساعد الصوتي.', faq3:'هل في أسعار ثابتة؟', faq3Answer:'ما في أسعار ثابتة معروضة. الاستوديو بيوضّح السعر بعد معرفة تفاصيل طلبك.', ownerTitle:'عن خدمات الاستوديو', ownerNote:'يمكنك سؤال نور عن خدمات التصوير، وتجهيز طلب جلسة من النموذج. الموعد يحتاج تأكيد الاستوديو.', footerNote:'طلب واضح. وتنسيق مباشر.', reviewKicker:'الخطوة الأخيرة عندك', reviewTitle:'هاي رسالتك للاستوديو.', reviewIntro:'تأكد من التفاصيل. فتح Gmail ما يعني أنه تم إرسال الطلب.', reviewWarning:'داخل Gmail، اضغط «إرسال» ليصل الطلب. الموعد يحتاج تأكيد الاستوديو.', openGmail:'افتح الطلب في Gmail ↗', copyMessage:'انسخ الرسالة', editMessage:'ارجع وعدّل', consentTitle:'قبل ما نبدأ الصوت.', consentIntro:'المساعد آلي، ومخصص للأسئلة العامة عن خدمات التصوير. لا تذكر اسمك أو هاتفك أو أي بيانات شخصية؛ استخدم نموذج الطلب لها.', providerNotice:'الصوت ينتقل إلى خدمة Google. في الخطة المجانية قد تُستخدم المحادثة لتحسين منتجاتها. تشترط خدمة الصوت من Google أن يكون عمرك 18 سنة أو أكثر.', adultConsent:'عمري 18 سنة أو أكثر.', audioConsent:'أوافق على إرسال صوتي إلى Google في محادثاتي مع نور ضمن علامة التبويب هذه. يمكنني سحب الموافقة أو إغلاق علامة التبويب.', voiceLimit:'المحادثة الصوتية محددة بدقيقتين. لتنسيق الموعد استخدم نموذج الطلب.', startVoice:'ابدأ المحادثة', skipVoice:'انتقل مباشرة لطلب جلسة', voiceDisabled:'المحادثة الصوتية ليست مفعّلة بعد. يمكنك استخدام نموذج الطلب مباشرة.', copied:'تم نسخ الرسالة.', copyFailed:'تعذّر النسخ التلقائي. يمكنك تحديد نص الرسالة ونسخه يدويًا.', openedDraft:'بعد فتح Gmail، راجع الرسالة واضغط إرسال. لم نؤكّد وصولها أو الموعد.', errorService:'اختر إحدى الخدمات.', errorName:'اكتب الاسم أولًا.', errorDate:'اختر تاريخًا صحيحًا غير سابق لليوم. الوقت يحتاج تاريخًا أيضًا.', errorTime:'تحقق من الوقت المقترح.', close:'إغلاق', connecting:'جاري تجهيز اتصال الصوت…', listening:'الميكروفون يعمل — تفضّل، عم اسمعك.', speaking:'نور بتردّ بالصوت. فيك تقاطعها.', muted:'الميكروفون مكتوم.', ended:'انتهت المحادثة، وتوقف الميكروفون.', limit:'انتهت مدة التجربة. فيك تكمل طلبك بالنموذج.', permission:'لم يُسمح باستخدام الميكروفون. يمكنك متابعة الطلب كتابةً.', unsupported:'المتصفح لا يدعم هذه المحادثة الصوتية. استخدم النموذج أو متصفحًا حديثًا.', quota:'وصلت التجربة لحدّ الاستخدام. نموذج الطلب ما زال متاحًا.', voiceError:'تعذّر بدء المحادثة الصوتية. جرّب لاحقًا أو أكمل بالنموذج.', active:'محادثة جارية', ready:'جاهز للتجربة', draftService:'الخدمة المختارة'
  },
  tr: {
    skip:'İçeriğe geç', preview:'Sesli asistan', kicker:'STÜDYO KARŞILAMA MASASI', title:'Rahatça sor.<br><em>Talebin ulaşsın.</em>', intro:'Hamdi Photography hizmetlerini keşfet. Çekim talebini hazırla, gözden geçir ve stüdyoya Gmail üzerinden kendin gönder.', requestAction:'Çekim talebi hazırla ↘', servicesAction:'Fotoğraf hizmetlerini keşfet', note1:'Türkçe · عربي', note2:'Sen inceler ve gönderirsin', note3:'Randevu stüdyo onayıyla', unavailable:'Hazırlanıyor', voiceKicker:'STÜDYONUN SESLİ ASİSTANI', voiceTitle:'Merhaba, ben Nur.', voiceDescription:'Hizmetlerle ilgili soruların mı var? Genel bilgi için konuş; kişisel talebini ayrı formdan ilet.', talkAction:'Nur ile konuş', voiceOffline:'Ses şu anda kullanılamıyor. Talep formunu kullanabilirsin.', voiceReady:'Nur ile iki dakikaya kadar sesli görüşebilirsiniz.', mute:'Mikrofonu kapat', unmute:'Mikrofonu aç', endCall:'Konuşmayı bitir', servicesKicker:'FOTOĞRAF HİZMETLERİ', servicesTitle:'Ne çekelim?', noPrices:'Ayrıntılar ve fiyatlar doğrudan stüdyoyla netleştirilir.', colorDesc:'Dijital fotoğraflarında ışık ve renk düzenleme.', graduationDesc:'Hatırlamak istediğin kişi ve an için.', hairDesc:'Kesimin ve dokunun doğru açıdan detayları.', idDesc:'İşleminin gerekliliklerine uygun kişisel fotoğraflar.', portraitDesc:'Kişiliğini yansıtan bir portre çekimi.', requestKicker:'PLANLAMA BURADA BAŞLAR', requestTitle:'Talebin düzenli.<br><em>Her şey önünde.</em>', requestIntro:'Hizmeti seç ve önemli ayrıntıları yaz. Mesajını hazırlayalım; ne zaman göndereceğine sen karar ver.', step1:'Formu doldur', step2:'Mesajı incele', step3:'Gmail’de gönder', studioPhone:'Stüdyo telefonu', formPrivacy:'Gmail taslağını açmadan önce talebinizi inceleyin. Mesajı siz gönderirsiniz.', formTitle:'Çekim talebi', formTag:'Önerilen zaman; henüz onaylı değil', serviceLabel:'İstediğin hizmet *', chooseService:'Bir hizmet seç', nameLabel:'Adın *', namePlaceholder:'Sana nasıl hitap edelim?', dateLabel:'Önerilen tarih (isteğe bağlı)', timeLabel:'Önerilen saat (isteğe bağlı)', notesLabel:'Ek ayrıntılar (isteğe bağlı)', notesPlaceholder:'Çekimi planlamamıza yardımcı olacak ayrıntılar…', reviewAction:'Göndermeden önce incele', formNote:'Otomatik gönderilmez. Randevuyu stüdyo onaylar.', faqKicker:'BİLMEN GEREKENLER', faqTitle:'Göndermeden önce.', faq1:'Talep, randevuyu kesinleştirir mi?', faq1Answer:'Hayır. Bu yalnızca bir planlama talebidir. Stüdyo zaman ve ayrıntıları seninle doğrudan netleştirir.', faq2:'Bilgilerim nereye gider?', faq2Answer:'Form, mesajı cihazında hazırlar. Gmail’i açınca ayrıntılar orada görünür; Gönder düğmesine kendin basmalısın. Bilgiler sesli asistana gönderilmez.', faq3:'Sabit fiyat var mı?', faq3Answer:'Sabit fiyat gösterilmiyor. Stüdyo, talebinin ayrıntılarına göre fiyatı seninle netleştirir.', ownerTitle:'Stüdyo hizmetleri hakkında', ownerNote:'Nur’a fotoğraf hizmetlerini sorabilir, form üzerinden çekim talebi oluşturabilirsiniz. Randevu stüdyo onayıyla kesinleşir.', footerNote:'Net talep. Doğrudan iletişim.', reviewKicker:'SON ADIM SENDE', reviewTitle:'Stüdyoya mesajın burada.', reviewIntro:'Ayrıntıları kontrol et. Gmail’in açılması, mesajın gönderildiği anlamına gelmez.', reviewWarning:'Talebin ulaşması için Gmail’de Gönder’e bas. Randevu stüdyonun onayını gerektirir.', openGmail:'Talebi Gmail’de aç ↗', copyMessage:'Mesajı kopyala', editMessage:'Geri dön ve düzenle', consentTitle:'Ses başlamadan önce.', consentIntro:'Bu, fotoğraf hizmetleri hakkında genel bilgi sunan yapay zekâ asistanıdır. Adını, telefonunu veya kişisel bilgilerini söyleme; bunlar için ayrı formu kullan.', providerNotice:'Ses Google hizmetine aktarılır. Ücretsiz planda konuşma, ürünlerini geliştirmek için kullanılabilir. Google sesli hizmeti, 18 yaşında veya daha büyük olmanı gerektirir.', adultConsent:'18 yaşında veya daha büyüğüm.', audioConsent:'Bu tarayıcı sekmesinde Nur görüşmelerim için sesimin Google’a aktarılmasına izin veriyorum. İznimi geri çekebilir veya sekmeyi kapatabilirim.', voiceLimit:'Sesli görüşme iki dakika ile sınırlıdır. Randevu planlamak için talep formunu kullanın.', startVoice:'Konuşmayı başlat', skipVoice:'Doğrudan çekim talebine geç', voiceDisabled:'Sesli görüşme henüz etkin değil. Talep formunu doğrudan kullanabilirsin.', copied:'Mesaj kopyalandı.', copyFailed:'Otomatik kopyalama başarısız. Metni seçip elle kopyalayabilirsin.', openedDraft:'Gmail açıldığında mesajı inceleyip Gönder’e bas. İletilme veya randevu onayı verilmedi.', errorService:'Bir hizmet seç.', errorName:'Önce adını yaz.', errorDate:'Bugünden önce olmayan geçerli bir tarih seç. Saat için tarih de gerekir.', errorTime:'Önerilen saati kontrol et.', close:'Kapat', connecting:'Ses bağlantısı hazırlanıyor…', listening:'Mikrofon açık — seni dinliyorum.', speaking:'Nur sesli yanıtlıyor. Sözünü kesebilirsin.', muted:'Mikrofon kapalı.', ended:'Konuşma bitti; mikrofon durduruldu.', limit:'Deneme süresi sona erdi. Formdan devam edebilirsin.', permission:'Mikrofon izni verilmedi. Yazılı formdan devam edebilirsin.', unsupported:'Tarayıcı sesli görüşmeyi desteklemiyor. Formu veya güncel bir tarayıcıyı kullan.', quota:'Deneme kullanım sınırına ulaştı. Talep formu hâlâ kullanılabilir.', voiceError:'Sesli görüşme başlatılamadı. Daha sonra dene veya formdan devam et.', active:'Görüşme sürüyor', ready:'Denemeye hazır', draftService:'Seçilen hizmet'
  }
};

Object.assign(copy.ar, { bookingAction:'طلب موعد عبر Gmail ↙', 'test-waiting':'جاري انتظار المقطع الصوتي…', 'test-speaking':'جاري تشغيل المقطع الصوتي.' });
Object.assign(copy.tr, { bookingAction:'Gmail ile randevu talebi ↘', 'test-waiting':'Ses örneği bekleniyor…', 'test-speaking':'Ses örneği oynatılıyor.' });
const delivery = document.documentElement.dataset.delivery;
for (const [locale,message] of [
  ['ar','الميكروفون غير متاح هون. فيك تفتح نفس الموقع في Safari أو Chrome وتسمح بالميكروفون، أو تتابع طلبك كتابة.'],
  ['tr','Mikrofon burada kullanılamıyor. Aynı siteyi Safari veya Chrome’da açıp izin verebilir ya da yazarak devam edebilirsin.']
]) {
  Object.assign(copy[locale],{permission:message,unsupported:message});
}
const pageOptions = new URLSearchParams(location.search);
const embeddedParent = pageOptions.get('parentOrigin');
const embedded = pageOptions.get('embed') === '1' && window.parent !== window
  && [
    'https://hamdihajiali3-cell.github.io',
    'https://hamdi--photography.hamdihajiali3.workers.dev',
    'https://hamdiphoto.com.tr',
    'https://www.hamdiphoto.com.tr',
  ].includes(embeddedParent);
const requestedService = pageOptions.get('bookingService');
const bookingService = embedded && Object.hasOwn(SERVICES, requestedService) ? requestedService : '';
const bookingPrewarm = embedded && pageOptions.get('presentation') === 'inline' && pageOptions.get('prewarm') === '1';
const inlineBooking = Boolean((bookingService || bookingPrewarm) && pageOptions.get('presentation') === 'inline');
if (inlineBooking) {
  document.documentElement.dataset.inlineBooking = 'true';
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    event.preventDefault();
    window.parent.postMessage({type:'hamdi-ai:close-booking'}, embeddedParent);
  });
}
const consultation = embedded && !inlineBooking;
const automaticConversation = consultation && pageOptions.get('autoStart') === '1';
if (consultation) {
  document.documentElement.dataset.consultation = 'true';
  document.documentElement.dataset.floatingNur = 'true';
  copy.ar.voiceDescription = 'اسأل عن خدمات التصوير والمساعد بيساعدك تختار الجلسة. للحجز، افتح بطاقة الخدمة.';
  copy.tr.voiceDescription = 'Çekim hizmetlerini sor, asistan uygun çekimi seçmene yardım etsin. Talep oluşturmak için hizmet kartını aç.';
}
if (embedded) {
  document.documentElement.dataset.embedded = 'true';
  Object.assign(copy.ar, { bookingAction:'طلب موعد ↙' });
  Object.assign(copy.tr, { bookingAction:'Randevu talebi ↘' });
}
const staticDelivery = delivery === 'static' || (delivery === 'hybrid' && location.hostname.endsWith('.github.io'));
if (delivery === 'hybrid' && !staticDelivery) {
  Object.assign(copy.ar, {
    preview:'المساعد الصوتي', ready:'جاهز للمحادثة',
    voiceReady:'اسأل عن الخدمات بالصوت، لمدة تصل إلى دقيقتين.',
    voiceOffline:'الصوت غير متاح حالياً. يمكنك استخدام نموذج الطلب.',
    voiceLimit:'مدة المحادثة دقيقتان. لإرسال تفاصيل الحجز، استخدم طلب موعد.',
    limit:'انتهت مدة المحادثة. فيك تكمل بطلب موعد.',
    quota:'وصل المساعد لحد الاستخدام اليوم. فيك تكمل بطلب موعد.',
    ownerTitle:'عن المساعد الصوتي',
    ownerNote:'اسأل المساعد عن خدمات التصوير. لتنسيق موعد، افتح طلب موعد.'
  });
  Object.assign(copy.tr, {
    preview:'Sesli asistan', ready:'Görüşmeye hazır',
    voiceReady:'Hizmetleri sesli sor; görüşme en fazla iki dakika sürer.',
    voiceOffline:'Ses şu anda kullanılamıyor. Talep formunu kullanabilirsin.',
    voiceLimit:'Görüşme iki dakika sürer. Rezervasyon bilgilerini randevu talebinden gönder.',
    limit:'Görüşme süresi doldu. Randevu talebiyle devam edebilirsin.',
    quota:'Asistan günlük kullanım sınırına ulaştı. Randevu talebiyle devam edebilirsin.',
    ownerTitle:'Sesli asistan hakkında',
    ownerNote:'Asistana fotoğraf hizmetlerini sorabilirsin. Tarih belirlemek için randevu talebi oluştur.'
  });
}
Object.assign(copy.ar, { testVoice:'اسمع صوت نور', testConsentIntro:'سنرسل نصاً تعريفياً عاماً إلى Google ونشغّل المقطع الصوتي. يمكنك سماعه بدون فتح الميكروفون.', testAudioConsent:'أوافق على طلب المقطع الصوتي من Google وتشغيله.', testStart:'شغّل المقطع الصوتي', 'test-complete':'انتهى تشغيل المقطع الصوتي.', 'provider-auth':'تعذر التحقق من خدمة الصوت. يمكنك متابعة الطلب بالنموذج.', 'provider-model':'خدمة الصوت تحتاج مراجعة إعدادها. يمكنك استخدام نموذج الطلب.', 'provider-network':'تعذر الاتصال الصوتي. حاول لاحقاً أو استخدم نموذج الطلب.' });
Object.assign(copy.tr, { testVoice:'Nur’un sesini dinle', testConsentIntro:'Google’a genel bir tanıtım metni gönderilir ve ses örneği oynatılır. Dinlerken mikrofonun kapalı kalır.', testAudioConsent:'Google’dan ses örneğinin istenmesini ve oynatılmasını kabul ediyorum.', testStart:'Ses örneğini oynat', 'test-complete':'Ses örneği tamamlandı.', 'provider-auth':'Sesli hizmet doğrulanamadı. Talep formundan devam edebilirsin.', 'provider-model':'Sesli hizmetin ayarları incelenmeli. Talep formunu kullanabilirsin.', 'provider-network':'Ses bağlantısı kurulamadı. Daha sonra dene veya formu kullan.' });
if (staticDelivery) {
  Object.assign(copy.ar, {
    preview:'نسخة تجريبية', title:'اختار جلستك.<br><em>وجهّز طلبك.</em>',
    voiceDescription:'المساعد الصوتي قيد الإعداد. يمكنك الآن تجهيز طلب جلسة ومراجعته عبر النموذج.',
    talkAction:'الصوت قيد الإعداد', voiceOffline:'المحادثة الصوتية غير مفعّلة حالياً. جهّز طلبك من النموذج أدناه.',
    ownerTitle:'عن هذه النسخة', ownerNote:'يمكنك تجهيز طلب جلسة ومراجعته قبل فتح Gmail. إرسال الرسالة يتم بواسطتك، ويؤكد الاستوديو الموعد والتفاصيل مباشرة. المساعد الصوتي قيد الإعداد.'
  });
  Object.assign(copy.tr, {
    preview:'Deneme sürümü', title:'Çekimini seç.<br><em>Talebini hazırla.</em>',
    voiceDescription:'Sesli asistan hazırlanıyor. Şimdilik formdan çekim talebini hazırlayıp gözden geçirebilirsin.',
    talkAction:'Sesli asistan hazırlanıyor', voiceOffline:'Sesli görüşme şu anda etkin değil. Aşağıdaki formdan talebini hazırlayabilirsin.',
    ownerTitle:'Bu sürüm hakkında', ownerNote:'Gmail’i açmadan önce çekim talebini hazırlayıp inceleyebilirsin. Mesajı sen gönderirsin; randevu ve ayrıntıları stüdyo doğrudan onaylar. Sesli asistan hazırlanıyor.'
  });
}
const $ = selector => document.querySelector(selector);
Object.assign(copy.ar, { 'activation-required':'اضغط على المساعد لتفعيل الصوت بهالمتصفح.', automaticReady:'اضغط على المساعد لبدء المحادثة.', automaticConnecting:'عم جهّز المحادثة…', orbAction:'تشغيل المحادثة الصوتية' });
Object.assign(copy.tr, { 'activation-required':'Bu tarayıcıda sesi etkinleştirmek için asistana dokun.', automaticReady:'Konuşmayı başlatmak için asistana dokun.', automaticConnecting:'Görüşme hazırlanıyor…', orbAction:'Sesli görüşmeyi başlat' });
Object.assign(copy.ar, {
  'activation-required':'المس نور لتفعيل الصوت بهالمتصفح.',
  automaticReady:'المس نور لبدء المحادثة.',
  unsupported:'الصوت غير متاح داخل هالمتصفح. افتح نفس الموقع في Chrome أو Safari، أو تابع طلبك كتابة.',
  permission:'الميكروفون غير مسموح. فعّله من أذونات الموقع، أو تابع طلبك كتابة.',
  quota:'الصوت وصل لحد الاستخدام المتاح حاليًا. جرّب بعد قليل أو تابع طلبك كتابة.'
});
Object.assign(copy.tr, {
  'activation-required':'Bu tarayıcıda sesi açmak için Nur’a dokun.',
  automaticReady:'Görüşmeyi başlatmak için Nur’a dokun.',
  unsupported:'Bu tarayıcıda ses kullanılamıyor. Aynı siteyi Chrome veya Safari’de aç ya da talebini yazarak tamamla.',
  permission:'Mikrofon izni kapalı. Site izinlerinden açabilir veya yazarak devam edebilirsin.',
  quota:'Sesli hizmet şu an kullanım sınırına ulaştı. Biraz sonra dene veya talebini yazarak tamamla.'
});
const form = $('#booking-form'), review = $('#review-dialog'), voiceDialog = $('#voice-dialog');
let language = 'ar', configured = false, currentMessage = '', lastVoiceState = '', transcriptText = '', consentMode = 'microphone';
let automaticVoice, pageClosing = false;
const text = key => copy[language][key];
const show = dialog => { if (!dialog.open) { if (dialog.showModal) dialog.showModal(); else dialog.setAttribute('open', ''); } };
const hide = dialog => { if (dialog.close) dialog.close(); else dialog.removeAttribute('open'); };
Object.assign(copy.ar,{queued:'نور مشغولة حالياً. دورك في الانتظار:', 'queue-unavailable':'طابور المحادثات ممتلئ أو انتهت مدة الانتظار. يمكنك المحاولة لاحقاً أو طلب موعد.'});
Object.assign(copy.tr,{queued:'Nur şu anda meşgul. Sıranız:', 'queue-unavailable':'Görüşme sırası dolu veya bekleme süresi sona erdi. Daha sonra deneyebilir ya da randevu talep edebilirsin.'});
Object.assign(copy.ar,{withdrawVoice:'سحب الموافقة الصوتية',voiceWithdrawn:'سُحبت الموافقة الصوتية وتوقف الميكروفون.'});
Object.assign(copy.tr,{withdrawVoice:'Ses iznini geri çek',voiceWithdrawn:'Ses izni geri çekildi ve mikrofon durduruldu.'});
Object.assign(copy.ar,{
  privacyContact:'للتواصل بشأن الخصوصية: '+CONTACT.email,
  bookingDataPrivacy:'تُستخدم بياناتك للرد على طلب التصوير وتنسيق الموعد.',
  bookingEmailPrivacy:'يفتح طلب الحجز في تطبيق البريد لديك، ولا يُرسل حتى تضغط إرسال.',
  testProviderNotice:'يطلب الاختبار عينة صوتية من Google من دون تشغيل الميكروفون.',
});
Object.assign(copy.tr,{
  privacyContact:'Gizlilikle ilgili iletişim: '+CONTACT.email,
  bookingDataPrivacy:'Talep bilgileriniz çekim talebini yanıtlamak ve randevuyu planlamak için kullanılır.',
  bookingEmailPrivacy:"Rezervasyon talebi e-posta uygulamanızda açılır; siz gönderene kadar iletilmez.",
  testProviderNotice:'Test, mikrofonu açmadan Google’dan bir ses örneği ister.',
});
function setVoiceState(state,detail) {
  lastVoiceState = state;
  const active = ['connecting', 'queued', 'listening', 'speaking', 'muted'].includes(state);
  if (consultation) {
    const orb = $('#orb-scene');
    orb.setAttribute('aria-hidden', 'false');
    // The visual controls are hidden in the embedded floating view. The orb
    // remains keyboard/touch accessible to start or end the call.
    orb.setAttribute('aria-label', active ? text('endCall') : text('orbAction'));
    orb.setAttribute('tabindex', configured ? '0' : '-1');
    if (configured) orb.setAttribute('role', 'button');
    else orb.removeAttribute('role');
  }
  $('#call-controls').hidden = !active;
  $('#withdraw-voice').hidden = !(automaticVoice?.hasConsent() || (active && consentMode === 'microphone'));
  // Hide the disabled start button during a live call; end/mute controls are displayed instead.
  if (consultation) $('#open-voice').hidden = active;
  $('#open-voice').disabled = active || !configured;
  $('#open-voice-test').disabled = active || !configured;
  document.documentElement.dataset.voiceState = state || (configured ? 'ready' : 'disabled');
  $('#orb-scene').classList.toggle('live', state === 'speaking' || state === 'listening');
  $('#voice-badge').classList.toggle('active', active);
  $('#voice-badge').textContent = text(active ? 'active' : configured ? 'ready' : 'unavailable');
  const displayState = consentMode === 'playback' ? ({ listening:'test-waiting', speaking:'test-speaking' }[state] || state) : state;
  $('#voice-status').textContent = text(displayState === 'unavailable' ? 'voiceError' : displayState) || text(configured ? 'voiceReady' : 'voiceOffline');
  if (consultation && !state && configured) $('#voice-status').textContent = text(automaticConversation ? 'automaticConnecting' : 'automaticReady');
  if(state==='queued') $('#voice-status').textContent=text('queued')+' '+detail;
  $('#mute-voice').disabled=state==='queued'||state==='connecting';
  $('#mute-voice').textContent = text(state === 'muted' ? 'unmute' : 'mute');
  if (!active) { transcriptText = ''; $('#transcript').textContent = ''; $('#transcript').hidden = true; }
}
const voice = new CustomerVoice({ onState: setVoiceState, onTranscript: value => { transcriptText = (transcriptText + value).slice(-1500); $('#transcript').textContent = transcriptText; $('#transcript').hidden = false; }, matchService: orderService, onOrder: service => {
  if (consultation) {
    window.parent.postMessage({type:'hamdi-ai:booking',service:Object.hasOwn(SERVICES,service) ? service : '',language}, embeddedParent);
  } else if (orderAssistant.enabled) {
    orderAssistant.open(service);
  } else {
    selectService(service);
    openBooking();
  }
} });
const orderAssistant = new OrderAssistant({
  getLanguage: () => language,
  stopOtherVoice: () => voice.stop(false),
  onState: setVoiceState,
  onPromptRequested: inlineBooking
    ? () => window.parent.postMessage({type:'hamdi-ai:stop-opening-audio'}, embeddedParent)
    : undefined,
});
if (!consultation) orderAssistant.configure().then(enabled => {
  if (!enabled) {
    if (bookingPrewarm) return;
    if (bookingService) window.parent.postMessage({type:'hamdi-ai:booking',service:bookingService,language}, embeddedParent);
    return;
  }
  if (bookingPrewarm) {
    window.parent.postMessage({type:'hamdi-ai:booking-warm'}, embeddedParent);
    return;
  }
  Object.assign(copy.ar, { voiceDescription:'اطلب جلستك بالصوت. المساعد يسمع أجوبتك ويعرض الطلب للمراجعة قبل الإرسال.', bookingAction:'احجز طلب عبر المساعد ↙' });
  Object.assign(copy.tr, { voiceDescription:'Çekim talebini sesle hazırla. Asistan yanıtlarını dinler ve göndermeden önce talebini incelemene imkân verir.', bookingAction:'Asistanla çekim talebi ↘' });
  $('[data-t="voiceDescription"]').textContent = text('voiceDescription');
  $('.voice-booking').textContent = text('bookingAction');
  if (bookingService) orderAssistant.open(bookingService, { typed: true, inline: inlineBooking });
  if (inlineBooking) {
    window.parent.postMessage({type:'hamdi-ai:booking-ready'}, embeddedParent);
    if (typeof ResizeObserver !== 'function') return;
    const booking = orderAssistant.dialog;
    new ResizeObserver(() => {
      const height = Math.ceil(booking.getBoundingClientRect().height);
      if (height) window.parent.postMessage({type:'hamdi-ai:order-height',height}, embeddedParent);
    }).observe(booking);
  }
});
function updateConsent() {
  $('#confirm-voice').disabled = !configured || !$('#adult-check').checked || !$('#voice-check').checked;
  $('#voice-dialog-status').textContent = configured ? '' : text('voiceDisabled');
  $('[data-t="consentIntro"]').textContent = text(consentMode === 'playback' ? 'testConsentIntro' : 'consentIntro');
  $('[data-t="providerNotice"]').textContent = text(consentMode === 'playback' ? 'testProviderNotice' : 'providerNotice')+' '+text('privacyContact');
  $('[data-t="audioConsent"]').textContent = text(consentMode === 'playback' ? 'testAudioConsent' : 'audioConsent');
  $('#confirm-voice').textContent = text(consentMode === 'playback' ? 'testStart' : 'startVoice');
  $('#mute-voice').hidden = consentMode === 'playback';
}
automaticVoice = new AutomaticVoice({
  storage: () => window.sessionStorage,
  canStart: () => consultation && configured && !voice.active && !document.hidden && !pageClosing,
  showConsent: () => prepareVoice('microphone'),
  start: async () => { consentMode = 'microphone'; hide(voiceDialog); await voice.start(language, { microphone: true }); },
});
function setLanguage(next) {
  if (!copy[next]) return;
  if (orderAssistant.dialog.open) orderAssistant.close();
  if (voice.active) voice.stop(false);
  language = next;
  document.documentElement.lang = language; document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
  document.title = language === 'ar' ? 'نور | Hamdi Photography' : 'Nur | Hamdi Photography';
  document.querySelectorAll('[data-t]').forEach(el => { if (copy[language][el.dataset.t]) el.textContent = text(el.dataset.t); });
  const notice = $('[data-t="formPrivacy"]');
  notice.textContent = text('formPrivacy')+' '+text('privacyContact');
  document.getElementById('booking-intro-kvkk')?.remove();
  const disclosure = bookingDisclosure(language === 'tr', false);
  disclosure.id = 'booking-intro-kvkk';
  notice.after(disclosure);
  document.getElementById('booking-kvkk')?.remove();
  document.querySelector('#booking-form .review-button')?.before(readingBox('booking-kvkk', language === 'tr', notice.textContent));
  document.querySelectorAll('[data-t-html]').forEach(el => { el.innerHTML = text(el.dataset.tHtml); });
  document.querySelectorAll('[data-placeholder]').forEach(el => { el.placeholder = text(el.dataset.placeholder); });
  document.querySelectorAll('[data-service-name]').forEach(el => { el.textContent = SERVICES[el.dataset.serviceName][language]; });
  document.querySelectorAll('[data-language]').forEach(el => el.setAttribute('aria-pressed', String(el.dataset.language === language)));
  document.querySelectorAll('.dialog-close').forEach(el => el.setAttribute('aria-label', text('close')));
  $('.language').setAttribute('aria-label', language === 'ar' ? 'اللغة' : 'Dil');
  $('#form-error').hidden = true; $('#review-status').textContent = '';
  setVoiceState(''); updateConsent();
  if (review.open) refreshReview();
}
document.querySelectorAll('[data-language]').forEach(button => button.addEventListener('click', () => {
  const next = button.dataset.language;
  if (next === language || !['ar', 'tr'].includes(next)) return;
  if (consultation && pageOptions.get('languageNavigation') === 'parent') {
    window.parent.postMessage({ type: 'hamdi-ai:language', language: next }, embeddedParent);
    return;
  }
  const nextPage = new URL(location.href);
  nextPage.searchParams.set('lang', next);
  location.assign(nextPage.href);
}));

function selectService(value) {
  $('#service').value = value;
  document.querySelectorAll('[data-service]').forEach(button => button.classList.toggle('selected', button.dataset.service === value));
}
function openBooking(focusId = 'service') {
  if (voice.active) voice.stop();
  if (orderAssistant.enabled) { orderAssistant.open($('#service').value); return; }
  if (embedded) {
    window.parent.postMessage({ type:'hamdi-ai:booking', service:$('#service').value, language }, embeddedParent);
    return;
  }
  form.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  $('#' + focusId).focus({ preventScroll: true });
}
document.querySelectorAll('a[href="#booking-form"]').forEach(link => link.addEventListener('click', event => { event.preventDefault(); openBooking(); }));
document.querySelectorAll('[data-service]').forEach(button => button.addEventListener('click', () => { selectService(button.dataset.service); openBooking('name'); }));
$('#service').addEventListener('change', () => selectService($('#service').value));
$('#date').min = localDate();
$('#notes').addEventListener('input', () => { $('#notes-count').textContent = $('#notes').value.length; });
form.addEventListener('focusin', () => { if (voice.active) voice.stop(); });
form.addEventListener('input', event => { event.target.removeAttribute('aria-invalid'); $('#form-error').hidden = true; });

function refreshReview() {
  const result = validateBooking(Object.fromEntries(new FormData(form)));
  if (!result.valid) return null;
  currentMessage = bookingMessage(result.data, language);
  $('#message-preview').textContent = currentMessage;
  $('#message-preview').dir = language === 'ar' ? 'rtl' : 'ltr';
  $('#gmail-link').href = gmailUrl(currentMessage);
  return result;
}
form.addEventListener('submit', event => {
  event.preventDefault(); if (voice.active) voice.stop();
  const result = validateBooking(Object.fromEntries(new FormData(form)));
  form.querySelectorAll('[aria-invalid]').forEach(el => el.removeAttribute('aria-invalid'));
  if (!result.valid) {
    const labels = { service: 'errorService', name: 'errorName', date: 'errorDate', time: 'errorTime' };
    $('#form-error').textContent = [...new Set(result.errors)].map(key => text(labels[key])).join(' ');
    $('#form-error').hidden = false;
    result.errors.forEach(key => $(`#${key}`).setAttribute('aria-invalid', 'true'));
    $(`#${result.errors[0]}`).focus(); return;
  }
  if (!form.querySelector('#booking-kvkk input')?.reportValidity()) return;
  refreshReview(); $('#review-status').textContent = ''; show(review);
});
document.querySelectorAll('[data-close]').forEach(button => button.addEventListener('click', () => hide(document.getElementById(button.dataset.close))));
for (const dialog of [review, voiceDialog]) dialog.addEventListener('click', event => { if (event.target !== dialog) return; const bounds = dialog.getBoundingClientRect(); if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) hide(dialog); });
$('#gmail-link').addEventListener('click', () => { $('#review-status').textContent = text('openedDraft'); });
$('#copy-message').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(currentMessage); $('#review-status').textContent = text('copied'); }
  catch { $('#review-status').textContent = text('copyFailed'); }
});
function prepareVoice(mode) { consentMode = mode; $('#adult-check').checked = false; $('#voice-check').checked = false; updateConsent(); show(voiceDialog); }
$('#open-voice').addEventListener('click', () => prepareVoice('microphone'));
$('#open-voice-test').addEventListener('click', () => prepareVoice('playback'));
// Consent selections only enable the confirmation button; they must not start a second voice session.
const consentChanged = () => { updateConsent(); };
$('#adult-check').addEventListener('change', consentChanged); $('#voice-check').addEventListener('change', consentChanged);
// The floating Nur iframe occupies most of the phone viewport. Taps on its
// transparent area cannot reach the host dialog's backdrop, so explicitly
// forward a close request to the verified parent without showing extra buttons.
let floatingNurClosing = false;
function dismissFloatingNur() {
  if (!consultation || floatingNurClosing) return;
  floatingNurClosing = true;
  if (voice.active) voice.stop(false);
  window.parent.postMessage({ type:'hamdi-ai:close-assistant' }, embeddedParent);
}
$('#orb-scene').addEventListener('click', () => {
  if (!consultation) return;
  if (voice.active) dismissFloatingNur();
  else void automaticVoice.request();
});
$('#orb-scene').addEventListener('keydown', event => {
  if (!consultation || !['Enter', ' '].includes(event.key)) return;
  event.preventDefault();
  if (voice.active) dismissFloatingNur();
  else void automaticVoice.request();
});
// A single tap outside the visible orb exits the assistant on mobile.
// Never intercept taps inside consent dialogs or other interactive controls.
if (consultation) {
  const closeOnEmptyArea = event => {
    if (document.querySelector('dialog[open]')) return;
    if (event.target.closest('#orb-scene, a, button, input, select, textarea, [role="button"]')) return;
    dismissFloatingNur();
  };
  // iOS/Android can skip synthetic click events on non-interactive elements.
  // Recognize a real, stationary finger tap as well as normal mouse clicks.
  let touchStart = null;
  document.addEventListener('pointerdown', event => {
    if (event.pointerType === 'touch') touchStart = { id:event.pointerId, x:event.clientX, y:event.clientY };
  }, { passive:true });
  document.addEventListener('pointerup', event => {
    if (event.pointerType !== 'touch' || !touchStart || event.pointerId !== touchStart.id) return;
    const dx = event.clientX - touchStart.x;
    const dy = event.clientY - touchStart.y;
    touchStart = null;
    if (dx * dx + dy * dy <= 324) closeOnEmptyArea(event);
  }, { passive:true });
  document.addEventListener('pointercancel', () => { touchStart = null; }, { passive:true });
  document.addEventListener('click', closeOnEmptyArea);
}
$('#confirm-voice').addEventListener('click', async () => {
  if (!configured || !$('#adult-check').checked || !$('#voice-check').checked) return;
  if (consultation && consentMode === 'microphone') {
    // Persist consent and start exactly once from this explicit user action.
    await automaticVoice.accept(true, true);
  } else {
    hide(voiceDialog);
    await voice.start(language, { microphone: consentMode === 'microphone' });
  }
});
$('#skip-to-form').addEventListener('click', () => { hide(voiceDialog); openBooking(); });
$('#withdraw-voice').addEventListener('click', () => {
  automaticVoice.revoke();
  voice.stop('voiceWithdrawn');
  $('#adult-check').checked = $('#voice-check').checked = false;
  updateConsent();
  (consultation ? $('#orb-scene') : $('#open-voice')).focus();
});
$('#mute-voice').addEventListener('click', () => voice.mute()); $('#end-voice').addEventListener('click', () => voice.stop());
voiceDialog.addEventListener('close', () => {
  if (consultation && !voice.active && !lastVoiceState) setVoiceState('ready');
});
window.addEventListener('pagehide', () => { pageClosing = true; voice.stop(false); });
// Mobile Safari may restore this iframe from the back-forward cache. Without
// resetting pageClosing the voice orb can no longer start after returning.
window.addEventListener('pageshow', event => {
  pageClosing = false;
  if (event.persisted && consultation) setVoiceState('');
});
document.addEventListener('visibilitychange', () => { if (document.hidden && voice.active) voice.stop(); });
// Keep a booking field reachable when the phone keyboard changes the iframe height.
if (inlineBooking) {
  let focusFrame;
  const keepFieldVisible = () => {
    const field = document.activeElement;
    if (!field?.matches('input:not([type="checkbox"]),select,textarea')) return;
    cancelAnimationFrame(focusFrame);
    focusFrame = requestAnimationFrame(() => {
      if (document.activeElement !== field) return;
      const viewport = window.visualViewport;
      const top = viewport?.offsetTop || 0;
      const bottom = top + (viewport?.height || window.innerHeight);
      const rect = field.getBoundingClientRect();
      if (rect.top < top + 8 || rect.bottom > bottom - 12) {
        field.scrollIntoView({block:'nearest',inline:'nearest',behavior:'auto'});
      }
    });
  };
  document.addEventListener('focusin', keepFieldVisible);
  window.addEventListener('resize', keepFieldVisible);
  window.visualViewport?.addEventListener('resize', keepFieldVisible);
  window.addEventListener('pagehide', () => cancelAnimationFrame(focusFrame));
}
setLanguage(pageOptions.get('lang') === 'tr' ? 'tr' : 'ar');
if (consultation) window.parent.postMessage({ type:'hamdi-ai:assistant-ready' }, embeddedParent);
if (language === 'tr' && !inlineBooking && !consultation) mountTurkishDateTime($('#date'), $('#time'));
if (!inlineBooking && !staticDelivery && (location.protocol === 'http:' || location.protocol === 'https:')) {
  fetch('/api/status', { signal: AbortSignal.timeout(5000) }).then(response => response.ok ? response.json() : null).then(status => {
    configured = status?.configured === true; setVoiceState(''); updateConsent();
    if (automaticConversation) void automaticVoice.request();
  }).catch(() => { configured = false; setVoiceState(''); updateConsent(); });
}
