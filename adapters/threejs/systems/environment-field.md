# systems/environment-field @approx PARTIAL 跨系统共享环境场

- 病灶:地面材质/接触/湿带/散布各写一套生态判断互相矛盾。
  本件收成单一事实源,规格 spec/ground-contact-system.md §2。
- 输入:heightFn/waterPath+waterHalfWidth(或 distWaterFn,边缘
  距离水内负)/tauFn 透射率(与 systems/canopy 遮挡场同语义,
  一场多用)/moistureBase。派生:slope/wetness/moisture+
  litter/moss/gravel 三散布势,公式见代码注释。
- 可注入势(2026-12-19 跨题复测缺口 2 修复):channels:{名:
  (x,z,baseSample)->[0,1]} 自定义派生通道(覆盖内置键抛错,
  防语义冒充;网格烘焙一并带上);势工厂 makeAnchorPotential
  (墙脚/崖脚线段+点,inner 环带+cutoff 紧支撑)/
  makePathPotential(路径带,invert 避路径)/makeLeewardPotential
  (背风雪裙/漂移尾,windDir 吹向)/combinePotentials
  (max/mul/sum+floor 保底)。工厂产物也可直接传
  ground-contact scatterPlan 的 kinds[k].potential。
- 用法:
```js
const { createEnvironmentField, bakeEnvironmentGrid,
  sampleEnvironmentGrid, auditEnvironmentField, makeAnchorPotential,
  makeLeewardPotential }
  = await import(A + 'systems/environment-field.js');
const field = createEnvironmentField({
  waterPath: streamPts, waterHalfWidth: 1.9,
  tauFn: (x, z) => canopyTau(x, z), moistureBase: 0.32,
  channels: { wallFoot: makeAnchorPotential(wallSegs,
    { radius: 1.6, inner: 0.5, cutoff: 4 }) } });
field.sample(x, z); // {height,slope,distWater,tau,shade,
                    //  wetness,moisture,litter,moss,gravel,wallFoot}
```
  纯核不依赖 THREE;大面积采样先 bakeEnvironmentGrid。
  field.heightFn 暴露供地面位移同源采样。
  烘焙后用 `environmentGridField(grid)` 作为同一份 field 传给
  makeGroundMesh、contactPlan 和 scatterLayout。网格外夹到边界，
  散布 bounds 应落在烘焙范围内。坡向来自双线性高度的梯度，
  距水阈值附近需要准确轮廓时优先直采。
- 验证:单测 tests/ground-contact.test.mjs(衰减/水内零苔藓/
  网格≈直采/审计一致性/势工厂方向性/通道负对照)。PARTIAL:
  公式为起始档;跨题复测与表达面修复定数见规格 §6;
  真实 GPU 帧时间 UNVERIFIED。
