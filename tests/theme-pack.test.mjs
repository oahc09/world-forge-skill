import{test}from'node:test';import assert from'node:assert/strict';
import{contrastRatio,themeAudit,wallpaperZoneAudit,svgSafetyAudit,petSheetAudit,SYNTAX_TOKENS}
from'../adapters/threejs/detail/theme-pack.js';
const mode=(bg,fg)=>({background:bg,body:fg,primary:fg,
  syntax:Object.fromEntries(SYNTAX_TOKENS.map(t=>[t,fg]))});
test('对比度黑白21同色1',()=>{
  assert.ok(Math.abs(contrastRatio('#000000','#ffffff')-21)<0.1);
  assert.equal(contrastRatio('#123456','#123456'),1)});
test('双模式齐全过缺token与低对比报',()=>{
  assert.equal(themeAudit({light:mode('#ffffff','#111111'),
    dark:mode('#111111','#eeeeee')}).ok,true);
  const bad=themeAudit({light:mode('#ffffff','#dddddd'),dark:mode('#111111','#eeeeee')});
  assert.equal(bad.ok,false);assert.ok(bad.issues.some(i=>i.includes('contrast')));
  const inv=themeAudit({light:mode('#111111','#eeeeee'),dark:mode('#ffffff','#111111')});
  assert.ok(inv.issues.some(i=>i.includes('invert')))});
test('壁纸分区保阅读中心',()=>{
  assert.equal(wallpaperZoneAudit([{zone:'home',x0:0,x1:1000,y0:0,y1:400},
    {zone:'chat',x0:0,x1:150,y0:0,y1:1000}]).ok,true);
  assert.equal(wallpaperZoneAudit([{zone:'chat',x0:400,x1:600,y0:0,y1:1000}]).ok,false)});
test('SVG安全门与桌宠表',()=>{
  assert.equal(svgSafetyAudit('<svg><style>@media(prefers-reduced-motion:reduce){}</style></svg>',1000).ok,true);
  assert.equal(svgSafetyAudit('<svg><script>x</script></svg>',1000).ok,false);
  assert.equal(svgSafetyAudit('<svg><image href="https://x/y.png"/></svg>',1000).ok,false);
  assert.equal(petSheetAudit({w:512,h:256,cols:4,rows:8,footY:56,
    lines:[{text:'已用 {sec} 秒',placeholders:['{sec}']}]}).ok,true);
  assert.equal(petSheetAudit({w:512,h:256,cols:4,rows:8,footY:56,
    lines:[{text:'没占位',placeholders:['{sec}']}]}).ok,false)});
