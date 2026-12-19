// detail/delivery-kernels @approx 世界包交付核:分块清单/加载状态机/失败阶梯/房间码/URL状态/整数量化回放/降级链/事实表校验/加载阶段文案键
// 规格 spec/astra-gallery-mechanisms.md §8;纯函数无 IO:fetch/DecompressionStream/Response 由宿主壳实现,这里只定契约与判据。
// 纪律:字节数与哈希是进度契约不是装饰;每条失败必须给「下一步动作」;文案只出键,句子在壳的 i18n 表里;全部确定性可 node 单测。

// ---------- 分块哈希清单(§8):默认 1MiB/块为本包起始带,按 CDN 与内存实测调整 ----------
// {count,sizes,expanded}:sizes=线上各块字节(末块可短),expanded=解压后总字节;
// 逐块哈希/断点续传/压缩由壳执行,这里只定尺寸契约。
export function chunkManifest(totalBytes,chunkSize=1024*1024){
  if(!(totalBytes>0)||!(chunkSize>0))throw new Error('chunkManifest needs positive bytes');
  const count=Math.ceil(totalBytes/chunkSize);
  const sizes=Array.from({length:count},(_,i)=>Math.min(chunkSize,totalBytes-i*chunkSize));
  return{count,sizes,expanded:totalBytes}; }

// ---------- 加载状态机(§8):probe→download→verify→start;失败=failed{stage,cause} ----------
export function createLoadState(){ return{stage:'probe',bytes:0,total:0}; }
// 事件:{type:'probe',ok,missing}|{type:'progress',bytes,total?}|{type:'chunk',bytes}
//     |{type:'digest',ok}|{type:'error',cause}。错段事件忽略;failed 是终态;
// digest 先进入 verify 评估:ok→start(引擎启动),!ok→failed{stage:'verify',cause:'digest'}。
export function loadStep(state,event){
  const s={...state};
  if(s.stage==='failed')return s;
  const t=event&&event.type;
  if(t==='error'){ const from=s.stage; s.stage='failed';
    s.failed={stage:from,cause:event.cause||'unknown'}; return s; }
  if(s.stage==='probe'){
    if(t!=='probe')return s;
    if(event.ok)s.stage='download';
    else{ s.stage='failed'; s.failed={stage:'probe',cause:event.missing||'unsupported'}; }
    return s; }
  if(s.stage==='download'){
    if(t==='progress'){ if(Number.isFinite(event.bytes))s.bytes=event.bytes;
      if(Number.isFinite(event.total))s.total=event.total; }
    else if(t==='chunk'){ s.bytes+=event.bytes||0; }
    else if(t==='digest'){
      if(event.ok)s.stage='start';
      else{ s.stage='failed'; s.failed={stage:'verify',cause:'digest'}; } }
    return s; }
  return s; }

// ---------- 失败文案阶梯(§8):每条失败给「下一步动作」;key 供壳映射 i18n ----------
const LADDER={
  'probe|webgl2':{key:'failWebgl2',retryable:false,nextAction:'open in a WebGL2 browser with hardware acceleration on'},
  'probe|webgpu':{key:'failWebgpu',retryable:true,nextAction:'reload; the world falls back to its WebGL2 path'},
  'probe|secure-context':{key:'failSecureContext',retryable:false,nextAction:'reopen the world over https'},
  'probe|threads':{key:'failThreads',retryable:true,nextAction:'reload; the world runs single-threaded'},
  'download|network':{key:'failNetwork',retryable:true,nextAction:'check the connection and retry the download'},
  'download|incomplete':{key:'failIncomplete',retryable:true,nextAction:'reload to resume the download where it stopped'},
  'verify|digest':{key:'failDigest',retryable:true,nextAction:'reload; the files did not match this version'},
  'start|context-lost':{key:'failContextLost',retryable:true,nextAction:'reload; close other GPU-heavy tabs first'},
  'start|timeout':{key:'failBootTimeout',retryable:true,nextAction:'close other tabs and reload; try a smaller window'}};
export function failureLadder(stage,cause){
  return LADDER[stage+'|'+cause]
    ||{key:'failUnknown',retryable:true,nextAction:'reload the page; if it repeats, note the stage "'+stage+'"'}; }

// ---------- 房间码(§8):无歧义字符集(去 0/O/1/I),4 字母短码+链接分享 ----------
export const ROOM_ALPHABET='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function genRoomCode(rng,len=4){
  if(typeof rng!=='function')throw new Error('genRoomCode needs rng()');
  if(!(Number.isInteger(len)&&len>=1))throw new Error('genRoomCode len int >=1');
  let code='';
  for(let i=0;i<len;i++)
    code+=ROOM_ALPHABET[Math.floor(rng()*ROOM_ALPHABET.length)%ROOM_ALPHABET.length];
  return code; }
export function roomCodeValid(code){
  return typeof code==='string'&&code.length>=3&&[...code].every(c=>ROOM_ALPHABET.includes(c)); }
// 归一化:去空白/分隔符+大写;0/O/1/I 不做混淆映射(字符集里没有它们的替身),
// 留给 roomCodeValid 拒绝——负对照是契约的一部分。
export function normalizeRoomCode(str){
  if(typeof str!=='string')return '';
  return str.toUpperCase().replace(/[^A-Z0-9]/g,''); }

// ---------- URL=世界状态(§8):数值 1e-6 舍入,往返误差 ≤1e-4;缺字段给默认 ----------
const STATE_DEF={cam:[0,0,10],yaw:0,pitch:0,era:0,mode:'fly',sun:.5};
const f6=v=>String(Math.round((+v)*1e6)/1e6);
export function stateToQuery(st={}){
  const c=Array.isArray(st.cam)&&st.cam.length===3?st.cam:STATE_DEF.cam;
  return 'cam='+c.map(f6).join(',')
    +'&yaw='+f6(st.yaw??STATE_DEF.yaw)+'&pitch='+f6(st.pitch??STATE_DEF.pitch)
    +'&era='+f6(st.era??STATE_DEF.era)+'&mode='+encodeURIComponent(st.mode??STATE_DEF.mode)
    +'&sun='+f6(st.sun??STATE_DEF.sun); }
export function queryToState(str=''){
  const q={};
  for(const kv of String(str).replace(/^[?&]+/,'').split('&')){
    const i=kv.indexOf('=');
    if(i>0)q[kv.slice(0,i)]=kv.slice(i+1); }
  const nOr=(s,d)=>{const v=parseFloat(s);return Number.isFinite(v)?v:d;};
  const cam=(q.cam||'').split(',').map(parseFloat);
  return{ cam:cam.length===3&&cam.every(Number.isFinite)?cam:[...STATE_DEF.cam],
    yaw:nOr(q.yaw,STATE_DEF.yaw),pitch:nOr(q.pitch,STATE_DEF.pitch),
    era:nOr(q.era,STATE_DEF.era),mode:q.mode?decodeURIComponent(q.mode):STATE_DEF.mode,
    sun:nOr(q.sun,STATE_DEF.sun) }; }

// ---------- 回放流(§8):按路距记录 (d,x,angle) 量化成整数流,天然抗丢帧 ----------
const scalesOf=scale=>{ const s=typeof scale==='number'?{d:scale,x:scale,angle:scale}:(scale||{});
  return{d:s.d??100,x:s.x??100,angle:s.angle??256}; }; // 起始带:角分辨率 ≈0.0245rad≈1.4°
export function quantizeReplay(samples,scale){
  const k=scalesOf(scale),n=samples.length,ints=new Int32Array(n*3);
  for(let i=0;i<n;i++){
    ints[i*3]=Math.round(samples[i].d*k.d);
    ints[i*3+1]=Math.round(samples[i].x*k.x);
    ints[i*3+2]=Math.round(samples[i].angle*k.angle); }
  return{ints,n}; }
export function dequantizeReplay(ints,n,scale){
  const k=scalesOf(scale);
  if(!ints||ints.length<n*3)throw new Error('dequantizeReplay needs ints[3n]');
  const out=[];
  for(let i=0;i<n;i++)
    out.push({d:ints[i*3]/k.d,x:ints[i*3+1]/k.x,angle:ints[i*3+2]/k.angle});
  return out; }
export function interpReplay(samples,d){
  if(!Array.isArray(samples)||!samples.length)throw new Error('interpReplay needs samples');
  if(d<=samples[0].d)return{...samples[0]};
  const last=samples[samples.length-1];
  if(d>=last.d)return{...last};
  let i=0;
  while(i<samples.length-2&&samples[i+1].d<=d)i++;
  const a=samples[i],b=samples[i+1],t=(d-a.d)/Math.max(1e-12,b.d-a.d);
  return{d,x:a.x+(b.x-a.x)*t,angle:a.angle+(b.angle-a.angle)*t}; }

// FNV-1a 32bit,小端逐字节;空输入=偏移基 811c9dc5(公共算法定义)
export function replayHash(ints){
  let h=2166136261;
  for(let i=0;i<ints.length;i++){
    const v=ints[i]|0;
    for(let b=0;b<4;b++){
      h=(h^((v>>>(8*b))&255))>>>0;
      h=Math.imul(h,16777619)>>>0; } }
  return h.toString(16).padStart(8,'0'); }

// ---------- 降级链(§8):按能力给数组,第一项最优;video/stills 保「失败也是体验」 ----------
export function fallbackChain(caps={}){
  return ['webgpu','webgl2','webgl1','software','video','stills'].filter(k=>caps[k]); }
export function pickFallback(chain,index=0){
  if(!Array.isArray(chain)||!chain.length)return null;
  return chain[Math.max(0,Math.min(chain.length-1,Math.trunc(index)))]; }

// ---------- 事实表(§8;上架页元数据模板) ----------
const FACT_REQUIRED=['perspective','visualStyle','gameFeel','players','input'];
export function validateFactTable(fact){
  const missing=FACT_REQUIRED.filter(k=>!fact||fact[k]==null||fact[k]==='');
  return{ok:!missing.length,missing}; }

// ---------- 叙事化加载阶段文案键(§8):下载→校验→编译→首帧各给一个键,句子在壳里 ----------
const STAGE_COPY={probe:'copyCheckingMachine',boot:'copyWarmingUp',download:'copyFetchingWorld',
  verify:'copySealingCrates',compile:'copyBakingLight',start:'copyRaisingCurtain',ready:'copyReady'};
export function loadStageCopy(stage){ return STAGE_COPY[stage]||'copyLoading'; }
