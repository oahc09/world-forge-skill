// systems/quality-governor @approx 运行时自适应画质纯函数核:像素预算缩放/滑动窗口非对称governor/设备分档/空闲跳帧/EMA滞回/偶数后备缓冲。
// 规格 spec/astra-gallery-mechanisms.md §5；本文件只放纯函数核与用法示例。
// 纪律:阈值皆本包起始带(自选,不取自任何作品;未跨真机标定);零依赖可node单测;未实渲验证。
import { PERF_TIERS } from '../detail/perf-budget.js';

const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
// 未知 cfg 键抛错(第6轮M组,与其余 systems 件同口径):createGovernor 拼错键
// (windowMss)曾静默忽略、调参不生效。只查 cfg 对象。
const noUnknownCfg=(cfg,keys,name)=>{
  for(const k of Object.keys(cfg||{}))
    if(!keys.includes(k))throw new Error(name+' 未知 cfg 键 '+k+'(已知:'+keys.join('/')+')'); };

// ---------- 像素预算缩放:scale=min(dpr,上限,√(budget/wh)),预算是总像素数而非 dpr 上限 ----------
// 优先级声明(组合 caveat,第6轮M组):minScale 地板优先于 budgetPx 上限——
// scale=max(minScale,…) 恒成立,故 w·h·scale² 可击穿 budgetPx,含 detectTier
// 的 declareCapPx 极小值(探针:3840×2160、budgetPx=100000、默认 minScale=.5
// →实际 2073600px,越顶 ×20.7)。detectTier 的 pixelBudget≤min(档顶,declareCap)
// 只约束「预算数本身」,不保证缩放后像素不越顶。declareCap 是硬顶时调用方
// 须自设 minScale≤√(budgetPx/(w·h));默认 .5 地板是「低端机保可读」取向,
// 不是预算保证。
export function pixelBudgetScale({w,h,dpr=1,budgetPx=2000000,minScale=.5,maxScale=2}={}){
  if(!(w>0)||!(h>0)||!Number.isFinite(w*h))throw new Error('pixelBudgetScale wh');
  if(!(budgetPx>0)||!Number.isFinite(budgetPx))throw new Error('pixelBudgetScale budget');
  // dpr=NaN 曾整式 NaN;minScale>maxScale 曾静默越过上限
  if(![dpr,minScale,maxScale].every(Number.isFinite)||!(dpr>0)||!(minScale>0)||!(maxScale>0)
    ||minScale>maxScale)
    throw new Error('pixelBudgetScale dpr/min/max>0 有限且 min<=max');
  return Math.max(minScale,Math.min(dpr,maxScale,Math.sqrt(budgetPx/(w*h)))); }

export function budgetForTier(tier){
  const t=PERF_TIERS[tier];
  if(!t||!(t.pixels>0))throw new Error('budgetForTier unknown tier');
  return t.pixels; }

// ---------- governor:滑窗慢帧占比+非对称步进(降快升慢防振荡)+升/降驻留 ----------
// minDwellMs=升档驻留(默认 3000);downDwellMs=连续降档最小间隔(2026-12-19
// 新增:旧版降档无驻留,持续慢帧 4 帧级联到底,每档来不及生效就被跳过)。
// 首降立即(从未换档时不驻留),之后每降一档须距上次换档 ≥downDwellMs——
// 给降档效果留出在滑窗里显现的时间,也防升档后立刻降回的抖动。
// downDwellMs 缺省取 minDwellMs/6(默认配置即 500ms,到底约 1.5s);显式传 0
// 恢复旧级联行为。仍非对称:降到底 ~3×downDwell,升回每档 ≥minDwell。
// 抗振荡(2026-12-19 A线设备矩阵实测后修,旧版中端机 120s 换档 68 次/
// 反转 33 次极限环,分辨率每 ~4-7s 泵动):①换档清窗——slowRatio 只测
// 当前档,旧档慢帧不再在窗口里把已够用的档位继续往下拖(过冲级联);
// ②升档探针退避——升档后 probeMs=max(windowMs,minDwellMs) 内又降回=
// 探针失败,下次升档驻留 ×2(上限 ×8,即默认最长 24s 探一次),探针
// 存活过 probeMs 则失败计数清零。均衡点落在两档之间(低档太快/高档
// 太慢、死区无落点)时由此收敛到低档+稀疏探针;代价是负载真消失后
// 恢复最迟等一个退避周期(≤8×minDwell)。
// slowMs 语义 (2026-12-20 明说, 默认不改): 慢帧判据 frameMs>slowMs
// (严格大于, 恰等不算慢)。默认 20ms 实为约 50fps 帧预算目标
// (1000/20), 不是 60fps (16.7ms)——均衡帧时约 17-20ms, 不保证
// 60fps。可配: 目标帧率 F 时 slowMs≈1000/F (60fps→16.7,
// 30fps→33.3, 120fps→8.3); 改 slowMs 即改均衡点, 须按目标
// 设备矩阵复验换档/慢帧占比, 不能只改数不验。默认 20 保留:
// 设备矩阵标定 (换档 68→14 等) 在此口径下测得, 改默认会使
// 既有标定与调用方预期静默漂移。规格 spec/astra-gallery-
// mechanisms.md §5。
const GOV_DEF={levels:[1,.85,.7,.6,.5],windowMs:1500,slowMs:20,
  downRatio:.35,upRatio:.1,minDwellMs:3000};

export function createGovernor(cfg={}){
  noUnknownCfg(cfg,[...Object.keys(GOV_DEF),'downDwellMs'],'createGovernor');
  const c={...GOV_DEF,...(cfg||{})};
  if(c.downDwellMs==null)c.downDwellMs=c.minDwellMs/6;
  // levels 须严格递减:升序表曾让慢帧时 scale 反升(降档语义反转,探针实测)
  if(!Array.isArray(c.levels)||c.levels.length<2
    ||!c.levels.every(l=>Number.isFinite(l)&&l>0)
    ||c.levels.some((l,i)=>i>0&&!(l<c.levels[i-1])))
    throw new Error('governor levels 须有限正数严格递减');
  if(!(c.downRatio>c.upRatio)||c.downRatio>1||c.upRatio<0
    ||!Number.isFinite(c.windowMs)||!(c.windowMs>0)
    ||!Number.isFinite(c.slowMs)||!(c.slowMs>0)
    ||!Number.isFinite(c.minDwellMs)||!(c.minDwellMs>=0)
    ||!(c.downDwellMs>=0)||!Number.isFinite(c.downDwellMs))
    throw new Error('governor 滞回/窗口/驻留非法');
  return{cfg:c,level:0,buf:[],lastChange:null,first:null,lastUpAt:null,upFails:0}; }

export function governorStep(state,frameMs,nowMs){
  if(!state||!state.cfg)throw new Error('governorStep state');
  if(!Number.isFinite(frameMs)||frameMs<0||!Number.isFinite(nowMs))
    throw new Error('governorStep args');
  const c=state.cfg;
  if(!Number.isInteger(state.level)||state.level<0||state.level>=c.levels.length)
    throw new Error('governorStep state.level 越界');
  if(state.first==null)state.first=nowMs;
  state.buf.push({t:nowMs,ms:frameMs});
  // 同一时间戳反复调用/时钟回拨时窗口剪枝失效,buf 无界增长(探针:同 nowMs 10 万次→10 万条)。
  // 硬上限兜底:超 8192 丢最旧一半,统计口径退化为最近 4096 帧,不影响正常推进时钟。
  if(state.buf.length>8192)state.buf.splice(0,state.buf.length-4096);
  while(state.buf.length&&state.buf[0].t<nowMs-c.windowMs)state.buf.shift();
  const n=state.buf.length;
  let slow=0,sum=0;
  for(const f of state.buf){if(f.ms>c.slowMs)slow++;sum+=f.ms;}
  const slowRatio=n?slow/n:0;
  const since=state.lastChange!=null?state.lastChange:state.first;
  // 非对称:慢帧占比超阈值降一档(首降立即,连续降须间隔≥downDwellMs);
  // 升档须占比回好且驻留≥minDwellMs。downDwellMs 缺省已在 createGovernor
  // 解析;手搭 state 未给时按 0(旧级联)处理,不在此猜 minDwell 比例。
  const downDwell=c.downDwellMs??0;
  const probeMs=Math.max(c.windowMs,c.minDwellMs);
  // 探针存活:升档后 probeMs 内没降回,失败计数清零(手搭 state 无此二字段按 0/null)
  if(state.lastUpAt!=null&&nowMs-state.lastUpAt>=probeMs){state.upFails=0;state.lastUpAt=null;}
  if(slowRatio>=c.downRatio&&state.level<c.levels.length-1
    &&(state.lastChange==null||nowMs-state.lastChange>=downDwell)){
    if(state.lastUpAt!=null&&nowMs-state.lastUpAt<probeMs)
      state.upFails=Math.min((state.upFails||0)+1,3); // 驻留 ×2^upFails,上限 ×8
    state.lastUpAt=null;
    state.level++;state.lastChange=nowMs;state.buf.length=0; }
  else if(slowRatio<=c.upRatio&&state.level>0
    &&nowMs-since>=c.minDwellMs*Math.pow(2,state.upFails||0)){
    state.level--;state.lastChange=nowMs;state.buf.length=0;state.lastUpAt=nowMs; }
  return{state,scale:c.levels[state.level],level:state.level,slowRatio,
    meanMs:n?sum/n:0}; }

// ---------- 设备分档:核数/内存/屏宽/指针/省流多条件判低配,定 worker 数与预编译车道 ----------
export function detectTier({cores=8,memoryGB=8,width=1280,dpr=2,pointer='fine',
  saveData=false,effectiveType='4g',declareCapPx=null}={}){
  // navigator 字段缺失是 undefined→走默认值;NaN/null 是脏数据,曾让 workers=NaN 静默外泄。
  // cores 须整数(第6轮M组):hardwareConcurrency 本就是整数,cores=4.5 曾让
  // prewarmLanes=3.5 非整数外泄;memoryGB/width/dpr 可小数(设备内存分档/CSS 宽/dpr)。
  if(!Number.isInteger(cores)||cores<1
    ||![memoryGB,width,dpr].every(v=>Number.isFinite(v)&&v>0))
    throw new Error('detectTier cores 整数>=1,memoryGB/width/dpr>0 有限');
  if(declareCapPx!=null&&!(Number.isFinite(declareCapPx)&&declareCapPx>0))
    throw new Error('detectTier declareCapPx>0 有限或 null');
  const coarse=pointer==='coarse';
  const low=cores<=3||memoryGB<=2||(coarse&&width<600);
  const tier=low?'low':(cores>=8&&memoryGB>=8&&width>=1280&&!coarse?'high':'mid');
  // 给主线程留一核,至多 3 个 worker;预编译车道同理,粗指针设备更少
  const workers=low?0:clamp(Math.floor((cores-1)/2),0,3);
  const prewarmLanes=low?0:Math.min(Math.max(0,cores-1),coarse?2:4);
  const speculativePreload=!(saveData===true||effectiveType==='2g'||effectiveType==='slow-2g');
  const shadowMap=tier==='low'?1024:(tier==='mid'?2048:4096);
  const cap=budgetForTier(tier==='low'?'mobile-low':tier==='mid'?'mobile-mid':'desktop');
  // 档顶是天花板(spec/astra-gallery-mechanisms.md §15.2 裁决):运行时预算
  // 恒 ≤ min(档顶, declare 顶),大屏不构成越顶理由——旧版 mid/high 大屏
  // max(cap,1920×1080) 把 mid 档 1.6M 抬到 2.07M(×1.296 越 mobile-mid 顶,
  // 2026-12-19 第2轮D组探针复现后移除)。想在大屏上跑 1080p 物理像素,
  // 须在 declare 里升档(如 hero 例外声明)并以 declareCapPx 写明自设顶,
  // governor 不静默突破。declareCapPx 只许把预算压到档顶以内,不许抬过档顶。
  const pixelBudget=declareCapPx!=null?Math.min(cap,declareCapPx):cap;
  return{tier,workers,prewarmLanes,speculativePreload,shadowMap,pixelBudget}; }

// ---------- 空闲跳帧/页面隐藏冻结 ----------
export function shouldSkipFrame({hidden=false,idleFrames=0,idleSkipAfter=30}={}){
  // idleSkipAfter=0 语义=恒跳帧(含 idleFrames=0),要禁用跳帧传 Infinity 不行(须有限),传大数
  if(!Number.isFinite(idleFrames)||idleFrames<0
    ||!Number.isFinite(idleSkipAfter)||idleSkipAfter<0)
    throw new Error('shouldSkipFrame args');
  return hidden===true||idleFrames>=idleSkipAfter; }

// ---------- 帧时 EMA+滞回:双阈值判升/降/保持 ----------
export function emaHysteresis(prev,sample,alpha,lo,hi){
  if(![prev,sample,lo,hi].every(Number.isFinite))throw new Error('emaHysteresis finite');
  if(!(alpha>0&&alpha<=1))throw new Error('emaHysteresis alpha∈(0,1]');
  if(!(hi>lo))throw new Error('emaHysteresis hi>lo');
  const ema=prev+(sample-prev)*alpha;
  return{ema,verdict:ema>hi?'down':ema<lo?'up':'hold'}; }

// ---------- 后备缓冲取整(偶数整数,视频编码/半分辨率 RT 友好) ----------
export function resizeBackbuffer(w,h,scale=1){
  if(!(w>0)||!(h>0)||!Number.isFinite(w*h))throw new Error('resizeBackbuffer wh');
  if(!(scale>0)||!Number.isFinite(scale))throw new Error('resizeBackbuffer scale');
  if(!Number.isFinite(w*scale)||!Number.isFinite(h*scale))
    throw new Error('resizeBackbuffer 结果溢出');
  const even=v=>Math.max(2,Math.floor(v/2)*2);
  return{width:even(w*scale),height:even(h*scale)}; }
