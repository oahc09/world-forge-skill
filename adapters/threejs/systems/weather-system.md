# weather-system @approx PARTIAL

> 参考实现（可移植）：理论/参数见 spec/weather-system.md，本文件只留 Three.js 用法与验证记录。
来源: 2026-12-17 吸收轮 + 2026-12-18 文档层补深（同 commit 4876307 未变，网页只读 README/docs 全册核对），机制提炼自 AllWeatherJS（MIT）公开文档原理，原创重写（预设数值/包络/噪声/着色器本包 tuned）；单测 tests/weather-system.test.mjs 126 断言
精确度: @approx PARTIAL 状态机/降水/雾参数机制成立、数值经验标定，已实渲标定（validation/weather-20261217 + deep-impl-20261218/weather，未随包）；2026-12-18 盲评命名 5/8 后修复 front/fog（validation/fix-20261218/weather-poseidon），复盲评未做 PARTIAL 不摘

## 机制
- **单一状态源** createWeatherState/stepWeather：六控制通道（clouds/rain/snow/fog/storm/speed）指数趋近目标，八预设 clear/fair/cloudy/fog/drizzle/rain/storm/snow 或部分补丁；派生风/阵风/flow 积分/光照因子/地平线色；历史通道 wetness/fabric/leafWater/snowCover 非对称 τ（湿快干慢、积雪滞留），immediate 跳变不动历史。
- **昼夜季节**：太阳几何（赤纬+时角，北=−Z 东=+X）、月亮对位近似、timeScale 冻太阳不停风雨、季节概率预报 nextWeatherName 确定性转移。
- **降水** makeWeather：世界锚定体积环绕回填（相机小步移动粒子不动，时间反转/>250ms/大跳变重铺丢弃旧接触），雨丝速度对齐拉伸公告板（长度=速度×曝光×lengthMul 艺术倍率声明）、雪花软点（冬季粉雪滞空）、接触池（湿地涟漪环/干地喷溅/雪粉末，groundAt/roofAt 足迹角点/ringAt 八边形/台阶抑制过滤）、雾团实例、闪电 core+halo 实例段（预分配缓冲复用）+flashLight；七层（含 squall/云墙）各至多 1 draw，强度只改 instanceCount/drawRange 不重建缓冲。池预算 low/medium/high 见 spec §9。
- **近景降水选项**：volume{radius,above,below} 同池浓缩、rainDensity/snowDensity 池倍率（≤6）、dropDiameters 米制滴径（Atlas 终速+接触半径）、contactRadius、receiver.intercept 线段截获转宿主池（stats.received）、update 第四参 optics{focus,aperture,height,maxRadius,exposure,groundY,viewport} 镜头离焦足迹（宽度增 alpha 按面积稀释，lensBlurRadius 纯函数同口径）。
- **squall 阵风携带层**：opt-in squall:'autumn'|'spring' 落叶/花瓣翻滚+近地喷雾（spray 随 passage.spray 或雨×阵风），advect(st,dt) 平流时钟，单 draw 不生接触。
- **叶面径流** createLeafRunoff 纯核：参数叶面 surface(u,v) 珠滴池，直接雨生珠/切向重力滑移（小珠钉扎）/同叶体积合并/边缘滴落飞行落地/r² 蒸发/intercept 网格+局部精修截获/stats 分账；简化声明 uv 空间滑移+最近点截获，非逐三角形扫掠。wfRainSkin 湿面水膜 GLSL（菲涅耳+细胞珠闪，wetness=0 恒等，一致控制流调用）。
- **雾/云影参数**：visibilityFromFog/fogDensityFromVisibility（Koschmieder）、fogTransmission 高度雾段解析积分、双层空气 airProfile/airTransmission/mistDepth/airColour（HG 前向散射）/sunWindowFactor + WEATHER_GLSL wfMistDepth/wfAirColour/wfSunWindow、cloudShadowAt CPU 与 GLSL 同公式；weatherSceneParams 输出 fog/skybox overrides/光强乘子给宿主，单雾纪律（场景 FogExp2 与高度雾注入二选一）。
- **锋面可读结构（盲评修复）**：sampleStormFront 输出 s/edgeOffset/shelf（搁架邻近度峰在雨带前方 0.22·width）；makeWeather 搁架云墙+云盖单 draw（frontWallLayout 同口径，frontWall:false 可关，stats.frontWall），锋面期间近地喷雾自动开（落叶仍 opt-in），weatherSceneParams 锋面天空基底转亮破云、暗部归云墙空间结构——front 与 rain 的区别是空间结构不是雨强。
- **雾同源收敛（盲评修复）**：weatherSceneParams fogAmt 驱动天空 top/mid、cloudLit/cloudShadow、cloudAlpha、discGain 与 fogColor 向地平线色收敛，浓雾云层溶进雾（旧云影 0.37 vs 雾白 0.85 硬切）；晴空顶色去饱和地板、黄昏曝光补偿、雨丝/雪花剂量微升。
- **锋面** stormFrontPlan（events 两次接触冻结表）/sampleStormFront 世界空间可采样场（阵风先行→雨带→闪电→天开地湿，passage.elapsed），setStormFront 混入状态机，手动 set 取消；锋面事件进同一 onLightning 通道（绝对时间+递增 id，跨步只报最近不积压，flashes=false 同关）；stormBendAt CPU + STORM_GLSL stormCell/stormRain/stormBend（弯曲∝heightFraction²）+ writeStormUniforms（passage 空清零）。
- **闪电** lightningChannels（leader/bolt/impact/afterglow/charge），事件种子触发、dt≤0.25 契约、大跳变不积压；flashes=false 光与事件同关。thunderArrival 纯函数给雷声延迟（343m/s）/pan/距离软化，音频归宿主。
- **即时控制与彩虹柱**：setWeatherDirection（不瞬移云场）/setWeatherHour（不滚日）；rainbowColumn 可见水滴柱宿主可设（setRainbowColumn/创建 rainbow 选项），雨补充慢衰减滞留，st.rainbow=柱×阳光×云抑制。

## 用法
```js
import { createWeatherState, stepWeather, setWeatherGoal,
  makeWeather, weatherSceneParams }
  from '.../adapters/threejs/systems/weather-system.js';
const st = createWeatherState({ preset: 'fair', hour: 16, seed: 7 });
const wx = makeWeather(THREE, { quality: 'medium',
  groundAt: (x, z) => terrainH(x, z),
  roofAt: (x, z) => shelterH(x, z) }); // null=露天
scene.add(wx.group); // IBL 捕获之后加，防雨丝进环境贴图
setWeatherGoal(st, 'rain'); // 指数过渡；{immediate:true} 跳变（历史不动）
// 帧循环固定顺序：移相机 → step → 宿主光/雾 → sky → wx.update → render
stepWeather(st, dt, camera.position);
const p = weatherSceneParams(st);
scene.fog.density = p.fogDensity; // FogExp2 单雾；雾色=p.fogColor 同源
key.intensity = baseKey * p.keyMul;
wx.update(camera, st, dt);
```
返回签名：makeWeather 返回 {group, budget, stats, update(camera,state,dt,optics?), advect(state,dt), dispose()}，group 直接 add（非 {mesh} 解包）。stats 含 rainVisible/snowVisible/contactsActive/rings/splashes/powder/impacts/draws/intercepted/received/groundSamples/roofSamples/squallVisible/repopulated。

## 三档参数（spec/perf-tiers.md §4 纪律）
| 档 | 空中半径 | 雨池/雪池/接触池 | 雾团 | 适用预算档 |
|---|---|---|---|---|
| low | 14 m | 480/360/64 | 96 实例 amount 门控 | mobile-low |
| medium | 18 m | 1400/1000/160 | 同上 | mobile-mid（默认） |
| high | 22 m | 2600/1900/280 | 同上 | desktop/hero |

降级顺序：雾团数/面积→squall→接触池→雪池→雨池半径→关闪电几何（保留光脉冲）；状态机三档一致不降真实性。实测雾层占 medium 帧约 42%、high→medium 只降粒子几乎不省时（2026-12-18 perf，SwiftShader 比例，真 GPU UNVERIFIED），分档须连雾层一起降。

失败模式: 雨丝 lengthMul 过大读作白线帘、过小不可见（看诊断帧标定）；雾团 amount 与场景雾叠双雾蒙纱（单雾纪律）；groundAt 昂贵时接触生成卡顿（高度图缓存）；相机大跳变雨体积环绕图案跳变（宿主切镜时可重建或接受）；闪电光强 charge 直乘 key 过曝（keyMul 已钳 3.4）。
诚实边界: 2D 云+解析云影非体积云 raymarch，无大气散射 LUT；彩虹只给因子不绘制；无声音合成（thunderArrival 参数+事件回调预留）；叶面径流为 uv 近似简化版；雨强为视觉强度非 mm/h；真机帧时间 UNVERIFIED。
- 锋面搁架墙暗度 opt frontDark（默认 0.85，2026-12-19 PARTIAL 迭代：1.0→2.75、0.85→3.0 两轮复现、0.72→2.75、0.5→2.5；front/rain 命名仍未完全分离，PARTIAL 不摘）。
