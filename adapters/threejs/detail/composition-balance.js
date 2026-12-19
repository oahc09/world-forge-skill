// detail/composition-balance @approx 非对称构图平衡:视觉重量力矩审计+迁移计划。
// 病灶:主体偏置三分点后画面一侧塌空(头重脚轻/左右倾倒),或为求稳
// 把主体挪回中心读呆板对称;平衡靠感觉调机位,换题材/镜像机位即失效。
// 机制:元素视觉重量 w=面积×(1+饱和)×(1+价值对比)×(1+细节) 的力矩模型;
// 非对称平衡三条件同时成立才判 BALANCED_ASYMMETRY:
//  ① hero 偏心 0.10-0.30(离中心够远才非对称,过远贴边);
//  ② 全场重量质心偏离中心 ≤0.09(力矩被配重抵消);
//  ③ 配重在 hero 异侧且重量比 counter/hero 0.35-1.45(太小压不住,
//     太大抢主体),配重与 hero 纵向错层 |Δy|≥0.12(同高对峙读天平)。
// 迁移:asymmetryPlan(heroSide) 给配重目标区/所需重量/引导线方向,
// 镜像机位只翻 side 符号,数值不变——平衡关系与题材/左右无关。
// 坐标归一化[0,1]原点左上。纯函数,可node单测,含负对照口径。
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
// 单元素视觉重量:面积是底,饱和/对比/细节是乘子(小而艳可压大而灰)
export function visualWeight({area=0,saturation=0,contrast=0,detail=0}={}){
  return Math.sqrt(Math.max(0,area))*(1+clamp(saturation,0,1)*1.6) // 面积感知次线性:大配重不按面积碾压小 hero
    *(1+clamp(contrast,0,1)*1.2)*(1+clamp(detail,0,1)*0.6);
}
// 元素表审计:elements=[{x,y,area,saturation,contrast,detail,role}]
// role:'hero'|'counter'|'support'(缺省 support);hero 取重量最大者兜底。
export function balanceAudit(elements=[]){
  const els=elements.map(e=>({...e,w:e.w??visualWeight(e)}))
    .filter(e=>e.w>0);
  if(!els.length)return{verdict:'EMPTY'};
  const sw=els.reduce((a,e)=>a+e.w,0);
  const cx=els.reduce((a,e)=>a+e.x*e.w,0)/sw;
  const cy=els.reduce((a,e)=>a+e.y*e.w,0)/sw;
  const hero=els.find(e=>e.role==='hero')
    ||els.reduce((a,e)=>e.w>a.w?e:a,els[0]);
  const heroOff=Math.abs(hero.x-0.5);
  const heroSide=hero.x<0.5?-1:1;
  const counter=els.filter(e=>e!==hero&&(e.x-0.5)*heroSide<0)
    .reduce((a,e)=>a+e.w,0);
  const ratio=counter/Math.max(hero.w,1e-9);
  const counters=els.filter(e=>e!==hero&&(e.x-0.5)*heroSide<0);
  const counterY=counters.length
    ?counters.reduce((a,e)=>a+e.y*e.w,0)/Math.max(counter,1e-9):null;
  const layerGap=counterY==null?0:Math.abs(counterY-hero.y);
  const centroidOff=Math.hypot(cx-0.5,cy-0.5);
  // 左右力矩差(相对):正=hero 侧重
  const torque=els.reduce((a,e)=>a+(e.x-0.5)*e.w*heroSide,0)/sw;
  let verdict;
  if(heroOff<0.06)verdict='CENTERED_STATIC';
  else if(heroOff>0.34)verdict='EDGE_TIPPED';
  else if(ratio>1.8)verdict='COUNTER_DOMINATES';
  else if(centroidOff>0.13||ratio<0.22)verdict='LOPSIDED';
  else if(centroidOff<=0.09&&ratio>=0.35&&ratio<=1.45&&layerGap>=0.10)
    verdict='BALANCED_ASYMMETRY';
  else verdict='TENSE';
  return{verdict,cx:+cx.toFixed(3),cy:+cy.toFixed(3),
    centroidOff:+centroidOff.toFixed(3),heroOff:+heroOff.toFixed(3),
    heroSide,counterRatio:+ratio.toFixed(3),layerGap:+layerGap.toFixed(3),
    torque:+torque.toFixed(3),totalWeight:+sw.toFixed(4)};
}
// 迁移计划:给定 hero 侧(-1左/+1右)与 hero 重量,返回配重规格。
// 镜像/换题材只翻 heroSide,配重区/重量带/纵向错层不变。
export function asymmetryPlan({heroSide=1,heroWeight=1,heroY=0.62}={}){
  const side=heroSide<0?-1:1;
  const counterX=side<0?0.74:0.26;      // 配重落异侧三分区
  const counterY=heroY>0.5?0.34:0.66;  // 纵向错层:hero 低配重高,反之亦然
  return{heroSide:side,
    heroAnchor:{x:side<0?0.30:0.70,y:heroY},
    counterZone:{x:counterX,y:counterY,xBand:[counterX-0.13,counterX+0.13]},
    counterWeightBand:[+(heroWeight*0.45).toFixed(3),+(heroWeight*1.25).toFixed(3)],
    leadDirection:side<0?'left-to-right':'right-to-left',
    negativeSpaceQuadrant:side<0?'upper-right':'upper-left',
    rules:['配重异侧且纵向错层|Δy|>=0.12,同高对峙读天平',
      '配重面积可大但饱和/对比压 hero 一档,重量比0.45-1.25',
      '引导线(路/河/影/视线)自配重指向 hero,负空间留在 hero 上方异侧',
      '镜像机位只翻 heroSide,重量带与错层量不变']};
}
// 像素侧复算:左右半幅显著性(饱和×价值偏离)质心,截图后喂 RGBA 数组。
// data:Uint8ClampedArray RGBA;step 采样步长。返回质心与左右重量比。
export function pixelBalance(data,width,height,{step=4}={}){
  let sw=0,sx=0,sy=0,left=0,right=0;
  for(let y=0;y<height;y+=step)for(let x=0;x<width;x+=step){
    const i=(y*width+x)*4,r=data[i]/255,g=data[i+1]/255,b=data[i+2]/255;
    const mx=Math.max(r,g,b),mn=Math.min(r,g,b);
    const sat=mx>0?(mx-mn)/mx:0;
    const lum=0.2126*r+0.7152*g+0.0722*b;
    const w=0.15+sat*1.4+Math.abs(lum-0.5)*0.9;
    sw+=w;sx+=x/width*w;sy+=y/height*w;
    if(x<width/2)left+=w;else right+=w;
  }
  if(!sw)return{verdict:'EMPTY'};
  const cx=sx/sw,cy=sy/sw,off=Math.hypot(cx-0.5,cy-0.5);
  return{cx:+cx.toFixed(3),cy:+cy.toFixed(3),centroidOff:+off.toFixed(3),
    leftRightRatio:+(left/Math.max(right,1e-9)).toFixed(3),
    verdict:off<=0.07?'BALANCED':off<=0.12?'TENSE_OK':'IMBALANCED'};
}
