// composition-balance + conical-mass 单测: node tests/composition-conical.test.mjs
import{visualWeight,balanceAudit,asymmetryPlan,pixelBalance}
  from'../adapters/threejs/detail/composition-balance.js';
import{conicalPlan,conicalRadius,conicalAudit,gullyAt,apexCenter,
  conicalSurface,conicalSurfaceAudit,shapeLanguageAudit}
  from'../adapters/threejs/forms/conical-mass.js';
let pass=0,fail=0;
const ok=(n,c)=>{c?pass++:(fail++,console.log('FAIL',n));};

// 视觉重量:小而艳可压大而灰
ok('weight saturation multiplier',
  visualWeight({area:.02,saturation:1,contrast:.8})
  >visualWeight({area:.06,saturation:.05,contrast:.1}));
ok('weight zero area',visualWeight({area:0,saturation:1})===0);

// 平衡审计正/负对照
const balanced=balanceAudit([
  {x:.70,y:.62,area:.03,saturation:.95,contrast:.8,detail:.5,role:'hero'},
  {x:.24,y:.34,area:.16,saturation:.25,contrast:.35,detail:.4,role:'counter'},
  {x:.45,y:.80,area:.10,saturation:.15,contrast:.2,role:'support'}]);
ok('balanced asymmetry',balanced.verdict==='BALANCED_ASYMMETRY');
const lopsided=balanceAudit([
  {x:.72,y:.62,area:.04,saturation:.95,contrast:.8,role:'hero'},
  {x:.30,y:.70,area:.02,saturation:.1,contrast:.1,role:'support'}]);
ok('lopsided no counter',lopsided.verdict==='LOPSIDED');
const centered=balanceAudit([
  {x:.50,y:.55,area:.05,saturation:.9,contrast:.8,role:'hero'},
  {x:.20,y:.35,area:.12,saturation:.2,contrast:.3,role:'counter'},
  {x:.80,y:.35,area:.12,saturation:.2,contrast:.3,role:'counter'}]);
ok('centered static',centered.verdict==='CENTERED_STATIC');
const dominates=balanceAudit([
  {x:.70,y:.62,area:.02,saturation:.8,contrast:.6,role:'hero'},
  {x:.22,y:.32,area:.30,saturation:.6,contrast:.7,detail:.6,role:'counter'}]);
ok('counter dominates',dominates.verdict==='COUNTER_DOMINATES');
ok('empty audit',balanceAudit([]).verdict==='EMPTY');

// 迁移计划:镜像只翻侧,重量带不变
const pR=asymmetryPlan({heroSide:1,heroWeight:2,heroY:.62});
const pL=asymmetryPlan({heroSide:-1,heroWeight:2,heroY:.62});
ok('mirror counter zone',pR.counterZone.x<.5&&pL.counterZone.x>.5
  &&Math.abs(pR.counterZone.x+pL.counterZone.x-1)<1e-9);
ok('mirror weight band same',
  JSON.stringify(pR.counterWeightBand)===JSON.stringify(pL.counterWeightBand));
ok('layer gap planned',Math.abs(pR.counterZone.y-.62)>=.12);
ok('lead direction flips',pR.leadDirection!==pL.leadDirection);

// 像素平衡:左艳右灰 vs 全场均匀
const W=64,H=48,data=new Uint8ClampedArray(W*H*4);
for(let y=0;y<H;y++)for(let x=0;x<W;x++){const i=(y*W+x)*4;
  if(x<W/3){data[i]=230;data[i+1]=60;data[i+2]=20;}
  else{data[i]=data[i+1]=data[i+2]=150;}data[i+3]=255;}
ok('pixel left heavy',pixelBalance(data,W,H).cx<.46);
const uni=new Uint8ClampedArray(W*H*4).fill(150);
ok('pixel uniform balanced',pixelBalance(uni,W,H).verdict==='BALANCED');

// 锥形团块:计划/半径/审计
for(const variant of['volcano','haystack','spire','mound']){
  const plan=conicalPlan({variant,seed:7});
  const a=conicalAudit(plan);
  ok(variant+' broken cone',a.verdict==='BROKEN_CONE');
  ok(variant+' straight below cone',a.straightRatio<a.coneStraightRatio*.88&&a.coneDev>.035);
  ok(variant+' radius variance',a.radiusCV>.05);
}
ok('plan deterministic',
  JSON.stringify(conicalPlan({seed:5}))===JSON.stringify(conicalPlan({seed:5})));
ok('apex offset nonzero',conicalPlan({seed:3}).apexOff>=.06);
const plan=conicalPlan({seed:11,height:14,radius:13});
ok('radius foot>mid>top',
  conicalRadius(plan,.02,0)>conicalRadius(plan,.5,0)
  &&conicalRadius(plan,.5,0)>conicalRadius(plan,.97,0));
ok('radius azimuth varies',
  Math.abs(conicalRadius(plan,.45,0)-conicalRadius(plan,.45,2.2))
  >plan.radius*.04);
ok('gully carves',(()=>{const gu=plan.gullies[0];
  return gullyAt(plan,gu.az,.45)>gullyAt(plan,gu.az+2.5,.45);})());
ok('apex center grows',Math.hypot(...apexCenter(plan,1))
  >Math.hypot(...apexCenter(plan,.3)));
ok('skirt flares foot',conicalRadius(plan,0,1)>conicalRadius(plan,.22,1));

// 表面着色同源:沟心更暗/分带交替/雪舌沿沟下延/审计判同源
for(const variant of['volcano','haystack','spire','mound']){
  const sa=conicalSurfaceAudit(conicalPlan({variant,seed:7}));
  ok(variant+' surface homologous',sa.verdict==='SURFACE_HOMOLOGOUS');
  ok(variant+' gully shade corr',sa.gullyShadeCorr<-.30&&sa.shadeStd>.07);
}
ok('gully center darker',(()=>{const gu=plan.gullies[0];
  return conicalSurface(plan,gu.az,.45).shade
    <conicalSurface(plan,gu.az+2.5,.45).shade;})());
ok('strata bands alternate',(()=>{const tones=new Set();
  for(let j=0;j<=40;j++)tones.add(conicalSurface(plan,1.1,j/40).bandTone);
  return tones.size===2;})());
ok('snow tongue down gully',(()=>{const gu=plan.gullies[0];
  return conicalSurface(plan,gu.az,.76,{snowline:.78}).snowK
    >conicalSurface(plan,gu.az+2.5,.76,{snowline:.78}).snowK;})());
ok('apex hook recovered',
  Math.hypot(...apexCenter(plan,1))<Math.hypot(...apexCenter(plan,.8)));
// 形体语言去重:三角套三角负对照 vs 去重正例
const soup=shapeLanguageAudit([
  {kind:'volcano',area:.16},{kind:'tent',area:.03},
  {kind:'haystack',area:.05},{kind:'fire',area:.01},
  {kind:'pine',area:.04}]);
ok('triangle soup caught',soup.verdict==='TRIANGLE_SOUP'&&soup.conicalCount===5);
const dedup=shapeLanguageAudit([
  {kind:'volcano',area:.14},{kind:'windmill',area:.05},
  {kind:'terrace',area:.18},{kind:'barn',area:.04},
  {kind:'bridge',area:.03}]);
ok('deduped scene passes',dedup.verdict==='DEDUPED'
  &&dedup.counterFamilies.length>=2);
const heavy=shapeLanguageAudit([
  {kind:'volcano',area:.06},{kind:'tent',area:.01},
  {kind:'haystack',area:.02},{kind:'terrace',area:.30}]);
ok('conical heavy flagged',heavy.verdict==='CONICAL_HEAVY'
  &&heavy.suggestions.length>0);
ok('empty shape audit',shapeLanguageAudit([]).verdict==='EMPTY');
console.log(`composition-conical: ${pass} pass, ${fail} fail`);
process.exit(fail?1:0);
