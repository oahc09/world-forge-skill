# mechanical-system @bound

> 参考实现（可移植）：理论/参数见 spec/mechanical-assets.md（含
> §14 精密机械深挖），本文件只留 Three.js 用法与验证记录。
来源: 机械规格此前只有理论无生成件，齿轮/轴承/连杆靠当场新写
必出梯形齿/球数随手填/杆长漂移。纯函数核 node 单测 43/43
(tests/mechanical.test.mjs)，THREE 注入，独立评审待定。

## 件清单
1. **齿轮** `gearParams/gearOutline/makeGear/makeGearPair`:
   真渐开线齿廓（inv(α) 入口，η(ρ) 半齿角公式，基圆以下
   径向线+齿根弧声明近似），m/z/α/x 变位/侧隙先行，
   d/a/i/重合度 εα 派生；啮合副中心距派生+相位锁定
   θ2=π−π/z2−(z1/z2)θ1 同一 update 驱动，禁独立角速度。
   轮体语言: 减重孔均布/轮毂/轴/平键。行星 Willis/装配
   条件、斜齿 εβ 为纯函数（螺旋几何未建，声明缺口）。
2. **轴承** `bearingDims/bearingKinematics/makeBearing`:
   62/63 系列尺寸表（estimated 量级），球径/球数由节圆
   导出（6205→9 球），内/外圈 lathe 沟道+钢球+黄铜
   保持架兜孔柱；update 按保持架转速比≈0.398 公转，
   BPFO+BPFI=z 恒等式可审计。游隙组别 C2/CN/C3/C4 纯数据。
3. **连杆** `grashof/fourBarSolve/transmissionRange/
   sliderCrank/makeFourBar/makeSliderCrank`: 闭环圆交解
   全程采样，Grashof 类型/传力角 μmin/摇杆摆角进 audit；
   杆件圆头+销+卡簧、轴向错层防干涉。例: 曲柄摇杆
   μmin=47.3°（判据≥40°）、摆角 54.6°。
4. **公差** `itTolerance/fitClearance/toleranceStack`:
   IT 等级公式、H7/g6·k6·p6 配合区间与三类签名
   （18–30mm 段）、尺寸链极值/RSS。只管视觉缝隙口径，
   非制造图纸。
5. **各向异性与精饰** `anisotropyParams/makeMechMaterials/
   genevaStripesTexture/perlageTexture`: 工艺→
   anisotropy/roughness 联动映射（拉丝 .85/.34、抛光
   .25/.08、喷砂 0 对照）；日内瓦条纹/鱼鳞纹方向场进
   roughnessMap 同源派生；蓝钢/红宝石/金套筒材质。
6. **陀飞轮** `makeTourbillon/makeEscapeWheel/makeJewel/
   makeScrew`: 框架 60s/圈+固定秒轮+摆轮游丝呼吸
   （visualFreq 降频声明）+擒纵轮步进/叉瓦宝石+
   60 刻度计数不变量。

## 用法
```js
import { makeMechMaterials, makeGearPair, makeBearing,
  makeFourBar, makeTourbillon }
  from '.../adapters/threejs/systems/mechanical-system.js';
const mats = makeMechMaterials(THREE);   // 须 scene.environment 供金属反射
const pair = makeGearPair(THREE, { materials: mats,
  gear1: { module: .16, teeth: 36, spokes: 5, spokeHoleR: .44, hubR: .62 },
  gear2: { module: .16, teeth: 18, hubR: .5 } });
// pair.audit: {centerDistance, ratio, contactRatio, undercut}
pair.update(theta1);                     // 相位锁定, 只驱动输入
const brg = makeBearing(THREE, { bore: 25, series: 62, materials: mats });
brg.update(innerAngle);                  // 保持架按运动学比公转
const tb = makeTourbillon(THREE, { R: 2.6, materials: mats });
tb.update(t);                            // 框架/摆轮/擒纵同源时钟
```

## 验证(check/bypass, SwiftShader)
- 场景 validation/mechanical-check（未随包，shot-harness/
  shot-mechanical.mjs）: tourbillon.png（鱼鳞纹主板/
  日内瓦桥/蓝钢游丝+螺钉/宝石/擒纵轮/60 刻度）+
  gears.png（z36/z18 啮合 εα=1.611、6205 轴承 9 球
  保持架、曲柄摇杆 μmin=47.3°）；啮合放大核图齿交错
  入槽、侧隙可见、无穿透。frame-gate 两图 PASS。
- bypass: gears-aniso-off.png（anisotropy=0）背板条纹
  光带退化为均匀反射，方向场机制可辨。
- 亲眼核图两轮修正: 钢件发黑（环境窗光+材质提亮）、
  鱼鳞纹过大（cols 9→22）、框架底盘遮挡固定轮
  （改镂空辐条）、球数 10→9（节距系数标定）。
失败模式: 无 scene.environment 金属全黑；平面金属面
仍偏平涂（方向场只进 roughness，法线丝纹未建）；
斜齿/锥齿/蜗杆几何未建（只有纯函数与规格）；
真实 GPU 帧时间 UNVERIFIED。
