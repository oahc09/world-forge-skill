// detail/audit-gate @bound 审计门聚合:分母冻结/PARTIAL语义/负对照/不平均掩盖
// 病灶:空指标PASS缩分母、平均分掩盖地板维、门无负对照=摆设。审计是聚合纪律不是单门。
// 纯函数,可node单测。check={name,status:PASS|WARN|FAIL|SKIP,value?}
export function aggregateGate(checks,{required=[]}={}){
  const names=new Set(checks.map(c=>c.name));
  const missing=required.filter(r=>!names.has(r));
  const fails=checks.filter(c=>c.status==='FAIL');
  const skips=checks.filter(c=>c.status==='SKIP');
  const warns=checks.filter(c=>c.status==='WARN');
  // 分母冻结:required缺席或SKIP=>PARTIAL,禁止以已查项冒充全查
  const verdict=fails.length?'FAIL':(missing.length||skips.length)?'PARTIAL':warns.length?'PASS_WITH_WARN':'PASS';
  return{verdict,total:checks.length,passed:checks.filter(c=>c.status==='PASS').length,
    fails:fails.map(c=>c.name),skips:skips.map(c=>c.name),missing,
    denominator:required.length||checks.length};}
// 负对照:门必须对已知坏样本FAIL、对已知好样本PASS,否则门无效(校准失效)
export function negativeControl(gateFn,badSample,goodSample){
  const bad=gateFn(badSample),good=gateFn(goodSample);
  const badStatus=bad.verdict||bad.status,goodStatus=good.verdict||good.status;
  return{bad:badStatus,good:goodStatus,
    verdict:badStatus==='FAIL'&&goodStatus!=='FAIL'?'GATE_VALID':'GATE_INVALID'};}
// 维度地板:五维评分取最低维判polished,平均只作参考(全维达线才算达线)
export function dimensionFloor(scores,{floor=4.5}={}){ // scores:{hook,composition,...}
  const vals=Object.entries(scores);
  const [minName,minVal]=vals.reduce((a,b)=>b[1]<a[1]?b:a);
  const mean=vals.reduce((s,[,v])=>s+v,0)/vals.length;
  return{mean:+mean.toFixed(3),floorDim:minName,floorValue:minVal,
    verdict:minVal>=floor?'POLISHED':'BELOW_FLOOR'};}
// 声明完整性:每条数值声明须带测量方法+样本量,缺一记UNVERIFIED不许写PASS
export function claimCheck(claims){ // claims:[{text,value,method,n}]
  const rows=claims.map(c=>({text:c.text,
    status:c.method&&c.n>0?'VERIFIED':'UNVERIFIED'}));
  return{rows,unverified:rows.filter(r=>r.status==='UNVERIFIED').length,
    verdict:rows.some(r=>r.status==='UNVERIFIED')?'PARTIAL':'PASS'};}
