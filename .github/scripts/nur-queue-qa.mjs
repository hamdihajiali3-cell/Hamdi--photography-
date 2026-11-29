import assert from 'node:assert/strict';
import {test} from 'node:test';
import {VoiceSessionGuard} from '../../cloudflare-worker/hamdi-voice.mjs';
const base='https://hamdiphoto.com.tr';
const env={LIVE_ENABLED:'true',GEMINI_FREE_TIER_CONFIRMED:'true',GEMINI_API_KEY:'test-only',GEMINI_MODEL:'gemini-test',GEMINI_API_VERSION:'v1alpha',VOICE_SESSIONS_PER_DAY:'10000',VOICE_CONCURRENT:'5'};
const payload={adult:true,consent:true,language:'ar'};
function fixture(overrides={}){
 let now=1700000000000, state, chain=Promise.resolve(), calls=0, next=0, providerStatus=200;
 const storage={async transaction(fn){const p=chain.then(()=>fn({get:async()=>structuredClone(state),put:async(k,v)=>{state=structuredClone(v);}}));chain=p.catch(()=>{});return p;}};
 const guard=new VoiceSessionGuard({storage},{...env,...overrides},{now:()=>now,uuid:()=>('00000000-0000-4000-8000-'+String(++next).padStart(12,'0')),fetch:async(url,opts)=>{calls++;assert(!JSON.stringify(JSON.parse(opts.body)).includes('ticket'));return Response.json(providerStatus===200?{name:'auth_tokens/test-'+calls}:{error:'quota'},{status:providerStatus});}});
 async function req(body=payload,path='/api/live-token',ip='203.0.113.1'){const r=await guard.fetch(new Request(base+path,{method:'POST',headers:{origin:base,'content-type':'application/json','cf-connecting-ip':ip},body:JSON.stringify(body)}));return {status:r.status,...await r.json()};}
 return {req,advance:ms=>now+=ms,provider:code=>providerStatus=code,calls:()=>calls};
}
test('five reservations, FIFO wait, release and second batch',async()=>{
 const f=fixture();const a=await Promise.all(Array.from({length:10},()=>f.req()));const active=a.filter(x=>x.status===200),waiting=a.filter(x=>x.status===202).sort((a,b)=>a.position-b.position);assert.equal(active.length,5);assert.equal(waiting.length,5);assert.equal(f.calls(),5);
 assert.deepEqual(waiting.map(x=>x.position),[1,2,3,4,5]);
 await f.req({ticket:active[0].ticket},'/api/live-release');
 assert.equal((await f.req({...payload,ticket:waiting[1].ticket})).status,202);
 assert.equal((await f.req({...payload,ticket:waiting[0].ticket})).status,200);
 assert.equal((await f.req({...payload,ticket:waiting[0].ticket})).status,409);
});
test('expired and cancelled reservations free capacity',async()=>{
 const f=fixture({VOICE_CONCURRENT:'1'});const a=await f.req();const w=await f.req();assert.equal(w.status,202);await f.req({ticket:w.ticket},'/api/live-release');assert.equal((await f.req({...payload,ticket:w.ticket})).status,410);f.advance(186000);assert.equal((await f.req()).status,200);
});
test('provider quota applies bounded pause without issuing more tokens',async()=>{
 const f=fixture();f.provider(429);assert.equal((await f.req()).error,'provider-quota');const w=await f.req();assert.equal(w.status,202);assert.equal(f.calls(),1);f.advance(31000);f.provider(200);assert.equal((await f.req({...payload,ticket:w.ticket})).status,200);
});
test('daily limit, cross-IP ticket protection and per-IP pending cap',async()=>{
 const f=fixture({VOICE_SESSIONS_PER_DAY:'1'});const a=await f.req();assert.equal(a.status,200);assert.equal((await f.req()).status,429);
 const g=fixture({VOICE_CONCURRENT:'1'});await g.req();const w=await g.req();assert.equal((await g.req({...payload,ticket:w.ticket},'/api/live-token','203.0.113.2')).status,410);
 for(let i=0;i<8;i++)assert.equal((await g.req()).status,202);assert.equal((await g.req()).status,429);
});
