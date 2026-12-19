// systems/quality-governor @approx 运行时自适应画质纯函数核:像素预算缩放/滑动窗口非对称governor/设备分档/空闲跳帧/EMA滞回/偶数后备缓冲。
// 规格 spec/astra-gallery-mechanisms.md §5；本文件只放纯函数核与用法示例。
// 纪律:阈值皆本包起始带(自选,不取自任何作品;未跨真机标定);零依赖可node单测;未实渲验证。
import { PERF_TIERS } from '../detail/perf-budget.js';

const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));

// ---------- 像素预算缩放:scale=min(dpr,上限,√(budget/wh)),预算是总像素数而非 dpr 上限 ----------
export function pixelBudgetScale({w,h,dpr=1,budgetPx=2000000,minScale=.5,maxScale=2}={}){
  if(!(w>0)||!(h>0)||!Number.isFinite(w*h))throw new Error('pixelBudgetScale wh');
  if(!(budgetPx>0)||!Number.isFinite(budgetPx))throw new Error('pixelBudgetScale budget');
  return Math.max(minScale,Math.min(dpr,maxScale,Math.sqrt(budgetPx/(w*h)))); }

export function budgetForTier(tier){
  const t=PERF_TIERS[tier];
  if(!t||!(t.pixels>0))throw new Error('budgetForTier unknown tier');
  return t.pixels; }

// ---------- governor:滑窗慢帧占比+非对称步进(降快升慢防振荡)+升档驻留 ----------
const GOV_DEF={levels:[1,.85,.7,.6,.5],windowMs:1500,slowMs:20,
  downRatio:.35,upRatio:.1,minDwellMs:3000};

export function createGovernor(cfg={}){
  const c={...GOV_DEF,...(cfg||{})};
  if(!Array.isArray(c.levels)||c.levels.length<2||!c.levels.every(l=>l>0))
    throw new Error('governor levels');
  if(!(c.downRatio>c.upRatio)||!(c.windowMs>0)||!(c.minDwellMs>=0))
    throw new Error('governor 滞回需 downRatio>upRatio');
  return{cfg:c,level:0,buf:[],lastChange:null,first:null}; }

export function governorStep(state,frameMs,nowMs){
  if(!state||!state.cfg)throw new Error('governorStep state');
  if(!Number.isFinite(frameMs)||frameMs<0||!Number.isFinite(nowMs))
    throw new Error('governorStep args');
  const c=state.cfg;
  if(state.first==null)state.first=nowMs;
  state.buf.push({t:nowMs,ms:frameMs});
  while(state.buf.length&&state.buf[0].t<nowMs-c.windowMs)state.buf.shift();
  const n=state.buf.length;
  let slow=0,sum=0;
  for(const f of state.buf){if(f.ms>c.slowMs)slow++;sum+=f.ms;}
  const slowRatio=n?slow/n:0;
  const since=state.lastChange!=null?state.lastChange:state.first;
  // 非对称:慢帧占比超阈值立即降一档;升档须占比回好且驻留≥minDwellMs
  if(slowRatio>=c.downRatio&&state.level<c.levels.length-1){
    state.level++;state.lastChange=nowMs; }
  else if(slowRatio<=c.upRatio&&state.level>0&&nowMs-since>=c.minDwellMs){
    state.level--;state.lastChange=nowMs; }
  return{state,scale:c.levels[state.level],level:state.level,slowRatio,
    meanMs:n?sum/n:0}; }

// ---------- 设备分档:核数/内存/屏宽/指针/省流多条件判低配,定 worker 数与预编译车道 ----------
export function detectTier({cores=8,memoryGB=8,width=1280,dpr=2,pointer='fine',
  saveData=false,effectiveType='4g'}={}){
  const coarse=pointer==='coarse';
  const low=cores<=3||memoryGB<=2||(coarse&&width<600);
  const tier=low?'low':(cores>=8&&memoryGB>=8&&width>=1280&&!coarse?'high':'mid');
  // 给主线程留一核,至多 3 个 worker;预编译车道同理,粗指针设备更少
  const workers=low?0:clamp(Math.floor((cores-1)/2),0,3);
  const prewarmLanes=low?0:Math.min(Math.max(0,cores-1),coarse?2:4);
  const speculativePreload=!(saveData===true||effectiveType==='2g'||effectiveType==='slow-2g');
  const shadowMap=tier==='low'?1024:(tier==='mid'?2048:4096);
  const cap=budgetForTier(tier==='low'?'mobile-low':tier==='mid'?'mobile-mid':'desktop');
  // 大屏以 1080p 物理像素为底线
  const pixelBudget=width*dpr>=1920?Math.max(cap,1920*1080):cap;
  return{tier,workers,prewarmLanes,speculativePreload,shadowMap,pixelBudget}; }

// ---------- 空闲跳帧/页面隐藏冻结 ----------
export function shouldSkipFrame({hidden=false,idleFrames=0,idleSkipAfter=30}={}){
  if(!Number.isFinite(idleFrames)||idleFrames<0||!(idleSkipAfter>=0))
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
  const even=v=>Math.max(2,Math.floor(v/2)*2);
  return{width:even(w*scale),height:even(h*scale)}; }
