// detail/perf-budget @bound 性能预算:面数/drawcall/纹理显存/降级阶梯
// 病灶:细节堆满首帧不出(spruce 239株11M tris实测)、drawcall失控。预算先行,降级只降采样不降真实性。
// 帧时模型为估算(@approx量级),真实GPU帧时间须实测UNVERIFIED标注。纯函数,可node单测。
export const PERF_TIERS={
  // 锚:2026-12-16反思收紧——water单图4M tris判不可交付;默认desktop1.5M,hero2.5M须declare声明(spec/first-draft-protocol.md §5)
  // mobile-low/mid 与 tools/first-draft-gate.mjs perf 门同口径(spec/perf-tiers.md);
  // mobile 为 mobile-mid 旧名别名,保留兼容。
  'mobile-low':{tris:300000,drawCalls:100,texMB:64,pixels:921600},
  'mobile-mid':{tris:600000,drawCalls:150,texMB:96,pixels:1600000},
  mobile:{tris:600000,drawCalls:150,texMB:96,pixels:1600000},
  desktop:{tris:1500000,drawCalls:300,texMB:256,pixels:3700000},
  hero:{tris:2500000,drawCalls:500,texMB:512,pixels:6700000}};
// 纹理显存:边长²×4B×1.33(mip链);压缩格式按1B/px估
export function textureMB(sizes,{compressed=false}={}){
  const bpp=compressed?1:4;
  const bytes=sizes.reduce((s,px)=>s+px*px*bpp*1.33,0);
  return +(bytes/1048576).toFixed(2);}
// 预算判定:任一项超顶FAIL;80-100% WARN(留余量给后期pass)
export function perfVerdict({tris,drawCalls,texMB,pixels},tier='desktop'){
  const cap=PERF_TIERS[tier]||PERF_TIERS.desktop;
  const rows={tris:tris/cap.tris,drawCalls:drawCalls/cap.drawCalls,
              texMB:texMB/cap.texMB,pixels:pixels==null?0:pixels/cap.pixels};
  const max=Math.max(...Object.values(rows));
  return{tier,ratios:Object.fromEntries(Object.entries(rows).map(([k,v])=>[k,+v.toFixed(3)])),
    verdict:max>1?'OVER':max>0.8?'TIGHT':'OK'};}
// 降级阶梯:固定顺序(先采样后真实性),每步声明损失;禁止先砍主体细节
export const DEGRADE_LADDER=[
  {step:'pixelRatio',loss:'分辨率',keep:'世界真实性'},
  {step:'shadowMapSize',loss:'阴影锐度',keep:'阴影存在'},
  {step:'farDetail',loss:'远景细节档',keep:'轮廓'},
  {step:'instanceCount',loss:'远景实例数',keep:'密度梯度形'},
  {step:'postPasses',loss:'bloom/FXAA',keep:'ACES/曝光'},
  {step:'heroDetail',loss:'主体细节(最后)',keep:'构图/光色'}];
export function degradePlan(overRatio){ // overRatio>1需要降级步数估算
  if(overRatio<=1)return{steps:[],verdict:'NO_DEGRADE'};
  const n=Math.min(DEGRADE_LADDER.length,Math.ceil(Math.log2(overRatio)*2));
  return{steps:DEGRADE_LADDER.slice(0,n).map(s=>s.step),verdict:'DEGRADE'};}
// drawcall估算:材质数×物件组+实例化合并;逐mesh计数纪律的估算版,交付须实测替换
export function drawCallEstimate(groups){ // groups:[{meshes,instanced}]
  return groups.reduce((s,g)=>s+(g.instanced?1:g.meshes),0);}
