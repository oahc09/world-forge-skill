// detail/opus56-skill @bound
// Opus56榜单(boss_leo长文)技能相关深挖:环境能力清单→效果驱动仿真派生/动效范例锚定/
// 官网品牌规格提取审计/体感倾斜输入/渲染风格即玩法状态/MCP资产管线账/
// 提示词溯源分级/多子智能体分工合并契约。作者自述数字不作定数,只学机制,原创实现。
// 规格:spec/opus56-list-mechanisms.md

function need(cond,msg){if(!cond)throw new RangeError(msg)}
function finite(x,msg){need(typeof x==='number'&&Number.isFinite(x),msg);return x}

// 1. 环境能力清单:开工前声明本机 CPU/GPU/库/工具,生成计划只能用清单内能力;
//    清单外能力要么降级要么先装,不许假设存在(F1例:告诉模型本机库后它才敢写气流仿真)。
export function capabilityAudit(inventory,required){
  need(Array.isArray(inventory)&&Array.isArray(required),'capability arrays');
  const have=new Set(inventory);
  const missing=required.filter(r=>!have.has(r));
  return{missing,usable:required.filter(r=>have.has(r)),pass:missing.length===0,
    action:missing.length?'declare-fallback-or-install-before-generation':'proceed'};
}

// 2. 效果驱动仿真派生:视觉要求反推需要的仿真子系统与保真档。
//    雨滴贴翼飞散→气流场;档位由预算决定:analytic(解析场)<grid(网格求解)<particle(粒子)。
//    关键纪律:先写可观察判据(雨滴轨迹偏转方向/量级),再选档;无判据不许上重仿真。
const EFFECT_SIM={
  'rain-deflect-by-body':{sim:'airflow-field',observable:'droplet deflection away from body, magnitude grows with speed'},
  'cloth-flutter':{sim:'verlet-cloth',observable:'hem wave phase lags wind gust'},
  'smoke-rise':{sim:'euler-gas',observable:'plume widens and cools with height'},
  'water-splash':{sim:'particle-fluid',observable:'crown height vs impact speed'},
  'hair-sway':{sim:'strand-chain',observable:'tip lag behind head turn'},
};
export function deriveSimForEffect(effect,budgetMs){
  const e=EFFECT_SIM[effect];need(e,'unknown effect: '+effect);
  finite(budgetMs,'budgetMs');need(budgetMs>0,'budgetMs>0');
  const tier=budgetMs<1?'analytic':budgetMs<8?'grid':'particle';
  return{effect,sim:e.sim,tier,observable:e.observable,
    rule:'write observable criterion before choosing tier; heavier tier must beat lighter on that criterion (bypass)'};
}

// 3. 动效范例锚定:喂真实轨迹+动画法则,生成曲线与范例比 RMSE;预备动作/过冲单独查,
//    因为 RMSE 小也可能没有 anticipation(迪士尼法则里最先被模型丢掉的)。
export function motionExemplarAudit(exemplar,generated){
  need(Array.isArray(exemplar)&&Array.isArray(generated)&&exemplar.length===generated.length&&exemplar.length>=3,'trajectory length');
  exemplar.forEach((v,i)=>{finite(v,'exemplar');finite(generated[i],'generated')});
  const rmse=Math.sqrt(exemplar.reduce((s,v,i)=>s+(v-generated[i])**2,0)/exemplar.length);
  const range=Math.max(...exemplar)-Math.min(...exemplar);
  // 预备动作:主运动前反向小位移;过冲:越过终值再回落
  const dir=Math.sign(exemplar[exemplar.length-1]-exemplar[0])||1;
  const hasAnticipation=generated.slice(0,Math.ceil(generated.length/3)).some(v=>(v-generated[0])*dir<-0.02*Math.abs(range||1));
  const end=generated[generated.length-1];
  const hasOvershoot=generated.some(v=>(v-end)*dir>0.02*Math.abs(range||1));
  return{rmse,normalizedRmse:range?rmse/Math.abs(range):rmse,hasAnticipation,hasOvershoot,
    pass:(range?rmse/Math.abs(range):rmse)<0.15};
}

// 4. 官网→宣传片品牌规格:从 URL 提取的品牌要素完整性审计。
//    缺 logo/主色/字体任一,生成只能标 PARTIAL,不许编造品牌色。
export function brandSpecAudit(extracted){
  need(extracted&&typeof extracted==='object','brand object');
  const needFields=['logo','primaryColor','font','productName','heroClaim'];
  const missing=needFields.filter(f=>!extracted[f]);
  return{missing,complete:missing.length===0,
    rule:missing.length?'PARTIAL: do not invent missing brand assets':'proceed',
    palette:extracted.primaryColor?[extracted.primaryColor,...(extracted.secondaryColors||[])]:[]};
}

// 5. 体感倾斜输入:身体倾斜角→控制量,死区防抖、饱和钳制、权限被拒的降级链
//    (摄像头→触摸→键盘),降级必须同映射同增益,不许换输入就换手感。
export function poseLeanControl(leanDeg,{deadzoneDeg=3,maxDeg=25}={}){
  finite(leanDeg,'leanDeg');need(maxDeg>deadzoneDeg&&deadzoneDeg>=0,'lean range');
  const a=Math.abs(leanDeg);
  if(a<=deadzoneDeg)return{control:0,inDeadzone:true};
  const t=Math.min(1,(a-deadzoneDeg)/(maxDeg-deadzoneDeg));
  return{control:Math.sign(leanDeg)*t,inDeadzone:false,saturated:a>=maxDeg};
}
export function inputFallbackChain(available){
  need(Array.isArray(available),'available array');
  const order=['camera-pose','touch-drag','keyboard'];
  const chosen=order.find(o=>available.includes(o));
  need(chosen,'no input modality available');
  return{chosen,degraded:chosen!==order[0],rule:'same mapping and gain across modalities; declare degradation'};
}

// 6. 渲染风格即玩法状态:敌人把写实世界抹成素描——风格覆盖率是可测的领地账。
//    网格单元记风格态,覆盖率/胜负阈值/抹除与恢复速率分账,不许只看画面感觉。
export function styleTerritoryAudit(cells,{winFraction=0.6}={}){
  need(Array.isArray(cells)&&cells.length>0,'cells');
  need(winFraction>0&&winFraction<=1,'winFraction');
  const styled=cells.filter(c=>c==='styled').length;
  const fraction=styled/cells.length;
  return{fraction,styled,total:cells.length,win:fraction>=winFraction,
    margin:fraction-winFraction};
}
export function styleEraseStep(fraction,eraseRate,restoreRate,dt){
  [fraction,eraseRate,restoreRate,dt].forEach((v,i)=>finite(v,'arg'+i));
  need(fraction>=0&&fraction<=1&&dt>=0,'fraction/dt range');
  const next=Math.min(1,Math.max(0,fraction+(eraseRate-restoreRate)*dt));
  return{next,netRate:eraseRate-restoreRate,stalled:eraseRate===restoreRate};
}

// 7. MCP 资产管线账:概念图→3D重建→引擎组装,每段有预算与验收门,
//    超支在段内暴露,不许最后总账才发现;段产物不合格不进下一段。
export function pipelineStageLedger(stages){
  need(Array.isArray(stages)&&stages.length>0,'stages');
  let totalBudget=0,totalSpent=0;const issues=[];
  for(const s of stages){
    need(s&&s.name,'stage name');finite(s.budget,'budget');finite(s.spent,'spent');
    totalBudget+=s.budget;totalSpent+=s.spent;
    if(s.spent>s.budget)issues.push(s.name+':over-budget');
    if(s.accepted===false)issues.push(s.name+':not-accepted-blocks-next');
  }
  return{totalBudget,totalSpent,overrun:totalSpent-totalBudget,issues,
    pass:issues.length===0&&totalSpent<=totalBudget};
}

// 8. 提示词溯源分级:逐字原版/参考重构/题材猜测严格分开(榜单仓 11 条逐字+17 条参考分开标)。
//    只有 verbatim 能支撑"一句话做到"类宣称;reference 只能支撑题材复现。
export function promptProvenance(tier){
  const table={
    verbatim:{claim:'one-prompt reproduction claim allowed',weight:1},
    reference:{claim:'topic reproduction only, no verbatim claim',weight:0.6},
    reconstructed:{claim:'topic guess, evidence weak',weight:0.3},
  };
  need(table[tier],'unknown provenance tier: '+tier);
  return{tier,...table[tier],rule:'never mix tiers in one denominator'};
}

// 9. 多子智能体分工合并契约:重型单文件靠分工(章节/资产/音频/渲染),
//    合并前查文件所有权冲突与接口未声明——冲突在分工表暴露,不在合并时爆。
export function subagentDivisionAudit(assignments){
  need(Array.isArray(assignments)&&assignments.length>0,'assignments');
  const owner=new Map();const conflicts=[];const issues=[];
  for(const a of assignments){
    need(a&&a.agent&&Array.isArray(a.files),'assignment shape');
    if(!a.interface)issues.push(a.agent+':no-interface-declared');
    for(const f of a.files){
      if(owner.has(f)&&owner.get(f)!==a.agent)conflicts.push(f+':'+owner.get(f)+' vs '+a.agent);
      else owner.set(f,a.agent);
    }
  }
  return{conflicts,issues,files:owner.size,pass:conflicts.length===0&&issues.length===0};
}
