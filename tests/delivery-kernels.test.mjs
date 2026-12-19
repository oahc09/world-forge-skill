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
s=loadStep(s,{type:'chunk',bytes:500});
s=loadStep(s,{type:'digest',ok:true});
ok('loadStep full flow', s.stage==='start'&&s.bytes===1500&&s.total===2000);
const bad=loadStep(loadStep(createLoadState(),{type:'probe',ok:true}),{type:'digest',ok:false});
ok('loadStep bad digest -> failed(verify)', bad.stage==='failed'&&bad.failed.stage==='verify'&&bad.failed.cause==='digest');
const pf=loadStep(createLoadState(),{type:'probe',ok:false,missing:'webgl2'});
ok('loadStep probe fail', pf.stage==='failed'&&pf.failed.stage==='probe'&&pf.failed.cause==='webgl2');
const de=loadStep(loadStep(createLoadState(),{type:'probe',ok:true}),{type:'error',cause:'network'});
ok('loadStep download error', de.stage==='failed'&&de.failed.stage==='download'&&de.failed.cause==='network');
ok('loadStep wrong-stage ignored + failed terminal',
  loadStep(createLoadState(),{type:'digest',ok:true}).stage==='probe'
  &&loadStep({stage:'failed',failed:{stage:'probe',cause:'x'},bytes:0,total:0},{type:'probe',ok:true}).stage==='failed');
// 事件合批等价(一次喂入 vs 逐个喂入,终态一致)
const events=[{type:'probe',ok:true},{type:'chunk',bytes:10},{type:'chunk',bytes:20},{type:'digest',ok:true}];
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

console.log(`delivery-kernels: ${pass} passed, ${fail} failed`);
process.exit(fail?1:0);
