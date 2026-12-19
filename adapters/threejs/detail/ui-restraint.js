// detail/ui-restraint @bound UI克制:面积/层级/对比/安全区
// 病灶:UI喧宾夺主吃画面(>15%)、层级>3、文字贴边。UI是画框不是主体。
export function uiArea(share){return{share,verdict:share<=.15?'OK':share<=.25?'HEAVY':'TAKEOVER'};}
export function hierarchy(levels,textLines){return{levels,textLines,
  verdict:levels>3?'TOO_DEEP':textLines>6?'WALL_OF_TEXT':'OK'};}
// 对比:正文>=4.5,大字>=3(WCAG);场景上文字须背板或描边声明
export function textContrast(fgL,bgL,large=false){const hi=Math.max(fgL,bgL),lo=Math.min(fgL,bgL);
  const r=(hi+.05)/(lo+.05),need=large?3:4.5;
  return{ratio:+r.toFixed(2),verdict:r>=need?'READABLE':'ILLEGIBLE'};}
// 安全区:UI元素距边>=4%短边,主体遮挡检查与composition-anchor联动
export function safeMargin(marginShare){return{margin:marginShare,verdict:marginShare>=.04?'OK':'EDGE_HUGGING'};}
export function uiVerdict({share,levels,textLines,fgL,bgL,margin}={}){
  const a=uiArea(share),h=hierarchy(levels,textLines),c=textContrast(fgL,bgL),m=safeMargin(margin);
  const bad=[a,h,c,m].some(v=>!['OK','READABLE'].includes(v.verdict));
  return{area:a,hierarchy:h,contrast:c,margin:m,verdict:bad?'FAIL':'PASS'};}
