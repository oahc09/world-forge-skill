// detail/color-order @bound 色彩秩序:角色份额/色相关系/饱和预算/冷暖平衡
// 病灶:全场高饱和互抢、accent泛滥、色相无关系=塑料感。秩序=主导60/支撑30/点缀10+色相有据。
// 纯函数,可node单测。颜色输入HSL{h:0-360,s:0-1,l:0-1}或份额表。
export function rgbToHsl(r,g,b){r/=255;g/=255;b/=255;
  const mx=Math.max(r,g,b),mn=Math.min(r,g,b),l=(mx+mn)/2,d=mx-mn;
  if(!d)return{h:0,s:0,l};
  const s=l>0.5?d/(2-mx-mn):d/(mx+mn);let h;
  if(mx===r)h=((g-b)/d+(g<b?6:0))*60;else if(mx===g)h=((b-r)/d+2)*60;else h=((r-g)/d+4)*60;
  return{h,s,l};}
export function hueDist(a,b){const d=Math.abs(a-b)%360;return d>180?360-d:d;}
// 色相关系分类:邻近<=40/互补150-210/三角色110-130/其余无据(需声明)
export function hueRelation(a,b){const d=hueDist(a,b);
  return d<=40?'analogous':d>=150?'complementary':d>=105&&d<=135?'triadic':'unrelated';}
// 角色份额:palette=[{h,s,l,share,role?}] 按share排序判60-30-10带宽
export function roleShareVerdict(palette){
  const p=[...palette].sort((a,b)=>b.share-a.share);
  const dom=p[0]?.share??0,acc=p.slice(2).reduce((s,c)=>s+c.share,0);
  return{dominant:+dom.toFixed(3),accentTail:+acc.toFixed(3),
    verdict:dom<0.4?'NO_DOMINANT':acc>0.25?'ACCENT_FLOOD':'OK'};}
// 饱和预算:加权平均饱和>0.55=全场喊叫;高饱和(s>0.7)份额>0.2判塑料
export function saturationVerdict(palette){
  const mean=palette.reduce((s,c)=>s+c.s*c.share,0);
  const hot=palette.filter(c=>c.s>0.7).reduce((s,c)=>s+c.share,0);
  return{meanSat:+mean.toFixed(3),hotShare:+hot.toFixed(3),
    verdict:mean>0.55||hot>0.2?'SHOUTING':mean<0.12?'WASHED':'OK'};}
// 冷暖平衡:warm=h in[345,360]U[0,75],cool=[105,285],中性不计;全暖/全冷须声明叙事
export function temperatureVerdict(palette,{declaredMono=false}={}){
  let warm=0,cool=0;
  for(const c of palette){if(c.s<0.12)continue;
    if(c.h>=345||c.h<=75)warm+=c.share;else if(c.h>=105&&c.h<=285)cool+=c.share;}
  const tot=warm+cool,ratio=tot?warm/tot:0.5;
  return{warm:+warm.toFixed(3),cool:+cool.toFixed(3),warmRatio:+ratio.toFixed(3),
    verdict:declaredMono?'DECLARED_MONO':ratio>0.92||ratio<0.08?'ONE_SIDED':'OK'};}
// 色彩总判
export function colorOrderVerdict(palette,opts={}){
  const r=roleShareVerdict(palette),s=saturationVerdict(palette),t=temperatureVerdict(palette,opts);
  const bad=[r,s,t].filter(v=>v.verdict!=='OK'&&!v.verdict.startsWith('DECLARED')).length;
  return{roles:r,saturation:s,temperature:t,verdict:bad?'FAIL':'PASS'};}
