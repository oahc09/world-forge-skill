// detail/pipeline-contracts @bound 管线契约四核:坐标系/拼接板/双门/镜头元数据
// 病灶:六技能框架对照真缺口——坐标系靠记忆、诊断帧散图无板账、
// 优化只看帧时不看画质、多镜头交接字段无机械核对。纯函数,可node单测。
// spec/pipeline-contracts.md。阈值均为起始带(tuned),逐项目标定回写。
// 输入纪律(2026-12-22 深挖):数值核域外/NaN 抛 Error;verdict 核不抛错,
// 收集 issues 判 FAIL/PARTIAL,绝不因类型错位崩溃或假 PASS。
const fin=(v,n)=>{if(!Number.isFinite(v))throw new Error(`pipeline-contracts: ${n} 须有限数`);return v;};

// ---- 1. 坐标系契约:基行列式定手性,转换须声明绕序翻转 ----
const det3=m=>m[0]*(m[4]*m[8]-m[5]*m[7])-m[1]*(m[3]*m[8]-m[5]*m[6])+m[2]*(m[3]*m[7]-m[4]*m[6]);
// basis:行主序3x3,列=目标系三轴在源系的像。det<0 镜像,三角绕序必翻。
// 深挖升级:退化判据改归一化体积 |det|/(|c0||c1||c2|)(轴间正弦积)——旧版只看
// det 符号,均匀缩放 1e-4 的健康基 det=1e-12 与真奇异不可分;剪切基 det=1
// 旧版报 preserve 看不见形变,现附 axisCosMax(轴间最大|cos|,0=正交)与 axisScales。
// flipNormals 语义澄清:指法线须走逆转置(镜像下与绕序翻转配套),不是额外取负——
// 额外取负是双重翻转 bug;normalTransform 字段明示路线。
export function coordConversion(basis){
  if(!Array.isArray(basis)||basis.length!==9||basis.some(v=>!Number.isFinite(v)))
    throw new Error('pipeline-contracts: basis 须有限[9]');
  const cols=[0,1,2].map(j=>[basis[j],basis[3+j],basis[6+j]]);
  const axisScales=cols.map(c=>Math.hypot(...c));
  // 先归一列再算 det/cos:极端均匀缩放(1e±200)旧版 det 溢出 Inf/下溢 0,
  // 1e-200 健康基误报 mirror、axisCosMax 读 NaN。归一后手性/退化与尺度无关;
  // det/scale 由几何均值回算,det 本身溢出时为 ±Infinity(真值超双精度,明示不冒充)。
  const unit=cols.map((c,j)=>axisScales[j]?c.map(v=>v/axisScales[j]):[0,0,0]);
  const unitBasis=[unit[0][0],unit[1][0],unit[2][0],unit[0][1],unit[1][1],unit[2][1],
    unit[0][2],unit[1][2],unit[2][2]];
  const signedNorm=det3(unitBasis),normVol=Math.abs(signedNorm);
  const geoMean=Math.exp(axisScales.reduce((a,v)=>a+Math.log(v||1),0)/3);
  const d=axisScales.some(v=>v===0)?0:signedNorm*geoMean**3;
  let axisCosMax=0;
  for(const[i,j]of[[0,1],[0,2],[1,2]]){
    if(axisScales[i]&&axisScales[j]){
      const cos=Math.abs(unit[i].reduce((a,v,k)=>a+v*unit[j][k],0));
      axisCosMax=Math.max(axisCosMax,cos);}}
  const degenerate=normVol<1e-9;
  return{det:+d.toPrecision(6),
    handedness:degenerate?'degenerate':signedNorm>0?'preserve':'mirror',
    flipWinding:!degenerate&&signedNorm<0,flipNormals:!degenerate&&signedNorm<0,
    normalTransform:'inverse-transpose',
    scale:+(geoMean*Math.cbrt(normVol)).toPrecision(6),
    axisScales:axisScales.map(s=>+s.toPrecision(6)),
    axisCosMax:+axisCosMax.toFixed(6),normalizedDet:+normVol.toPrecision(6)};}
// declare审计:up/handedness/unit/version四项缺一FAIL;镜像转换未声明翻绕序FAIL
const UP_KINDS=['X','Y','Z','-X','-Y','-Z'];
export function coordDeclareVerdict(d={}){
  const issues=[];
  for(const k of['up','handedness','unitMeters','engineVersion'])
    if(d[k]==null||d[k]==='')issues.push(`missing:${k}`);
  if(d.up!=null&&d.up!==''&&!UP_KINDS.includes(d.up))issues.push(`up-invalid:${d.up}`);
  if(d.handedness!=null&&d.handedness!==''&&!['left','right'].includes(d.handedness))
    issues.push(`handedness-invalid:${d.handedness}`);
  if(d.engineVersion!=null&&d.engineVersion!==''&&typeof d.engineVersion!=='string')
    issues.push('engineVersion-not-string');
  if(d.unitMeters!=null&&!(Number.isFinite(d.unitMeters)&&d.unitMeters>0))issues.push('unitMeters<=0');
  if(d.conversionBasis){
    let c=null;
    try{c=coordConversion(d.conversionBasis);}catch{issues.push('basis-invalid');}
    if(c){
      if(c.handedness==='degenerate')issues.push('basis-degenerate');
      if(c.flipWinding&&d.flipWindingDeclared!==true)issues.push('mirror-without-winding-flip');
      // 尺度与unitMeters不一致:转换自带缩放又声明单位,双重缩放病灶
      if(Math.abs(c.scale-1)>1e-6&&d.unitMeters!=null&&d.scaleDeclared!==true)
        issues.push('basis-scale-undeclared');}}
  return{verdict:issues.length?'FAIL':'PASS',issues};}

// ---- 2. 拼接板:诊断十模式/关键帧板布局与完整性账 ----
// planBoard:近方形网格,格序固定行主序;缺帧占位不塌缩(位置即语义)
export function planBoard(items,{cols=null,cellW=320,cellH=200,labelH=18}={}){
  if(!Array.isArray(items))throw new Error('pipeline-contracts: items 须数组');
  for(const[n,v]of[['cellW',cellW],['cellH',cellH]]){fin(v,n);if(!(v>0))throw new Error(`pipeline-contracts: ${n} 须>0`);}
  fin(labelH,'labelH');if(labelH<0)throw new Error('pipeline-contracts: labelH 须>=0');
  if(cols!=null&&(!Number.isInteger(cols)||cols<1))
    throw new Error('pipeline-contracts: cols 须正整数');
  const n=items.length;if(!n)return{cols:0,rows:0,width:0,height:0,cells:[]};
  const c=cols||Math.ceil(Math.sqrt(n*cellW/cellH));
  const rows=Math.ceil(n/c);
  if(!Number.isFinite(c*cellW)||!Number.isFinite(rows*(cellH+labelH)))
    throw new Error('pipeline-contracts: 板尺寸溢出(cols/cell 过大)');
  return{cols:c,rows,width:c*cellW,height:rows*(cellH+labelH),
    cells:items.map((id,i)=>({id,col:i%c,row:Math.floor(i/c),
      x:(i%c)*cellW,y:Math.floor(i/c)*(cellH+labelH),w:cellW,h:cellH}))};}
// 完整性:required缺失/重复/未知逐项列;缺帧有声明降PARTIAL,无声明FAIL。
// 深挖:未知帧旧版只列名不影响 verdict(拼错名的帧冒充齐全 PASS),现判 FAIL;
// required 自身重复是契约本身写错,同判 FAIL。
export function boardVerdict(required,present,{declaredMissing=[]}={}){
  if(!Array.isArray(required)||!Array.isArray(present))
    return{verdict:'FAIL',missing:[],dup:[],unknown:[],coverage:0,issues:['not-array']};
  const seen=new Map();for(const p of present)seen.set(p,(seen.get(p)||0)+1);
  const reqSeen=new Map();for(const r of required)reqSeen.set(r,(reqSeen.get(r)||0)+1);
  const dupRequired=[...reqSeen].filter(([,v])=>v>1).map(([k])=>k);
  const missing=required.filter(r=>!seen.has(r));
  const dup=[...seen].filter(([,v])=>v>1).map(([k])=>k);
  const unknown=present.filter(p=>!required.includes(p));
  const undeclared=missing.filter(m=>!declaredMissing.includes(m));
  // required 空表旧版真空 PASS(coverage=1):无契约≠齐全
  const verdict=(!required.length||dup.length||dupRequired.length||unknown.length||undeclared.length)?'FAIL'
    :missing.length?'PARTIAL':'PASS';
  return{verdict,missing,dup,dupRequired,unknown,
    coverage:+(1-missing.length/Math.max(1,required.length)).toFixed(3)};}
// 关键帧时间覆盖:板帧时刻须覆盖[0,dur]且最大间隔<=maxGap(防只拼头尾)。
// 时刻越界/NaN 旧版可假PASS([-1,5,11] dur10 判PASS),现逐项 issues 判 FAIL。
export function keyframeCoverage(times,dur,maxGap){
  const issues=[];
  if(!Array.isArray(times)||!times.length)issues.push('empty');
  if(!(Number.isFinite(dur)&&dur>0))issues.push('dur-invalid');
  if(!(Number.isFinite(maxGap)&&maxGap>0))issues.push('maxGap-invalid');
  const t=Array.isArray(times)?[...times]:[];
  if(t.some(v=>!Number.isFinite(v)))issues.push('time-nonfinite');
  else if(Number.isFinite(dur)&&t.some(v=>v<0||v>dur))issues.push('time-out-of-range');
  if(issues.length)return{verdict:'FAIL',maxGapSeen:null,issues};
  t.sort((a,b)=>a-b);
  const gaps=[t[0],...t.slice(1).map((v,i)=>v-t[i]),dur-t[t.length-1]];
  const mg=Math.max(...gaps);
  return{verdict:mg<=maxGap?'PASS':'FAIL',maxGapSeen:+mg.toFixed(3),
    headGap:+t[0].toFixed(3),tailGap:+(dur-t[t.length-1]).toFixed(3),issues:[]};}
// ---- 3. 画质+帧时双门:优化须两门同过,快而坏/好而慢都FAIL ----
// 输入域:同长非空、值域[0,1](L=1 前提;HDR 线性值须先归一,旧版异长静默截断
// 可把 5 像素对 1 像素判 SSIM=1/PSNR=Inf,NaN 产 NaN 混过双门)。
const checkPair=(a,b)=>{
  if(!a||!b||typeof a.length!=='number'||a.length!==b.length||!a.length)
    throw new Error('pipeline-contracts: 两图须等长非空');
  for(let i=0;i<a.length;i++)
    if(!Number.isFinite(a[i])||!Number.isFinite(b[i])||a[i]<0||a[i]>1||b[i]<0||b[i]>1)
      throw new Error('pipeline-contracts: 像素须有限∈[0,1](先归一)');};
const ssimCore=(ma,mb,va,vb,cov)=>{
  const C1=0.01**2,C2=0.03**2;
  return((2*ma*mb+C1)*(2*cov+C2))/((ma*ma+mb*mb+C1)*(va+vb+C2));};
// SSIM全局版(单窗):同图=1;常数图退化由C1/C2稳住。对局部伪影不敏感,见窗版。
export function ssim(a,b){
  checkPair(a,b);const n=a.length;
  let ma=0,mb=0;for(let i=0;i<n;i++){ma+=a[i];mb+=b[i];}ma/=n;mb/=n;
  let va=0,vb=0,cov=0;
  for(let i=0;i<n;i++){const da=a[i]-ma,db=b[i]-mb;va+=da*da;vb+=db*db;cov+=da*db;}
  return +ssimCore(ma,mb,va/n,vb/n,cov/n).toFixed(6);}
// SSIM局部窗版(2026-12-22 升级原 PARTIAL「局部窗版待标定」):box 窗滑动均值
// (积分图 O(n)),逐窗 SSIM 取均值并附 min 窗——局部伪影在全局版被稀释,
// min 窗把它暴露。box 窗非高斯窗,win 为 tuned 起始带,阈值仍须逐项目标定。
export function ssimWindowed(a,b,width,{win=8}={}){
  checkPair(a,b);
  if(!Number.isInteger(width)||width<1||a.length%width)
    throw new Error('pipeline-contracts: width 须整除像素数');
  if(!Number.isInteger(win)||win<2)throw new Error('pipeline-contracts: win 须整数>=2');
  const h=a.length/width,w=Math.min(win,width),hh=Math.min(win,h);
  const integral=src=>{const I=new Float64Array((width+1)*(h+1));
    for(let y=0;y<h;y++){let row=0;for(let x=0;x<width;x++){row+=src[y*width+x];
      I[(y+1)*(width+1)+x+1]=I[y*(width+1)+x+1]+row;}}return I;};
  const box=(I,x,y)=>I[(y+hh)*(width+1)+x+w]-I[y*(width+1)+x+w]
    -I[(y+hh)*(width+1)+x]+I[y*(width+1)+x];
  const Ia=integral(a),Ib=integral(b);
  const Iaa=integral(Array.from(a,v=>v*v)),Ibb=integral(Array.from(b,v=>v*v));
  const Iab=integral(Array.from(a,(v,i)=>v*b[i]));
  const area=w*hh;let sum=0,min=Infinity,count=0;
  for(let y=0;y+hh<=h;y++)for(let x=0;x+w<=width;x++){
    const ma=box(Ia,x,y)/area,mb=box(Ib,x,y)/area;
    const va=Math.max(0,box(Iaa,x,y)/area-ma*ma);
    const vb=Math.max(0,box(Ibb,x,y)/area-mb*mb);
    const cov=box(Iab,x,y)/area-ma*mb;
    const s=ssimCore(ma,mb,va,vb,cov);
    sum+=s;if(s<min)min=s;count++;}
  // win>图尺寸时实际窗被钳到图大小,winEffective 明示,防把全局值冒充局部窗
  return{mean:+(sum/count).toFixed(6),min:+min.toFixed(6),windows:count,win,
    winEffective:[w,hh]};}
export function psnrOf(a,b){
  checkPair(a,b);const n=a.length;
  let mse=0;for(let i=0;i<n;i++)mse+=(a[i]-b[i])**2;mse/=n;
  return mse===0?Infinity:+(10*Math.log10(1/mse)).toFixed(3);}
// 双门:quality{ssim,psnr}与perf{frameMs}对靶;任一缺测PARTIAL不假PASS。
// 域外值(ssim>1/frameMs<0/NaN)判 FAIL 非 PASS;阈值本身非法同 FAIL。
export function dualGateVerdict({ssim:s=null,psnr:p=null,frameMs=null}={},
  {ssimMin=0.95,psnrMin=30,frameMsMax=16.7}={}){
  const rows=[];
  const q=(v,min,name,valid)=>rows.push({name,value:v,target:min,
    state:v==null?'UNMEASURED':!valid||!(min>0)?'FAIL':v>=min?'PASS':'FAIL'});
  q(s,ssimMin,'ssim',Number.isFinite(s)&&s>=-1&&s<=1);
  q(p,psnrMin,'psnr',typeof p==='number'&&!Number.isNaN(p)&&p>=0);
  rows.push({name:'frameMs',value:frameMs,target:frameMsMax,
    state:frameMs==null?'UNMEASURED'
      :!(Number.isFinite(frameMs)&&frameMs>=0&&frameMsMax>0)?'FAIL'
      :frameMs<=frameMsMax?'PASS':'FAIL'});
  const verdict=rows.some(r=>r.state==='FAIL')?'FAIL'
    :rows.some(r=>r.state==='UNMEASURED')?'PARTIAL':'PASS';
  return{verdict,rows};}
// 瓶颈决策树起始版:信号→归类;无信号UNKNOWN不猜(真profiler数据为准)。
// util/occupancy 须∈[0,1],域外信号判 unknown 并列 invalid,不拿坏数据归类。
export function bottleneckClass({aluUtil=null,bwUtil=null,regSpill=false,occupancy=null}={}){
  const invalid=[];
  for(const[n,v]of[['aluUtil',aluUtil],['bwUtil',bwUtil],['occupancy',occupancy]])
    if(v!=null&&!(Number.isFinite(v)&&v>=0&&v<=1))invalid.push(n);
  if(typeof regSpill!=='boolean')invalid.push('regSpill'); // 'yes' 等真值串旧版直接归类
  if(invalid.length)return{class:'unknown',next:'util信号域外,先核对抓帧口径',invalid};
  if(regSpill||(occupancy!=null&&occupancy<0.35))return{class:'register-pressure',next:'减临时量/拆pass/降精度'};
  if(aluUtil!=null&&bwUtil!=null){
    if(aluUtil>0.85&&bwUtil<0.6)return{class:'alu-bound',next:'减指令/查超越函数/半精度'};
    if(bwUtil>0.85&&aluUtil<0.6)return{class:'bandwidth-bound',next:'压缩格式/减RT往返/tile内融合'};
    if(aluUtil>0.85&&bwUtil>0.85)return{class:'both-bound',next:'降分辨率或减pass,单点优化无效'};}
  return{class:'unknown',next:'先抓帧拿util信号,不凭感觉优化'};}

// ---- 4. 镜头/资产元数据契约:多镜头交接字段机械核对 ----
const SHOT_REQUIRED=['id','durationSec','camera','origin','unitMeters','seed'];
export function shotContractVerdict(shots=[]){
  const issues=[];
  if(!Array.isArray(shots)||!shots.length)issues.push('no-shots');
  const ids=new Set();let unit=null,origin=null,total=0;
  for(const s of Array.isArray(shots)?shots:[]){
    if(!s||typeof s!=='object'){issues.push('?:not-object');continue;}
    for(const k of SHOT_REQUIRED)if(s[k]==null||s[k]==='')issues.push(`${s.id||'?'}:missing:${k}`);
    if(s.id!=null&&s.id!==''){if(ids.has(s.id))issues.push(`dup-id:${s.id}`);ids.add(s.id);}
    // 类型收紧:duration 字符串旧版在 reduce 拼接后 .toFixed 崩溃;unit 负值旧版
    // 一致即 PASS;origin 须有限[3](字符串与数组同值旧版误判漂移/或漏判)。
    if(s.durationSec!=null){
      if(!(Number.isFinite(s.durationSec)&&s.durationSec>0))issues.push(`${s.id}:duration<=0`);
      else total+=s.durationSec;}
    if(s.camera!=null&&!(typeof s.camera==='object'
      &&Number.isFinite(s.camera.fovDeg)&&s.camera.fovDeg>0&&s.camera.fovDeg<180))
      issues.push(`${s.id}:fov-invalid`); // fovDeg:'50' 字符串旧版靠强制转换 PASS
    if(s.unitMeters!=null&&!(Number.isFinite(s.unitMeters)&&s.unitMeters>0))
      issues.push(`${s.id}:unit-invalid`);
    if(s.origin!=null&&!(Array.isArray(s.origin)&&s.origin.length===3
      &&s.origin.every(v=>Number.isFinite(v))))issues.push(`${s.id}:origin-invalid`);
    if(s.seed!=null&&!(Number.isFinite(s.seed)||(typeof s.seed==='string'&&s.seed)))
      issues.push(`${s.id}:seed-invalid`);
    // 跨镜头一致性:单位/原点漂移=合片风格与尺度漂移的机械前兆
    if(Number.isFinite(s.unitMeters)&&s.unitMeters>0){if(unit==null)unit=s.unitMeters;
      else if(s.unitMeters!==unit)issues.push(`${s.id}:unit-drift`);}
    if(Array.isArray(s.origin)&&s.origin.length===3){const o=JSON.stringify(s.origin);
      if(origin==null)origin=o;else if(o!==origin&&s.originDeclared!==true)
        issues.push(`${s.id}:origin-drift-undeclared`);}}
  return{verdict:issues.length?'FAIL':'PASS',issues,
    shots:Array.isArray(shots)?shots.length:0,totalSec:+total.toFixed(3)};}
// 音画对齐账:镜头时长和与音轨差>1帧(1/fps)FAIL。fps<=0 旧版容差 Inf 恒 PASS。
export function avSyncVerdict(shots,audioSec,fps=24){
  if(!Array.isArray(shots)||!shots.length // 空镜头表+0 音轨旧版真空 PASS
    ||shots.some(s=>!(Number.isFinite(s?.durationSec)&&s.durationSec>0))
    ||!(Number.isFinite(audioSec)&&audioSec>=0)||!(Number.isFinite(fps)&&fps>0))
    return{verdict:'FAIL',driftSec:null,driftFrames:null,issues:['invalid-input']};
  const total=shots.reduce((a,s)=>a+s.durationSec,0);
  const drift=+(total-audioSec).toFixed(4);
  return{verdict:Math.abs(drift)<=1/fps?'PASS':'FAIL',driftSec:drift,
    driftFrames:+(drift*fps).toFixed(2)};}
