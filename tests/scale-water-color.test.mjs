import {test} from 'node:test'; import assert from 'node:assert';
import {anchorVerdict,ladderVerdict,horizonRatio,perspectiveRatio,exaggerationFamily,motionScaleVerdict,scalePlanVerdict} from '../adapters/threejs/detail/scale-audit.js';
import {bandQuantize,foamLine,wetState,rainRingDensity,coxMunkRoughness,waterDeclareVerdict} from '../adapters/threejs/detail/water-style.js';
import {srgbToOklch,oklchToSrgb,oklchGamutClamp,hueHistogram,cvdSimulate,cvdPairVerdict,reservedVerdict,accentDrift} from '../adapters/threejs/detail/oklch.js';

test('scale anchor ok + negative',()=>{
  assert.equal(anchorVerdict([{id:'p',class:'human',heightM:1.75,layer:'mid',px:120},{id:'d',class:'door',heightM:2.05,layer:'bg',px:60}]).verdict,'OK');
  assert.equal(anchorVerdict([{id:'p',class:'human',heightM:3.5,layer:'mid',px:120},{id:'d',class:'door',heightM:2.05,layer:'bg',px:60}]).verdict,'ANCHOR_OFF_BAND');
  assert.equal(anchorVerdict([]).verdict,'NO_ANCHOR');});
test('ladder flat negative',()=>{
  assert.equal(ladderVerdict([10,3,0.9]).verdict,'OK');
  assert.equal(ladderVerdict([2,1.8,1.5]).verdict,'FLAT_SCALE');});
test('horizon ratio derived',()=>{
  // 眼高1.6,物高3.2=2x眼高:顶角+? 构造张角比=2
  const r=horizonRatio({topDeg:10,bottomDeg:-10,horizonDeg:0,declaredHeightM:3.2,eyeHeightM:1.6});
  assert.equal(r.verdict,'OK');
  assert.equal(horizonRatio({topDeg:10,bottomDeg:-10,horizonDeg:0,declaredHeightM:6,eyeHeightM:1.6}).verdict,'HORIZON_MISMATCH');});
test('perspective + motion froude',()=>{
  assert.equal(perspectiveRatio({distToSubjectM:50,bgDistM:60}).verdict,'COMPRESSED');
  assert.equal(perspectiveRatio({distToSubjectM:5,bgDistM:30}).verdict,'EXPANDED');
  assert.equal(motionScaleVerdict({lengthRatio:16,periodRatio:4}).verdict,'OK');
  assert.equal(motionScaleVerdict({lengthRatio:16,periodRatio:1}).verdict,'MOTION_SCALE_OFF');});
test('scalePlan',()=>{assert.equal(scalePlanVerdict({intent:'monumental',eyeHeightM:1.6,anchors:[{class:'human',heightM:1.75,layer:'fg',px:40},{class:'tree',heightM:8,layer:'bg',px:200}],ladder:[30,8,1.75],camera:{distToSubjectM:20,bgDistM:60}}).verdict,'PASS');});
test('water band+foam',()=>{
  assert.equal(bandQuantize(0.1,4).band,0);assert.equal(bandQuantize(0.9,4).band,3);
  assert.equal(foamLine(2,0).on,false);});
test('wet three states',()=>{
  assert.equal(wetState(0).state,'dry');assert.equal(wetState(0.9,0.9).state,'puddle');
  assert.equal(wetState(0.9,0.9).f0,0.02);assert.ok(wetState(0.5,0.9).darken<1);});
test('rain+cox-munk monotonic',()=>{
  assert.ok(rainRingDensity(1).rings>rainRingDensity(0.2).rings);
  assert.ok(coxMunkRoughness(14).alpha>coxMunkRoughness(3).alpha);});
test('water declare missing fails',()=>{
  assert.equal(waterDeclareVerdict({type:'pond'}).verdict,'FAIL');
  assert.equal(waterDeclareVerdict({type:'pond',style:'stylized',heightField:'gerstner',reflection:{sources:'sky',perturbCap:0.2},caustics:{level:2,syncWithWaves:true},foam:{sources:'shore',history:'decay'},interaction:'drop',camera:{waterline:'above'},flow:'none',rain:'off',sigma:0.4,glitter:'cox-munk'}).verdict,'PASS');});
test('oklch known values',()=>{
  const w=srgbToOklch(255,255,255);assert.ok(Math.abs(w.L-1)<0.01&&w.C<0.01);
  const r=srgbToOklch(255,0,0);assert.ok(r.h>20&&r.h<35);});
test('hue histogram dominant',()=>{
  const h=hueHistogram([{r:30,g:80,b:160,share:0.7},{r:240,g:240,b:240,share:0.3}]);
  assert.ok(h.topCluster>0.8);assert.ok(h.neutralShare>0.2);});
test('cvd white invariant + color-only fail',()=>{
  assert.deepEqual(cvdSimulate(255,255,255,'deutan'),[255,255,255]);
  assert.equal(cvdPairVerdict([255,0,0],[0,200,0]).verdict,'FAIL');
  assert.equal(cvdPairVerdict([20,60,220],[240,140,20],{redundant:'shape'}).verdict,'OK');});
test('reserved leak negative',()=>{
  const green=[{r:40,g:200,b:60,share:0.2}],none=[{r:200,g:200,b:200,share:1}];
  assert.equal(reservedVerdict([green,green],{hueBand:[120,160],releaseIdx:1}).verdict,'RESERVED_LEAK');
  assert.equal(reservedVerdict([none,green],{hueBand:[120,160],releaseIdx:1}).verdict,'OK');});
test('accent drift',()=>{
  assert.equal(accentDrift([{ev:0,h:30},{ev:4,h:38}]).verdict,'OK');
  assert.equal(accentDrift([{ev:0,h:30},{ev:6,h:60}]).verdict,'HUE_DRIFT');});
// --- 2026-12-22 深挖:比例极端/湿面连续/CVD/保留色环绕 ---
test('horizon exact tan formula tall-close object',()=>{
 // H=10m d=5m eye1.6:旧张角比 dev=0.306 误判,精确式 dev~0
 const e=1.6,H=10,d=5;
 const bottom=-Math.atan(e/d)*180/Math.PI,top=Math.atan((H-e)/d)*180/Math.PI;
 const r=horizonRatio({topDeg:top,bottomDeg:bottom,horizonDeg:0,declaredHeightM:H,eyeHeightM:e});
 assert.equal(r.verdict,'OK');assert.ok(r.dev<0.01);
 assert.equal(horizonRatio({topDeg:20,bottomDeg:5,horizonDeg:0,declaredHeightM:3,eyeHeightM:e}).verdict,'DEGENERATE');
 assert.equal(horizonRatio({topDeg:10,bottomDeg:-10,horizonDeg:0,declaredHeightM:3,eyeHeightM:0}).verdict,'DEGENERATE');});
test('anchor unknown class / missing px / exaggerated ledger',()=>{
 assert.equal(anchorVerdict([{class:'banana',heightM:100,layer:'fg',px:100},{class:'door',heightM:2.05,layer:'bg',px:60}]).verdict,'ANCHOR_OFF_BAND');
 assert.equal(anchorVerdict([{class:'human',heightM:1.75,layer:'fg'},{class:'door',heightM:2.05,layer:'bg'}]).verdict,'ANCHOR_UNMEASURED');
 const ex=anchorVerdict([{id:'giant',class:'human',heightM:50,layer:'fg',px:100,exaggerationDeclared:true},{class:'door',heightM:2.05,layer:'bg',px:60}]);
 assert.equal(ex.verdict,'OK');assert.deepEqual(ex.exaggerated,['giant']);});
test('ladder gap + invalid, perspective invalid',()=>{
 assert.equal(ladderVerdict([100,99,1]).verdict,'LADDER_GAP');
 assert.equal(ladderVerdict([Infinity,10,1]).verdict,'INVALID_SIZE');
 assert.equal(perspectiveRatio({distToSubjectM:10,bgDistM:5}).verdict,'INVALID');
 assert.equal(perspectiveRatio({distToSubjectM:10,bgDistM:28}).verdict,'NEUTRAL'); // spec档界3
 assert.equal(exaggerationFamily([{class:'door',factor:NaN},{class:'door',factor:1.2}]).verdict,'INCONSISTENT');
 assert.equal(motionScaleVerdict({lengthRatio:-4,periodRatio:2}).verdict,'INVALID');});
test('scalePlan gates intent/eye/ladder/camera',()=>{
 const ok={intent:'monumental',eyeHeightM:1.6,anchors:[{class:'human',heightM:1.75,layer:'fg',px:40},{class:'tree',heightM:8,layer:'bg',px:200}],ladder:[30,8,1.75],camera:{distToSubjectM:20,bgDistM:60}};
 assert.equal(scalePlanVerdict(ok).verdict,'PASS');
 assert.equal(scalePlanVerdict({...ok,intent:'banana'}).verdict,'NO_INTENT');
 assert.equal(scalePlanVerdict({...ok,eyeHeightM:undefined}).verdict,'NO_EYE_HEIGHT');
 assert.equal(scalePlanVerdict({...ok,ladder:[30,8]}).verdict,'FAIL');
 assert.equal(scalePlanVerdict({...ok,camera:{distToSubjectM:0,bgDistM:-1}}).verdict,'FAIL');
 assert.equal(scalePlanVerdict({...ok,intent:'forced-perspective'}).verdict,'NO_VIEWPOINT_LOCK');});
test('band value bounded at absorb=1, invalid bands throw',()=>{
 assert.deepEqual(bandQuantize(1,4),{band:3,value:0.875});
 assert.throws(()=>bandQuantize(0.5,0));assert.throws(()=>bandQuantize(NaN,4));
 assert.equal(foamLine(-1,0).reason,'dry');});
test('wet state numeric continuity across thresholds',()=>{
 for(const key of['darken','roughOut','normalFlatten']){
  let prev=wetState(0,0.9)[key],maxJump=0;
  for(let w=0.01;w<=1.0001;w+=0.01){const v=wetState(Math.min(w,1),0.9)[key];
   maxJump=Math.max(maxJump,Math.abs(v-prev));prev=v;}
  assert.ok(maxJump<0.05,`${key} maxJump ${maxJump} (old darken jump 0.343)`);}
 assert.equal(wetState(0.149,0.9).darken,1);
 assert.ok(wetState(0.35,0.9).darken<=0.21);
 assert.equal(wetState(0.5,0.9).f0<0.02,true);});
test('cox-munk components + aniso grows, no mirror at zero wind',()=>{
 const calm=coxMunkRoughness(0),breeze=coxMunkRoughness(14);
 assert.ok(calm.alpha>0,'intercept prevents mirror degeneracy');
 assert.ok(breeze.aniso>calm.aniso&&breeze.aniso<1.9);
 assert.ok(Math.abs(breeze.slopeVarTotal-(0.003+0.00508*14))<0.001);
 assert.throws(()=>coxMunkRoughness(NaN));assert.throws(()=>rainRingDensity(NaN));});
test('water declare full table, empty nested fails',()=>{
 assert.equal(waterDeclareVerdict({type:'pond',style:'banana',heightField:'x',reflection:{},caustics:{},foam:{}}).verdict,'FAIL');});
test('oklch achromatic hue zero + roundtrip + gamut clamp',()=>{
 assert.equal(srgbToOklch(255,255,255).h,0);assert.equal(srgbToOklch(128,128,128).h,0);
 for(const rgb of[[255,0,0],[30,80,160],[200,170,40],[12,34,56]]){
  const o=srgbToOklch(...rgb),back=oklchToSrgb(o.L,o.C,o.h);
  assert.ok(back.inGamut);
  assert.ok(back.rgb.every((v,i)=>Math.abs(v-rgb[i])<=1),`${rgb}->${back.rgb}`);}
 const out=oklchToSrgb(0.7,0.35,30);assert.equal(out.inGamut,false);
 const clamped=oklchGamutClamp(0.7,0.35,30);
 assert.ok(clamped.clamped&&clamped.inGamut&&clamped.C<0.35&&clamped.L===0.7&&clamped.h===30);});
test('hue histogram normalized shares + empty effHues',()=>{
 assert.equal(hueHistogram([]).effHues,0);
 const h=hueHistogram([{r:128,g:128,b:128,share:2},{r:255,g:0,b:0,share:2}]);
 assert.equal(h.neutralShare,0.5);assert.equal(h.chromaticShare,0.5);});
test('cvd oklab distance includes hue, redundant enum',()=>{
 const r=cvdPairVerdict([20,60,220],[240,140,20],{redundant:'shape'});
 assert.ok(r.dist.protan>0.3,`protan ${r.dist.protan} (old LC-only 0.171)`);
 assert.equal(cvdPairVerdict([255,0,0],[0,200,0],{redundant:'banana'}).verdict,'FAIL');
 assert.throws(()=>cvdSimulate(1,2,3,'banana'));
 for(const t of['protan','deutan','tritan'])
  assert.deepEqual(cvdSimulate(128,128,128,t),[128,128,128]);});
test('reserved wrap-around red band leak detected',()=>{
 const red=[{r:200,g:30,b:120,share:0.5},{r:200,g:200,b:200,share:0.5}]; // h=355.4 环绕带内
 const none=[{r:200,g:200,b:200,share:1}];
 assert.equal(reservedVerdict([red,red],{hueBand:[350,20],releaseIdx:1}).verdict,'RESERVED_LEAK');
 assert.equal(reservedVerdict([none,red],{hueBand:[350,20],releaseIdx:1}).verdict,'OK');});
test('accent drift skips low-C hue noise',()=>{
 assert.equal(accentDrift([{ev:0,h:30,C:0.01},{ev:4,h:200,C:0.01}]).verdict,'TOO_FEW');
 assert.equal(accentDrift([{ev:0,h:30,C:0.15},{ev:2,h:200,C:0.01},{ev:4,h:38,C:0.15}]).verdict,'OK');});
// --- 2026-12-22 打磨轮C:verdict不崩溃/Inf/保留色契约/负色度 ---
test('scale verdict 非数组/null条目/px Inf 不崩溃不假OK',()=>{
 assert.equal(anchorVerdict('x').verdict,'NO_ANCHOR');
 assert.equal(anchorVerdict([null,{class:'human',heightM:1.75,layer:'fg',px:100},
  {class:'door',heightM:2.05,layer:'bg',px:60}]).verdict,'ANCHOR_OFF_BAND');
 assert.equal(anchorVerdict([{class:'human',heightM:1.75,layer:'fg',px:Infinity},
  {class:'door',heightM:2.05,layer:'bg',px:60}]).verdict,'ANCHOR_UNMEASURED');
 assert.equal(ladderVerdict(123).verdict,'INVALID_SIZE');
 assert.equal(perspectiveRatio({distToSubjectM:10,bgDistM:Infinity}).verdict,'INVALID');
 assert.equal(horizonRatio({topDeg:170,bottomDeg:-10,horizonDeg:0,
  declaredHeightM:1.7,eyeHeightM:1.7}).verdict,'DEGENERATE');
 assert.equal(exaggerationFamily([]).verdict,'EMPTY');
 assert.equal(scalePlanVerdict(null).verdict,'NO_INTENT');});
test('water declare 真值冒充/Inf 不 PASS,负风速/负频抛错',()=>{
 const ok={type:'pond',style:'stylized',heightField:'gerstner',
  reflection:{sources:'sky',perturbCap:0.2},caustics:{level:2,syncWithWaves:true},
  foam:{sources:'shore',history:'decay'},interaction:'drop',
  camera:{waterline:'above'},flow:'none',rain:'off',sigma:0.4,glitter:'cox-munk'};
 assert.equal(waterDeclareVerdict(ok).verdict,'PASS');
 assert.equal(waterDeclareVerdict({...ok,type:1}).verdict,'FAIL');
 assert.equal(waterDeclareVerdict({...ok,sigma:Infinity}).verdict,'FAIL');
 assert.throws(()=>coxMunkRoughness(-3));
 assert.throws(()=>foamLine(0.3,0,{freq:-1}));});
test('oklch 负色度/L越界抛错,cvd 非法 rgb 判 FAIL 不抛',()=>{
 assert.throws(()=>oklchToSrgb(0.5,-0.1,30));
 assert.throws(()=>oklchGamutClamp(1.5,0.1,30));
 assert.equal(cvdPairVerdict([NaN,0,0],[0,0,255],{redundant:'shape'}).verdict,'FAIL');
 assert.deepEqual(cvdSimulate(9999,9999,9999,'deutan'),[255,255,255]);});
test('reserved releaseIdx 越界/负 share 判 DEGENERATE 不误判 leak',()=>{
 const red=[{r:200,g:30,b:120,share:0.5},{r:200,g:200,b:200,share:0.5}];
 const none=[{r:200,g:200,b:200,share:1}];
 assert.equal(reservedVerdict([none,red],{hueBand:[350,20],releaseIdx:99}).verdict,'DEGENERATE');
 assert.equal(reservedVerdict([none,red],{hueBand:[350,20],releaseIdx:-1}).verdict,'DEGENERATE');
 assert.equal(reservedVerdict([none,red],{hueBand:[NaN,20],releaseIdx:1}).verdict,'DEGENERATE');});
test('accent drift 基准取最低 ev 非数组首元',()=>{
 // 乱序:ev=-2 h=10 为基准,ev=2 h=100 漂移 90;旧版基准 h=100 同样 90,
 // 用三样本区分:基准10 时 maxDh=90,基准100 时 maxDh=90——改用非对称组
 const r=accentDrift([{ev:0,h:50,C:0.1},{ev:-2,h:10,C:0.1},{ev:2,h:55,C:0.1}]);
 assert.equal(r.maxDh,45);}); // 基准 h=10;旧版基准 h=50 读 40
