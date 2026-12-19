// detail/final-audit @bound 收尾审计:全门聚合/地板维/交付判定
// 病灶:各门单独PASS拼不出交付结论;平均分掩盖地板;未验项被沉默吞掉。
// 分母冻结:required门缺席=PARTIAL不许SHIP(R17同源)
export function shipVerdict(gates,required){ // gates:{name:'PASS'|'FAIL'|'PARTIAL'|'SKIP'}
  const missing=required.filter(r=>!(r in gates)||gates[r]==='SKIP');
  const fails=Object.entries(gates).filter(([,v])=>v==='FAIL').map(([k])=>k);
  const partials=Object.entries(gates).filter(([,v])=>v==='PARTIAL').map(([k])=>k);
  return{missing,fails,partials,
    verdict:fails.length?'BLOCK':missing.length||partials.length?'PARTIAL':'SHIP'};}
// 地板维:五维看最低不看平均;地板<3.0不许称达标,差多少写多少
export function floorDim(scores,target=3.5){const e=Object.entries(scores);
  const[floorDim,floor]=e.reduce((a,b)=>b[1]<a[1]?b:a);
  const mean=+(e.reduce((s,[,v])=>s+v,0)/e.length).toFixed(2);
  return{floorDim,floor,mean,gapToTarget:+(target-floor).toFixed(2),
    verdict:floor>=target?'AT_TARGET':'BELOW'};}
// 未验清单:每条须有原因+影响面,空清单须声明全验(不许默认)
export function unverifiedList(items){return{count:items.length,items,
  verdict:items.every(i=>i.reason&&i.impact)?'DECLARED':'HIDDEN_GAP'};}
// 回归:与上一版逐维比,任一维退>0.2须声明原因,不许只报涨的
export function regression(prev,now){const d={};let worst=0,worstDim=null;
  for(const k in now){d[k]=+(now[k]-prev[k]).toFixed(2);if(d[k]<worst){worst=d[k];worstDim=k;}}
  return{delta:d,worstDim,worst,verdict:worst<-0.2?'REGRESSED':'OK'};}
