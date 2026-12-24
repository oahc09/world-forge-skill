// detail/surf-tube @approx PARTIAL — Pipeline 冲浪管浪纯核:
// 管内深度风险/收益账+尺度压迫账+菜单即演示审计
// (spec/pipeline-surf-mechanisms; 浏览器实测机制提炼, 原创实现,
//  未复制代码/资产/数值; 参数为起始带未标定, 原站手感未亲验)
const fin=(v,n)=>{if(typeof v!=='number'||!Number.isFinite(v))throw new RangeError(`surf-tube: ${n} 非有限`);return v};
const pos=(v,n)=>{fin(v,n);if(v<=0)throw new RangeError(`surf-tube: ${n} 须>0`);return v};
const unit=(v,n)=>{fin(v,n);if(v<0||v>1)throw new RangeError(`surf-tube: ${n} 须在[0,1]`);return v};

// 1) 管浪风险/收益: 越深倍率越高, 但摔板危险率超线性涨。
// depth01: 0=管口/肩部, 1=最深处贴近落唇。分数只在活着出管时
// 兑现, 所以期望入账 = 速率×停留×存活概率, 不是速率×停留。
// 常危险率下期望入账对停留时长有内点最优 dwell*=1/hazard:
// 待太久, 多赚的被摔板概率吃光——这是管浪决策的形状。
export function tubeSection({depth01,lipCloseMps=0,riderSpeedMps,
  baseScoreRate=100,rewardGain=3,hazardBase=0.08,hazardDepth=2.2}={}){
  unit(depth01,'depth01');fin(lipCloseMps,'lipCloseMps');
  pos(riderSpeedMps,'riderSpeedMps');pos(baseScoreRate,'baseScoreRate');
  fin(rewardGain,'rewardGain');pos(hazardBase,'hazardBase');fin(hazardDepth,'hazardDepth');
  if(lipCloseMps<0)throw new RangeError('surf-tube: lipCloseMps 须>=0');
  const multiplier=1+rewardGain*depth01*depth01;
  const closeRatio=lipCloseMps/riderSpeedMps; // 落唇追上骑手的速度比
  const hazardPerSec=hazardBase*Math.exp(hazardDepth*depth01)*(1+closeRatio);
  return{depth01,multiplier,closeRatio,hazardPerSec,
    scoreRate:baseScoreRate*multiplier,
    optimalDwellSec:1/hazardPerSec,
    survivalAt:dwellSec=>{fin(dwellSec,'dwellSec');
      if(dwellSec<0)throw new RangeError('surf-tube: dwellSec 须>=0');
      return Math.exp(-hazardPerSec*dwellSec)},
    expectedBankedAt:dwellSec=>{fin(dwellSec,'dwellSec');
      if(dwellSec<0)throw new RangeError('surf-tube: dwellSec 须>=0');
      return baseScoreRate*multiplier*dwellSec*Math.exp(-hazardPerSec*dwellSec)}};
}

// 2) 整趟账: 逐段累积未兑现分数与存活概率; exit 段才入账,
// 中途摔板未兑现全清零。报期望入账与摔板概率, 不只报最高倍率。
export function tubeRunLedger(segments){
  if(!Array.isArray(segments)||!segments.length)throw new RangeError('surf-tube: segments 非空数组');
  let survival=1,atRisk=0,banked=0,expectedBanked=0,maxMultiplier=1;
  for(const [i,s] of segments.entries()){
    if(!s||typeof s!=='object')throw new TypeError(`surf-tube: segments${i}`);
    pos(s.dwellSec,`segments${i}.dwellSec`);
    const sec=tubeSection(s);
    maxMultiplier=Math.max(maxMultiplier,sec.multiplier);
    atRisk+=sec.scoreRate*s.dwellSec;
    survival*=sec.survivalAt(s.dwellSec);
    if(s.exit){banked+=atRisk;expectedBanked+=atRisk*survival;atRisk=0}
  }
  return{bankedIfSurvive:banked,atRiskUnbanked:atRisk,survival,
    wipeoutProb:1-survival,expectedBanked,maxMultiplier};
}

// 3) 尺度压迫: 压迫感来自浪高/人身比+落唇悬挑+陡面, 不是浪
// 绝对米数; 同时骑手占幅有可读地板, 压迫不能靠把人缩没了买。
export function scaleOppression({waveHeightM,riderHeightM=1.7,lipOverhangM=0,
  faceAngleDeg=45,cameraDistanceM,fovDeg=55,minRiderFrameFrac=0.04}={}){
  pos(waveHeightM,'waveHeightM');pos(riderHeightM,'riderHeightM');
  fin(lipOverhangM,'lipOverhangM');fin(faceAngleDeg,'faceAngleDeg');
  pos(cameraDistanceM,'cameraDistanceM');pos(fovDeg,'fovDeg');unit(minRiderFrameFrac,'minRiderFrameFrac');
  if(lipOverhangM<0||faceAngleDeg<0||faceAngleDeg>90)throw new RangeError('surf-tube: lipOverhang/faceAngle 域外');
  const ratio=waveHeightM/riderHeightM;
  const ang=h=>2*Math.atan(h/(2*cameraDistanceM));
  const fovRad=fovDeg*Math.PI/180;
  const waveFrameFrac=ang(waveHeightM)/fovRad;
  const riderFrameFrac=ang(riderHeightM)/fovRad;
  const index=Math.log2(Math.max(ratio,1e-9))
    +lipOverhangM/waveHeightM+Math.max(0,faceAngleDeg-45)/90;
  return{ratio,waveFrameFrac,riderFrameFrac,oppressionIndex:index,
    tier:index<1?'playful':index<2?'serious':index<3?'heavy':'oppressive',
    riderReadable:riderFrameFrac>=minRiderFrameFrac};
}

// 4) 菜单即演示审计: 菜单是活世界上的覆盖层, 不是另一场景。
// 同场景同仿真时钟、菜单期世界继续推进、演示与正式同规则
// (未声明参数差=演示作弊)、核心机制在菜单期露面、首次输入
// 接管不重置状态。任一不成立, 菜单演示的说服力都是假的。
export function menuDemoAudit({menuSceneId,playSceneId,menuClockId,playClockId,
  worldAdvancesInMenu,menuParams={},playParams={},declaredDiffs=[],
  shownMechanisms=[],requiredMechanisms=[],takeoverStateJump=0,takeoverTol=0}={}){
  const issues=[];
  if(menuSceneId!==playSceneId)issues.push('menu-not-same-scene');
  if(menuClockId!==playClockId)issues.push('menu-not-same-clock');
  if(worldAdvancesInMenu!==true)issues.push('world-frozen-in-menu');
  const declared=new Set(declaredDiffs);
  for(const k of new Set([...Object.keys(menuParams),...Object.keys(playParams)]))
    if(JSON.stringify(menuParams[k])!==JSON.stringify(playParams[k])&&!declared.has(k))
      issues.push('undeclared-param-diff:'+k);
  const shown=new Set(shownMechanisms);
  for(const m of requiredMechanisms)if(!shown.has(m))issues.push('mechanism-not-shown:'+m);
  fin(takeoverStateJump,'takeoverStateJump');fin(takeoverTol,'takeoverTol');
  if(Math.abs(takeoverStateJump)>takeoverTol)issues.push('takeover-state-jump');
  return{pass:issues.length===0,issues,
    coverage:requiredMechanisms.length
      ?requiredMechanisms.filter(m=>shown.has(m)).length/requiredMechanisms.length:1};
}
