// detail/routing-precision @bound 路由精度:题材词打分→形式词/资产,置信与歧义显式
// 病灶:路由靠临场感觉,错形式词全程错。查表打分+置信度,低置信先测量不硬套。
// 数据表与spec/routing.md同源(改表同步两处,漂移风险标注)。纯函数,可node单测。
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
// 打分:命中词数/总词数归一,标题词权重2;返回排序+置信(第一名份额)与歧义(前二差<0.15)
export function routeScore(text){
  const t=String(text).toLowerCase();
  const rows=ROUTES.map(r=>{
    let hits=0;for(const k of r.keys)if(t.includes(k.toLowerCase()))hits++;
    return{id:r.id,form:r.form,assets:r.assets,hits};}).filter(r=>r.hits>0)
    .sort((a,b)=>b.hits-a.hits);
  if(!rows.length)return{routes:[],confidence:0,verdict:'NO_ROUTE_MEASURE_FIRST'};
  const total=rows.reduce((s,r)=>s+r.hits,0);
  const confidence=+(rows[0].hits/total).toFixed(3);
  const ambiguous=rows.length>1&&(rows[0].hits-rows[1].hits)/total<0.15;
  return{routes:rows,confidence,ambiguous,
    verdict:ambiguous?'AMBIGUOUS_DECLARE_BOTH':confidence>=0.5?'CONFIDENT':'WEAK_NEAREST_NEIGHBOR'};}
// 资产闭包:多路由合并资产去重,顺序=路由名次(主形式资产在前)
export function assetClosure(routeResult){
  const seen=new Set(),out=[];
  for(const r of routeResult.routes)for(const a of r.assets)
    if(!seen.has(a)){seen.add(a);out.push(a);}
  return out;}
