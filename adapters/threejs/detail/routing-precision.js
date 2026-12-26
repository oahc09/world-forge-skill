// detail/routing-precision @bound 路由精度:题材词打分→形式词/资产,置信与歧义显式
// 病灶:路由靠临场感觉,错形式词全程错。查表打分+置信度,低置信先测量不硬套。
// 数据表与spec/routing.md同源(改表同步两处,漂移风险标注)。纯函数,可node单测。
// 2026-12-26 底座线修复移植(台账§151/R81):英文词界匹配(build不再误认ui)、
// 中文跨度去重(雪山不重复计山)、assetClosure返回全路径。修复版源件
// detail/base-parallel-wiring(routeScoreFixed/assetClosureFixed)保留作对照。
export const ROUTES=[
  {id:'product',form:'棚拍lathe/圆角+灯卡',assets:['envmap-darkband','material-router','transparent-system'],
   keys:['产品','音箱','相机','手表','器物','product','camera','watch','speaker']},
  {id:'landscape',form:'高度场+坡面分光+雾',assets:['section-terrain','vegetation-system','skybox'],
   keys:['山','地形','雪山','沙漠','草原','mountain','desert','landscape']},
  {id:'water',form:'谱形波浪+泡沫+反射',assets:['water-system','reflector','caustics'],
   keys:['海','湖','池','河','瀑布','锦鲤','pond','ocean','waterfall','koi']},
  {id:'town',form:'建筑阵列+窗光+街道',assets:['building','timber-kit','emissive-ladder'],
   keys:['小镇','街道','城市','车站','房屋','town','station','city','street']},
  {id:'creature',form:'分件低模+步态相位',assets:['forms/person','forms/camel','feather-layer'],
   keys:['鹈鹕','骆驼','人物','动物','鸟','pelican','camel','animal','bird']},
  {id:'mechanical',form:'硬表面拼装+参数件',assets:['mechanical-system','material-router'],
   keys:['机械','齿轮','陀飞轮','猫头鹰','机器人','gear','tourbillon','owl','robot']},
  {id:'diorama',form:'浮岛块+剖面地层+toon',assets:['section-terrain','instance-gradient'],
   keys:['diorama','浮岛','低多边形','low-poly','微缩','樱花车站']},
  {id:'ui',form:'排印骨架+数据网格+hero',assets:['transparent-system','emissive-ladder'],
   keys:['落地页','erp','面板','dashboard','landing','ui']},
  {id:'night',form:'夜空幕帘+emissive阶梯',assets:['skybox','emissive-ladder','lighting'],
   keys:['夜','极光','星空','霓虹','night','aurora','neon']}];
// 资产名→包内全路径(相对 adapters/threejs/);路由表增删资产须同步此处,
// 单测逐件验磁盘存在,漏登当场 FAIL(裸名不可 import 的最后一公里)。
export const ASSET_PATHS={
  'envmap-darkband':'helpers/envmap-darkband.js','material-router':'materials/material-router.js',
  'transparent-system':'systems/transparent-system.js','section-terrain':'detail/section-terrain.js',
  'vegetation-system':'systems/vegetation-system.js','skybox':'systems/skybox.js',
  'water-system':'systems/water-system.js','reflector':'helpers/reflector.js',
  'caustics':'detail/caustics.js','building':'forms/building.js','timber-kit':'detail/timber-kit.js',
  'emissive-ladder':'helpers/emissive-ladder.js','forms/person':'forms/person.js',
  'forms/camel':'forms/camel.js','feather-layer':'detail/feather-layer.js',
  'mechanical-system':'systems/mechanical-system.js','instance-gradient':'detail/instance-gradient.js',
  'lighting':'systems/lighting.js'};
const isAsciiKey=k=>/^[\x00-\x7f]+$/.test(k);
// 单键命中跨度:英文前后非字母数字才算命中,中文子串
export function keySpans(text,key){
  const t=String(text).toLowerCase(),k=key.toLowerCase(),spans=[];let from=0;
  for(;;){const i=t.indexOf(k,from);if(i<0)break;
    const before=i>0?t[i-1]:'',after=t[i+k.length]??'';
    if(!isAsciiKey(k)||(!/[a-z0-9]/.test(before)&&!/[a-z0-9]/.test(after)))spans.push([i,i+k.length]);
    from=i+1;}
  return spans;}
// 打分:每路由长键优先占用跨度,重叠不重复计数;置信=第一名份额,歧义=前二差比<0.15
export function routeScore(text){
  const rows=ROUTES.map(r=>{
    const cand=[];
    for(const k of r.keys)for(const sp of keySpans(text,k))cand.push({k,sp});
    cand.sort((a,b)=>(b.sp[1]-b.sp[0])-(a.sp[1]-a.sp[0])||a.sp[0]-b.sp[0]);
    const taken=[],used=new Set();
    for(const c of cand){if(used.has(c.k))continue;
      if(taken.some(([a,b])=>c.sp[0]<b&&a<c.sp[1]))continue;
      taken.push(c.sp);used.add(c.k);}
    return{id:r.id,form:r.form,assets:r.assets,hits:used.size,keys:[...used]};})
    .filter(r=>r.hits>0).sort((a,b)=>b.hits-a.hits);
  if(!rows.length)return{routes:[],confidence:0,verdict:'NO_ROUTE_MEASURE_FIRST'};
  const total=rows.reduce((s,r)=>s+r.hits,0);
  const confidence=+(rows[0].hits/total).toFixed(3);
  const ambiguous=rows.length>1&&(rows[0].hits-rows[1].hits)/total<0.15;
  return{routes:rows,confidence,ambiguous,
    verdict:ambiguous?'AMBIGUOUS_DECLARE_BOTH':confidence>=0.5?'CONFIDENT':'WEAK_NEAREST_NEIGHBOR'};}
// 资产闭包:去重、主路由在前,返回全路径;未登记显式 MISSING: 不猜
export function assetClosure(routeResult){
  const seen=new Set(),out=[];
  for(const r of routeResult.routes)for(const a of r.assets)
    if(!seen.has(a)){seen.add(a);out.push(ASSET_PATHS[a]??('MISSING:'+a));}
  return out;}
