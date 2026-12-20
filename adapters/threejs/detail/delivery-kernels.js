// detail/delivery-kernels @approx 世界包交付核:分块清单/加载状态机/失败阶梯/房间码/URL状态/整数量化回放/降级链/事实表校验/加载阶段文案键
// 规格 spec/astra-gallery-mechanisms.md §8;纯函数无 IO:fetch/DecompressionStream/Response 由宿主壳实现,这里只定契约与判据。
// 纪律:字节数与哈希是进度契约不是装饰;每条失败必须给「下一步动作」;文案只出键,句子在壳的 i18n 表里;全部确定性可 node 单测。
// A线故障注入(2026-12-19,探针 validation/upgrade-20261219/A/probe-delivery.mjs,回归入 tests):
// 18 剧本(断网/未下完校验/校验不符/复核翻案/启动超时/context-lost/错段乱序/终态冻结等)
// 终态与阶梯全对;状态机 fuzz 20000 随机事件序列不变量(终态冻结/不回退/不跳段/start 必经
// verify/bytes 有限非负)零违规;降级链 2^6 全组合序保持;分块清单 fuzz 2000 尺寸和恒等;
// URL 状态往返 5000 例最大误差 5e-7 且无原型污染;回放量化误差<=半步长、插值误差=理论界
// h²f''/8;房间码 32000 抽样 chi2=35.8(df31)。宿主壳真 fetch/解压仍未验。

// ---------- 分块哈希清单(§8):默认 1MiB/块为本包起始带,按 CDN 与内存实测调整 ----------
// {count,sizes,expanded}:sizes=线上各块字节(末块可短),expanded=解压后总字节;
// 逐块哈希/断点续传/压缩由壳执行,这里只定尺寸契约。
export function chunkManifest(totalBytes,chunkSize=1024*1024){
  // 字节须正整数:旧版 chunkSize=Infinity 时 count=ceil(total/Inf)=0、sizes=[] 静默丢全部字节
  if(!Number.isInteger(totalBytes)||!(totalBytes>0)
    ||!Number.isInteger(chunkSize)||!(chunkSize>0))
    throw new Error('chunkManifest needs positive integer bytes');
  const count=Math.ceil(totalBytes/chunkSize);
  const sizes=Array.from({length:count},(_,i)=>Math.min(chunkSize,totalBytes-i*chunkSize));
  return{count,sizes,expanded:totalBytes}; }

// ---------- 加载状态机(§8):probe→download→verify→start;失败=failed{stage,cause} ----------
export function createLoadState(){ return{stage:'probe',bytes:0,total:0}; }
// 事件:{type:'probe',ok,missing}|{type:'progress',bytes,total?}|{type:'chunk',bytes}
//     |{type:'digest',ok}|{type:'verify',ok?}|{type:'error',cause}。错段事件忽略;failed 是终态。
// 语义(2026-12-19 修正,旧版 digest 直跳 start,verify 段从不进入):
// digest 只把 download→verify 并记 digestOk,评估由后续事件完成——{type:'verify'}(ok 缺省用
// digestOk,给了则以它为准)或 verify 段再来一个 digest 事件:ok→start,!ok→failed{stage:'verify',cause:'digest'}。
// 宿主壳须在 digest 后补发 verify 事件(校验 UI/文案 copySealingCrates 就挂在这一段)。
// 下载未完成(total>0 且 bytes<total)收到 digest=failed{stage:'download',cause:'incomplete'}
// (失败阶梯已有此条),不许未下完就校验/启动;total 未知(=0)时不做此校验,兼容无 Content-Length 的源。
export function loadStep(state,event){
  if(!state||typeof state.stage!=='string')throw new Error('loadStep state.stage');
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
    // 负/非有限字节忽略(与错段事件同口径):旧版 chunk:-200 把 bytes 打负、total:-1 让
    // digest 的 incomplete 校验失效未下完就进 verify
    if(t==='progress'){ if(Number.isFinite(event.bytes)&&event.bytes>=0)s.bytes=event.bytes;
      if(Number.isFinite(event.total)&&event.total>=0)s.total=event.total; }
    // chunk 累加溢出忽略(第6轮M组,同非法事件口径):bytes=1e308 再加 1e308
    // 旧版变 Inf,digest 的 bytes<total 恒假未下完也放行。忽略后 bytes 保持
    // 有限,digest 按 incomplete 正常判(或 total 未知时按既有契约放行)。
    else if(t==='chunk'){ if(Number.isFinite(event.bytes)&&event.bytes>=0
      &&Number.isFinite(s.bytes+event.bytes))s.bytes+=event.bytes; }
    else if(t==='digest'){
      // 手搭 state 的 bytes/total 非有限/负同样不放行(NaN 比较恒假曾绕过)
      if(!Number.isFinite(s.bytes)||!Number.isFinite(s.total)||s.bytes<0||s.total<0
        ||(s.total>0&&s.bytes<s.total)){ s.stage='failed';
        s.failed={stage:'download',cause:'incomplete'}; }
      else{ s.stage='verify'; s.digestOk=!!event.ok; } }
    return s; }
  if(s.stage==='verify'){
    if(t==='verify'||t==='digest'){
      const ok=event.ok===undefined?s.digestOk:!!event.ok;
      if(ok)s.stage='start';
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
  for(let i=0;i<len;i++){
    const r=rng();
    if(!Number.isFinite(r))throw new Error('genRoomCode rng() 须返回有限数');
    // rng 契约 [0,1);越界输出钳到 [0,1) 再取字:负数旧版算出负下标→拼出 'undefined' 字符串
    const u=Math.min(Math.max(r,0),1-Number.EPSILON);
    code+=ROOM_ALPHABET[Math.floor(u*ROOM_ALPHABET.length)]; }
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
const STATE_KEYS=new Set(Object.keys(STATE_DEF));
// 1e-6 舍入;|v| 极大时 v*1e6 溢出(第6轮M组:yaw=1e303 旧版写出字面
// 'Infinity',读回落默认静默丢值)——大数本身 1e-6 相对精度无意义,原样
// String(v)(科学计数)往返 parseFloat 可恢复。
const f6=v=>{const r=Math.round((+v)*1e6)/1e6;
  return String(Number.isFinite(r)?r:+v).replace('e+','e'); }; // 去 e+ 的 +:URL 表单解码会把 + 变空格
// 未知字段透传保留(2026-12-19 决策:透传而非抛错)——宿主自加字段(seed/tag/…)进 query 后
// queryToState 原样带回(值一律字符串,数值字段往返后是 '42' 不是 42,调用方自行转换);
// 只透传 string/number/boolean 原始值,null/undefined/对象/数组跳过(无无损编码就不假装保留)。
export function stateToQuery(st={}){
  st=st||{};
  // 非有限数值回默认:旧版写出 cam=NaN/yaw=Infinity,queryToState 读回又落默认,往返静默丢值
  const finOr=(v,d)=>Number.isFinite(+v)&&v!==null&&v!==''?+v:d;
  const c=Array.isArray(st.cam)&&st.cam.length===3&&st.cam.every(v=>Number.isFinite(+v)&&v!==null)
    ?st.cam:STATE_DEF.cam;
  let q='cam='+c.map(f6).join(',')
    +'&yaw='+f6(finOr(st.yaw,STATE_DEF.yaw))+'&pitch='+f6(finOr(st.pitch,STATE_DEF.pitch))
    +'&era='+f6(finOr(st.era,STATE_DEF.era))
    +'&mode='+encodeURIComponent(typeof st.mode==='string'&&st.mode?st.mode:STATE_DEF.mode)
    +'&sun='+f6(finOr(st.sun,STATE_DEF.sun));
  for(const k of Object.keys(st)){
    if(STATE_KEYS.has(k))continue;
    const v=st[k];
    if(typeof v==='string'||typeof v==='number'||typeof v==='boolean')
      q+='&'+encodeURIComponent(k)+'='+encodeURIComponent(String(v)); }
  return q; }
export function queryToState(str=''){
  const q={};
  for(const kv of String(str).replace(/^[?&]+/,'').split('&')){
    const i=kv.indexOf('=');
    if(i>0)q[kv.slice(0,i)]=kv.slice(i+1); }
  const nOr=(s,d)=>{const v=parseFloat(s);return Number.isFinite(v)?v:d;};
  const cam=(q.cam||'').split(',').map(parseFloat);
  const safeDecode=s=>{try{return decodeURIComponent(s);}catch{return s;}};
  const out={ cam:cam.length===3&&cam.every(Number.isFinite)?cam:[...STATE_DEF.cam],
    yaw:nOr(q.yaw,STATE_DEF.yaw),pitch:nOr(q.pitch,STATE_DEF.pitch),
    era:nOr(q.era,STATE_DEF.era),mode:q.mode?safeDecode(q.mode):STATE_DEF.mode,
    sun:nOr(q.sun,STATE_DEF.sun) }; // 畸形 % 编码旧版在 mode 处抛 URIError(未知字段已有 catch)
  // 未知字段透传(与 stateToQuery 对称,值保持字符串);危险键不写,防原型污染
  for(const k of Object.keys(q)){
    if(STATE_KEYS.has(k)||k==='__proto__'||k==='constructor'||k==='prototype')continue;
    try{ out[decodeURIComponent(k)]=decodeURIComponent(q[k]); }
    catch{ out[k]=q[k]; } }
  return out; }

// ---------- 回放流(§8):按路距记录 (d,x,angle) 量化成整数流,天然抗丢帧 ----------
const scalesOf=scale=>{ const s=typeof scale==='number'?{d:scale,x:scale,angle:scale}:(scale||{});
  const k={d:s.d??100,x:s.x??100,angle:s.angle??256}; // 起始带:角分辨率 ≈0.0245rad≈1.4°
  if(![k.d,k.x,k.angle].every(v=>Number.isFinite(v)&&v>0))
    throw new Error('replay scale 须有限正数(scale=0 旧版量化全 0/反量化 Inf)');
  return k; };
export function quantizeReplay(samples,scale){
  if(!Array.isArray(samples))throw new Error('quantizeReplay samples');
  const k=scalesOf(scale),n=samples.length,ints=new Int32Array(n*3);
  for(let i=0;i<n;i++){
    const v=[samples[i].d*k.d,samples[i].x*k.x,samples[i].angle*k.angle];
    // NaN 进 Int32Array 静默变 0、超 int32 静默回绕,都须在入口拦
    if(!v.every(x=>Number.isFinite(x)&&Math.abs(x)<=0x7fffffff))
      throw new Error('quantizeReplay sample 须有限且量化后不超 int32');
    ints[i*3]=Math.round(v[0]);ints[i*3+1]=Math.round(v[1]);ints[i*3+2]=Math.round(v[2]); }
  return{ints,n}; }
export function dequantizeReplay(ints,n,scale){
  const k=scalesOf(scale);
  if(!ints||!Number.isInteger(n)||n<0||ints.length<n*3)throw new Error('dequantizeReplay needs ints[3n]');
  const out=[];
  for(let i=0;i<n;i++){
    if(![ints[i*3],ints[i*3+1],ints[i*3+2]].every(Number.isFinite))
      throw new Error('dequantizeReplay ints 须有限');
    out.push({d:ints[i*3]/k.d,x:ints[i*3+1]/k.x,angle:ints[i*3+2]/k.angle}); }
  return out; }
export function interpReplay(samples,d){
  if(!Array.isArray(samples)||!samples.length||!Number.isFinite(d))
    throw new Error('interpReplay needs samples + finite d');
  for(let i=0;i<samples.length;i++){
    const s=samples[i];
    if(!s||![s.d,s.x,s.angle].every(Number.isFinite)
      ||(i&&s.d<samples[i-1].d))throw new Error('interpReplay samples 须有限且 d 非递减'); }
  if(d<=samples[0].d)return{...samples[0]};
  const last=samples[samples.length-1];
  if(d>=last.d)return{...last};
  let i=0;
  while(i<samples.length-2&&samples[i+1].d<=d)i++;
  const a=samples[i],b=samples[i+1],t=(d-a.d)/Math.max(1e-12,b.d-a.d);
  return{d,x:a.x+(b.x-a.x)*t,angle:a.angle+(b.angle-a.angle)*t}; }

// FNV-1a 32bit,小端逐字节;空输入=偏移基 811c9dc5(公共算法定义)
export function replayHash(ints){
  if(!ints||typeof ints.length!=='number')throw new Error('replayHash ints');
  let h=2166136261;
  for(let i=0;i<ints.length;i++){
    if(!Number.isFinite(ints[i]))throw new Error('replayHash ints 须有限');
    const v=ints[i]|0;
    for(let b=0;b<4;b++){
      h=(h^((v>>>(8*b))&255))>>>0;
      h=Math.imul(h,16777619)>>>0; } }
  return h.toString(16).padStart(8,'0'); }

// ---------- 降级链(§8):按能力给数组,第一项最优;video/stills 保「失败也是体验」 ----------
export function fallbackChain(caps={}){
  caps=caps||{};
  return ['webgpu','webgl2','webgl1','software','video','stills'].filter(k=>caps[k]); }
export function pickFallback(chain,index=0){
  if(!Array.isArray(chain)||!chain.length)return null;
  if(Number.isNaN(index))index=0; // 旧版 chain[NaN]=undefined,既非 null 也非链内项
  return chain[Math.max(0,Math.min(chain.length-1,Math.trunc(index)))]; }

// ---------- 事实表(§8;上架页元数据模板) ----------
const FACT_REQUIRED=['perspective','visualStyle','gameFeel','players','input'];
export function validateFactTable(fact){
  const missing=FACT_REQUIRED.filter(k=>!fact||fact[k]==null||fact[k]==='');
  return{ok:!missing.length,missing}; }

// ---------- 叙事化加载阶段文案键(§8):下载→校验→编译→首帧各给一个键,句子在壳里 ----------
const STAGE_COPY={probe:'copyCheckingMachine',boot:'copyWarmingUp',download:'copyFetchingWorld',
  verify:'copySealingCrates',compile:'copyBakingLight',start:'copyRaisingCurtain',ready:'copyReady'};
// hasOwn:旧版 loadStageCopy('constructor') 返回原型链上的函数而非兜底键
export function loadStageCopy(stage){
  return Object.hasOwn(STAGE_COPY,stage)?STAGE_COPY[stage]:'copyLoading'; }
