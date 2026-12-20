// delivery-kernels 纯函数核单测: node tests/delivery-kernels.test.mjs
import { chunkManifest, createLoadState, loadStep, failureLadder,
  ROOM_ALPHABET, genRoomCode, roomCodeValid, normalizeRoomCode,
  stateToQuery, queryToState, quantizeReplay, dequantizeReplay, interpReplay,
  replayHash, fallbackChain, pickFallback, validateFactTable, loadStageCopy
} from '../adapters/threejs/detail/delivery-kernels.js';
let pass=0,fail=0;
const ok=(n,c)=>{c?pass++:(fail++,console.log('FAIL',n));};
const near=(a,b,e=1e-9)=>Math.abs(a-b)<e;
const throws=f=>{let t=false;try{f();}catch{t=true;}return t;};
// 本地确定性 rng(mulberry32 公共算法)
function mulberry32(a){ return function(){ a|=0; a=(a+0x6D2B79F5)|0;
  let t=Math.imul(a^(a>>>15),1|a); t=(t+Math.imul(t^(t>>>7),61|t))^t;
  return ((t^(t>>>14))>>>0)/4294967296; }; }

// ---- 分块清单:块数与末块大小 ----
const m1=chunkManifest(10,4);
ok('manifest count+last size', m1.count===3&&JSON.stringify(m1.sizes)==='[4,4,2]'&&m1.expanded===10);
const m2=chunkManifest(8,4);
ok('manifest exact multiple sums', m2.count===2&&m2.sizes[1]===4&&m2.sizes.reduce((a,b)=>a+b,0)===8);
ok('manifest default 1MiB', chunkManifest(1024*1024+1).count===2);
ok('manifest guard', throws(()=>chunkManifest(0,4))&&throws(()=>chunkManifest(10,0)));

// ---- 状态机:全流程/坏 digest/错段忽略/failed 终态 ----
let s=createLoadState();
s=loadStep(s,{type:'probe',ok:true});
s=loadStep(s,{type:'progress',bytes:1000,total:2000});
s=loadStep(s,{type:'chunk',bytes:1000});
s=loadStep(s,{type:'digest',ok:true});
ok('loadStep digest enters verify (not start)', s.stage==='verify'&&s.digestOk===true);
s=loadStep(s,{type:'verify'});
ok('loadStep full flow', s.stage==='start'&&s.bytes===2000&&s.total===2000);
const badV=loadStep(loadStep(createLoadState(),{type:'probe',ok:true}),{type:'digest',ok:false});
const bad=loadStep(badV,{type:'verify'});
ok('loadStep bad digest -> verify -> failed(verify)',
  badV.stage==='verify'&&bad.stage==='failed'&&bad.failed.stage==='verify'&&bad.failed.cause==='digest');
// 回归:下载未完成 digest 不许启动,failed download/incomplete
{
  let inc=loadStep(createLoadState(),{type:'probe',ok:true});
  inc=loadStep(inc,{type:'progress',bytes:10,total:2000});
  inc=loadStep(inc,{type:'digest',ok:true});
  ok('loadStep digest before complete -> failed incomplete',
    inc.stage==='failed'&&inc.failed.stage==='download'&&inc.failed.cause==='incomplete');
  // verify 段再来 digest 也可评估(兼容只发 digest 事件的壳)
  let dv=loadStep(createLoadState(),{type:'probe',ok:true});
  dv=loadStep(dv,{type:'digest',ok:true});
  ok('loadStep digest in verify evaluates', loadStep(dv,{type:'digest',ok:true}).stage==='start');
}
const pf=loadStep(createLoadState(),{type:'probe',ok:false,missing:'webgl2'});
ok('loadStep probe fail', pf.stage==='failed'&&pf.failed.stage==='probe'&&pf.failed.cause==='webgl2');
const de=loadStep(loadStep(createLoadState(),{type:'probe',ok:true}),{type:'error',cause:'network'});
ok('loadStep download error', de.stage==='failed'&&de.failed.stage==='download'&&de.failed.cause==='network');
ok('loadStep wrong-stage ignored + failed terminal',
  loadStep(createLoadState(),{type:'digest',ok:true}).stage==='probe'
  &&loadStep({stage:'failed',failed:{stage:'probe',cause:'x'},bytes:0,total:0},{type:'probe',ok:true}).stage==='failed');
// 事件合批等价(一次喂入 vs 逐个喂入,终态一致)
const events=[{type:'probe',ok:true},{type:'chunk',bytes:10},{type:'chunk',bytes:20},{type:'digest',ok:true},{type:'verify'}];
let seq=createLoadState();
for(const e of events)seq=loadStep(seq,e);
const batch=events.reduce(loadStep,createLoadState());
ok('loadStep batch==sequential', JSON.stringify(seq)===JSON.stringify(batch)&&batch.bytes===30);

// ---- 失败阶梯:每个已知 (stage,cause) 都有下一步动作 ----
const pairs=[['probe','webgl2'],['probe','webgpu'],['probe','secure-context'],['probe','threads'],
  ['download','network'],['download','incomplete'],['verify','digest'],['start','context-lost'],['start','timeout']];
let ladderOk=true;
for(const p of pairs){ const r=failureLadder(p[0],p[1]);
  if(!r.key||typeof r.nextAction!=='string'||!r.nextAction.length||typeof r.retryable!=='boolean')ladderOk=false; }
ok('failureLadder known pairs actionable', ladderOk);
const unk=failureLadder('verify','meteor');
ok('failureLadder unknown generic', unk.key==='failUnknown'&&unk.retryable===true&&!!unk.nextAction);
ok('failureLadder digest shape', failureLadder('verify','digest').retryable===true
  &&failureLadder('probe','webgl2').retryable===false);

// ---- 房间码:字符集/确定性/长度/校验/归一化 ----
ok('alphabet unambiguous', ROOM_ALPHABET.length===32&&!['0','O','1','I'].some(c=>ROOM_ALPHABET.includes(c)));
ok('room code deterministic', genRoomCode(mulberry32(7),4)===genRoomCode(mulberry32(7),4));
const code=genRoomCode(mulberry32(7),4);
ok('room code length+charset', code.length===4&&[...code].every(c=>ROOM_ALPHABET.includes(c)));
ok('room code len variants', genRoomCode(mulberry32(3),6).length===6&&genRoomCode(mulberry32(3)).length===4);
ok('roomCodeValid', roomCodeValid(code)&&roomCodeValid('ABCD')&&!roomCodeValid('AB0D')
  &&!roomCodeValid('ab')&&!roomCodeValid(42));
ok('normalizeRoomCode strips+upper', normalizeRoomCode(' ab-cd ')==='ABCD'&&normalizeRoomCode('ab-01xz')==='AB01XZ'
  &&normalizeRoomCode(42)===''&&!roomCodeValid(normalizeRoomCode('ab-01xz')));
ok('genRoomCode guards', throws(()=>genRoomCode('x',4))&&throws(()=>genRoomCode(mulberry32(1),0)));
// 回归:rng 越界输出钳制,不拼 'undefined';非有限抛错
ok('genRoomCode rng out-of-range clamped',
  genRoomCode(()=>-0.1,4)==='AAAA'&&genRoomCode(()=>1,4)==='9999'
  &&roomCodeValid(genRoomCode(()=>-5,6))&&throws(()=>genRoomCode(()=>NaN,4)));

// ---- URL=世界状态:往返/缺省/垃圾回退 ----
const st={cam:[1.234567,-2.5,300.75],yaw:1.5708,pitch:-.3,era:12,mode:'photo mode',sun:.123456};
const back=queryToState(stateToQuery(st));
ok('state round trip 1e-4', near(back.cam[0],st.cam[0],1e-4)&&near(back.cam[1],st.cam[1],1e-4)
  &&near(back.cam[2],st.cam[2],1e-4)&&near(back.yaw,st.yaw,1e-4)&&near(back.pitch,st.pitch,1e-4)
  &&near(back.era,st.era,1e-4)&&near(back.sun,st.sun,1e-4)&&back.mode===st.mode);
const def=queryToState('');
ok('query defaults', JSON.stringify(def.cam)==='[0,0,10]'&&def.yaw===0&&def.pitch===0&&def.era===0
  &&def.mode==='fly'&&def.sun===.5);
const defRT=queryToState(stateToQuery({}));
ok('stateToQuery defaults round trip', JSON.stringify(defRT.cam)==='[0,0,10]'&&defRT.mode==='fly'&&defRT.sun===.5);
const junk=queryToState('?cam=nan,,&sun=abc&mode=');
ok('query garbage falls back', JSON.stringify(junk.cam)==='[0,0,10]'&&junk.sun===.5&&junk.mode==='fly');
// 未知字段透传保留往返(值回字符串);对象/null 不透传
{
  const rt=queryToState(stateToQuery({yaw:1,seed:42,tag:'hi there',flag:true,skip:{a:1},none:null}));
  ok('state unknown fields passthrough', rt.yaw===1&&rt.seed==='42'&&rt.tag==='hi there'
    &&rt.flag==='true'&&!('skip' in rt)&&!('none' in rt));
}

// ---- 回放流:量化误差/插值/哈希 ----
const scale={d:25,x:120,angle:1024};
const samples=[{d:0,x:.3,angle:.01},{d:1.1,x:-.8,angle:1.57},{d:2.4,x:.15,angle:-3.1}];
const q=quantizeReplay(samples,scale);
ok('replay shape', q.n===3&&q.ints.length===9&&q.ints instanceof Int32Array);
const dec=dequantizeReplay(q.ints,q.n,scale);
let qErr=0;
for(let i=0;i<q.n;i++)for(const k of ['d','x','angle'])
  qErr=Math.max(qErr,Math.abs(dec[i][k]-samples[i][k]));
ok('replay quant err <= 1/(2*scale)', qErr<=1/(2*Math.min(scale.d,scale.x,scale.angle))+1e-12);
let exact=true;
for(const sp of samples){ const p=interpReplay(samples,sp.d);
  if(!near(p.x,sp.x,1e-12)||!near(p.angle,sp.angle,1e-12)||!near(p.d,sp.d,1e-12))exact=false; }
ok('interp exact at samples', exact);
const mid=interpReplay(samples,.55);
ok('interp midpoint linear', near(mid.x,(.3-.8)/2,1e-9)&&near(mid.d,.55));
ok('interp clamps ends', interpReplay(samples,-5).d===0&&near(interpReplay(samples,99).x,.15));
ok('interp guard', throws(()=>interpReplay([],0))&&throws(()=>dequantizeReplay(new Int32Array(2),2,100)));
ok('replayHash empty = offset basis', replayHash(new Int32Array(0))==='811c9dc5');
const h1=replayHash(q.ints),ints2=q.ints.slice();
ints2[4]=ints2[4]+7;
ok('replayHash deterministic + sensitive', h1===replayHash(q.ints)&&h1!==replayHash(ints2)
  &&/^[0-9a-f]{8}$/.test(h1));
ok('replay scale variants', (()=>{ const a=quantizeReplay([{d:1.4,x:.2,angle:.6}],100);
  const b=dequantizeReplay(a.ints,1,100);
  return Math.abs(b[0].d-1.4)<=.005&&Math.abs(b[0].angle-.6)<=.005; })());

// ---- 降级链 ----
const all=fallbackChain({webgpu:true,webgl2:true,webgl1:true,software:true,video:true,stills:true});
ok('chain full order', JSON.stringify(all)==='["webgpu","webgl2","webgl1","software","video","stills"]');
ok('chain webgl2+stills', JSON.stringify(fallbackChain({webgl2:true,stills:true}))==='["webgl2","stills"]');
ok('chain video-first when no GL', JSON.stringify(fallbackChain({video:true,stills:true}))==='["video","stills"]');
ok('chain empty + pick null', fallbackChain({}).length===0&&pickFallback([],0)===null);
ok('pickFallback clamp', pickFallback(['webgl2','stills'],0)==='webgl2'
  &&pickFallback(['webgl2','stills'],9)==='stills'&&pickFallback(['webgl2','stills'],-3)==='webgl2');

// ---- 事实表/加载文案 ----
const fact={perspective:'3D First Person',visualStyle:'Realistic',gameFeel:'Tense',players:'1',input:'WASD + mouse'};
ok('factTable ok', validateFactTable(fact).ok===true&&validateFactTable(fact).missing.length===0);
const miss=validateFactTable({perspective:'x',visualStyle:'y'});
ok('factTable missing reported', !miss.ok&&JSON.stringify(miss.missing)==='["gameFeel","players","input"]');
ok('factTable null -> all missing', validateFactTable(null).missing.length===5);
ok('stage copy covers stages', ['probe','boot','download','verify','compile','start','ready']
  .every(k=>loadStageCopy(k)&&loadStageCopy(k)!=='copyLoading'));
ok('stage copy fallback key', loadStageCopy('whatever')==='copyLoading');


// ---- 第1轮B组回归 ----
ok('manifest integer bytes guard',throws(()=>chunkManifest(10,Infinity))
  &&throws(()=>chunkManifest(1.5,1))&&throws(()=>chunkManifest(Infinity,1)));
{let s=createLoadState();s=loadStep(s,{type:'probe',ok:true});
 s=loadStep(s,{type:'progress',bytes:100,total:100});
 s=loadStep(s,{type:'chunk',bytes:-200}); // 负 chunk 忽略,不得打负 bytes
 ok('loadStep negative chunk ignored',s.bytes===100&&s.stage==='download');
 let s2=loadStep({stage:'download',bytes:0,total:100},{type:'progress',bytes:-5,total:-1});
 s2=loadStep(s2,{type:'digest',ok:true});
 ok('loadStep negative progress cannot bypass incomplete',
   s2.stage==='failed'&&s2.failed.cause==='incomplete');
 ok('loadStep chunk Inf ignored',
   loadStep({stage:'download',bytes:0,total:100},{type:'chunk',bytes:Infinity}).bytes===0);
 ok('loadStep bad state throws',throws(()=>loadStep(null,{type:'probe',ok:true})));}
ok('stage copy prototype key',loadStageCopy('constructor')==='copyLoading'
  &&loadStageCopy('toString')==='copyLoading');
ok('query malformed % no throw',queryToState('mode=%E0%A4%A').mode==='%E0%A4%A');
ok('stateToQuery non-finite defaults',stateToQuery({cam:[NaN,0,1],yaw:Infinity})
  ===stateToQuery({})&&stateToQuery(null)===stateToQuery({}));
ok('replay scale/sample guards',throws(()=>quantizeReplay([{d:1,x:1,angle:1}],0))
  &&throws(()=>quantizeReplay([{d:NaN,x:0,angle:0}]))
  &&throws(()=>quantizeReplay([{d:1e9,x:0,angle:0}]))
  &&throws(()=>dequantizeReplay(new Int32Array([1,2,3]),1,0))
  &&throws(()=>interpReplay([{d:0,x:0,angle:0}],NaN))
  &&throws(()=>interpReplay([{d:1,x:0,angle:0},{d:0,x:0,angle:0}],.5))
  &&throws(()=>replayHash([NaN])));
ok('pickFallback NaN first + chain null',pickFallback(['a','b'],NaN)==='a'
  &&fallbackChain(null).length===0);

// ---- 第6轮M组:极端量级(chunk 累加溢出 / stateToQuery 大数) ----
// bytes=1e308+chunk 1e308 旧版变 Inf,digest bytes<total 恒假未下完放行;
// yaw=1e303 旧版 query 写字面 Infinity 读回落默认。
{let s=loadStep({stage:'download',bytes:1e308,total:1.5e308},
   {type:'chunk',bytes:1e308});
 const s2=loadStep(s,{type:'digest',ok:true});
 const s3=loadStep({stage:'download',bytes:Infinity,total:Infinity},
   {type:'digest',ok:true});
 const s4=loadStep({stage:'download',bytes:NaN,total:100},
   {type:'digest',ok:true});
 ok('M loadStep chunk accumulation overflow cannot bypass digest',
   s.bytes===1e308&&s2.stage==='failed'&&s2.failed.cause==='incomplete'
   &&s3.stage==='failed'&&s4.stage==='failed');}
{const q=stateToQuery({yaw:1e303,cam:[1e303,0,10]});
 ok('M stateToQuery huge values roundtrip, no literal Infinity',
   !q.includes('Infinity')&&queryToState(q).yaw===1e303
   &&queryToState(q).cam[0]===1e303);}


// ---- A线(2026-12-19)故障注入全路径 + 状态机 fuzz 不变量 ----
{
  const runEvs=evs=>evs.reduce((s,e)=>loadStep(s,e),createLoadState());
  const P={type:'probe',ok:true};
  const full={type:'progress',bytes:1000,total:1000};
  ok('A 故障:断网终态冻结,后续事件不复活',
    runEvs([P,{type:'error',cause:'network'},full,{type:'digest',ok:true},{type:'verify'}]).stage==='failed');
  ok('A 故障:校验不符/复核翻案均 failed{verify,digest}',
    runEvs([P,full,{type:'digest',ok:false},{type:'verify'}]).failed.cause==='digest'
    &&runEvs([P,full,{type:'digest',ok:true},{type:'verify',ok:false}]).failed.stage==='verify');
  ok('A 故障:启动超时/context-lost 阶梯可重试',
    failureLadder('start','timeout').retryable===true
    &&runEvs([P,full,{type:'digest',ok:true},{type:'verify'},
      {type:'error',cause:'context-lost'}]).failed.cause==='context-lost');
  ok('A 故障:错段乱序事件忽略后仍可正常启动',
    runEvs([{type:'verify',ok:true},{type:'digest',ok:true},P,{type:'verify'},
      {type:'progress',bytes:10,total:10},{type:'digest',ok:true},{type:'verify'}]).stage==='start');
  // fuzz:随机事件序列不变量(终态冻结/不回退/不跳段/start 必经 verify/bytes 有限非负)
  const mulberry32=seed=>()=>{seed|=0;seed=seed+0x6D2B79F5|0;
    let t=Math.imul(seed^seed>>>15,1|seed);
    t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};
  const rng=mulberry32(42);
  const pool=[()=>({type:'probe',ok:rng()<.8,missing:'webgl2'}),
    ()=>({type:'progress',bytes:Math.floor(rng()*1200),total:1000}),
    ()=>({type:'chunk',bytes:Math.floor(rng()*400)}),
    ()=>({type:'digest',ok:rng()<.7}),()=>({type:'verify',ok:rng()<.8}),
    ()=>({type:'verify'}),()=>({type:'error',cause:'network'}),
    ()=>({type:'bogus'}),()=>({}),()=>null,
    ()=>({type:'progress',bytes:NaN,total:-5}),()=>({type:'chunk',bytes:-100})];
  const ORDER={probe:0,download:1,verify:2,start:3};
  let violations=0;
  for(let q=0;q<3000;q++){
    let s=createLoadState(),prev=0,wasFailed=false,viaVerify=false;
    const nEv=1+Math.floor(rng()*14);
    for(let i=0;i<nEv;i++){const before=s;
      s=loadStep(s,pool[Math.floor(rng()*pool.length)]());
      if(wasFailed&&s.stage!=='failed')violations++;
      if(s.stage==='failed'&&!(s.failed&&s.failed.stage&&s.failed.cause))violations++;
      if(s.stage!=='failed'){if(ORDER[s.stage]<prev||ORDER[s.stage]>prev+1)violations++;
        prev=ORDER[s.stage];}
      if(before.stage==='verify'&&s.stage==='start')viaVerify=true;
      if(s.stage==='start'&&before.stage!=='start'&&!viaVerify)violations++;
      if(!Number.isFinite(s.bytes)||s.bytes<0)violations++;
      wasFailed=s.stage==='failed';}}
  ok('A 状态机 fuzz 3000 序列零违规',violations===0);
  // 降级链 2^6 全组合:序保持/pick 恒在链内/空链 null
  const keys=['webgpu','webgl2','webgl1','software','video','stills'];
  let chainBad=0;
  for(let mask=0;mask<64;mask++){const caps={};
    keys.forEach((k,i)=>caps[k]=!!(mask&(1<<i)));
    const chain=fallbackChain(caps);
    if(JSON.stringify(chain)!==JSON.stringify(keys.filter(k=>caps[k])))chainBad++;
    if(!chain.length&&pickFallback(chain)!==null)chainBad++;
    for(const idx of[-5,0,1,5,99,NaN,Infinity])
      if(chain.length&&!chain.includes(pickFallback(chain,idx)))chainBad++;}
  ok('A 降级链 64 组合全对',chainBad===0);
}

console.log(`delivery-kernels: ${pass} passed, ${fail} failed`);
process.exit(fail?1:0);
