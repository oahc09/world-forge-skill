#!/usr/bin/env node
/**
 * density-gate.mjs — 细节密度审计门(polish30 R10)。
 * 病灶:密度只靠评审词("团块/平涂"),无机器门。输入场景指标JSON,逐项判PASS/WARN/FAIL。
 * 指标来源:declare预算(R1 density-budget)+pixel-assert(edgeShare/subjectShare)+场景计数。
 * 用法: node density-gate.mjs metrics.json [--json] | echo '{...}' | node density-gate.mjs -
 * verify.mjs L1 聚合本门 (基线逐题/--density 显式/--shot 实测 edgeShare).
 * metrics: {parts:[{name,tier,parts,smallParts,budgetParts,budgetSmall}],
 *           edgeShare, subjectShare, gradientRatio, tris, trisCap, seamRatio}
 * 阈值:parts比<0.7 FAIL(SPARSE)/<0.9 WARN;>2.5 WARN(NOISY);edgeShare<0.04 FAIL/<0.07 WARN
 *       (versus2 skill edge~0.07-0.15,事故平涂<0.04);gradientRatio<1.5 WARN;tris>cap FAIL;
 *       seamRatio>0.02 WARN。任一FAIL→exit1。缺指标记SKIP不计PASS(分母不缩)。
 */
import{readFileSync}from'node:fs';
const jsonOut=process.argv.includes('--json');
const arg=process.argv.slice(2).find(a=>a!=='--json');
if(!arg){console.error('usage: density-gate.mjs <metrics.json|-> [--json]');process.exit(2);}
const raw=arg==='-'?readFileSync(0,'utf8'):readFileSync(arg,'utf8');
let m;try{m=JSON.parse(raw);}catch(e){console.error('bad json:',e.message);process.exit(2);}
const rows=[];let fails=0,warns=0,skips=0;
const row=(name,verdict,detail)=>{rows.push({name,verdict,detail});
  if(verdict==='FAIL')fails++;else if(verdict==='WARN')warns++;else if(verdict==='SKIP')skips++;};
const numOk=(v,min=0,max=Infinity)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
if(!m||typeof m!=='object'||Array.isArray(m)){console.error('metrics must be an object');process.exit(2);}
if(Array.isArray(m.parts)&&m.parts.length){
  for(const p of m.parts){
    const bad=['parts','budgetParts','budgetSmall'].filter(k=>!numOk(p?.[k],k==='parts'?0:1))
      .concat(p?.smallParts!==undefined&&!numOk(p.smallParts)?['smallParts']:[]);
    if(bad.length){row(`density:${p?.name??'?'}`, 'FAIL',
      `invalid metrics ${bad.join(',')} (finite non-negative, budgets>0)`);continue;}
    const r=Math.min(p.parts/Math.max(1,p.budgetParts),
      (p.smallParts??p.budgetSmall)/Math.max(1,p.budgetSmall));
    row(`density:${p.name}`,r<0.7?'FAIL':r<0.9||r>2.5?'WARN':'PASS',
      `ratio=${r.toFixed(2)} tier=${p.tier??'?'}`);}
}else row('density:parts','SKIP','no parts metrics');
if(numOk(m.edgeShare,0,1))
  row('edgeShare',m.edgeShare<0.04?'FAIL':m.edgeShare<0.07?'WARN':'PASS',`edge=${m.edgeShare}`);
else row('edgeShare',m.edgeShare===undefined?'SKIP':'FAIL',m.edgeShare===undefined?'no pixel-assert edgeShare':`invalid edgeShare ${JSON.stringify(m.edgeShare)} (0-1)`);
if(numOk(m.gradientRatio))
  row('gradientRatio',m.gradientRatio<1.5?'WARN':'PASS',`ratio=${m.gradientRatio} warn<1.5`);
else row('gradientRatio',m.gradientRatio===undefined?'SKIP':'FAIL',m.gradientRatio===undefined?'no scatter metrics':`invalid gradientRatio ${JSON.stringify(m.gradientRatio)}`);
if(numOk(m.tris)&&numOk(m.trisCap,1))
  row('trisCap',m.tris>m.trisCap?'FAIL':'PASS',`${m.tris}/${m.trisCap}`);
else row('trisCap',m.tris===undefined&&m.trisCap===undefined?'SKIP':'FAIL',m.tris===undefined&&m.trisCap===undefined?'no tris metrics':`invalid tris/trisCap ${JSON.stringify(m.tris)}/${JSON.stringify(m.trisCap)}`);
if(numOk(m.seamRatio,0,1))
  row('seamRatio',m.seamRatio>0.02?'WARN':'PASS',`ratio=${m.seamRatio}`);
else row('seamRatio',m.seamRatio===undefined?'SKIP':'FAIL',m.seamRatio===undefined?'no seam metrics':`invalid seamRatio ${JSON.stringify(m.seamRatio)} (0-1)`);
const verdict=fails?'FAIL':skips?'PARTIAL':warns?'WARN':'PASS'; // 缺指标不许PASS(分母不缩)
const missing=rows.filter(r=>r.verdict==='SKIP').map(r=>r.name);
const invalid=rows.filter(r=>r.verdict==='FAIL'&&r.detail.startsWith('invalid')).map(r=>r.name);
const defects=rows.filter(r=>r.verdict==='FAIL'&&!r.detail.startsWith('invalid')).map(r=>r.name);
if(jsonOut)console.log(JSON.stringify({verdict,fails,warns,skips,missing,invalid,defects,rows}));
else{console.log(`${verdict} density-gate fails=${fails} warns=${warns} skips=${skips}`);
for(const r of rows)console.log(`  ${r.verdict} ${r.name} ${r.detail}`);}
process.exit(fails||skips?1:0);
