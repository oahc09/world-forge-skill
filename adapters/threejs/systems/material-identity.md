# material-identity @approx

> 参考实现（可移植）：理论/参数见 spec/transparent-media.md（冰砌块墙/
> 嵌套 alpha 预算增量）与 spec/render-quality.md 材质段，本文件只留
> Three.js 用法与验证记录。机制文字已合并进 spec/transparent-media.md
> 末节（rerun11 收尾，盲评 ice 平/glass 输、变体不叠终版）。
来源: rerun11 方向① R1/R2（2026-12-17）；病灶 rerun10 材质地板
−0.70、冰墙 emissive 均匀回填无深度、玻璃碗 Fresnel alpha 壳冒充
透射、R4 饱和回收过暗（meanL .355）。
精确度: @approx 纯函数像素场三图同源 + 真透射（屏幕空间单次）+
Abbe 色散三通道采样注入。

## 机制落地
1. **冰墙 makeIceWallMaterial**：纯函数像素场 `iceWallPixels`（种子
   确定性、node 可测）生成 map/roughnessMap/emissiveMap 三图同源。
   身份签名：块内纵向分带（霜顶>冰蓝>深带>节理）+块心次表面光池
   （emissive 只在光池/裂纹，不均匀回填）+裂纹脉（ridged fbm）+
   气泡+节理深缝/霜线；roughnessMap 与霜/深带反相关（霜糙深滑）。
   砌块 2.4m 宽/行高 1.2m（R7 档），repeat 按 tileMeters=9.6 反推。
   建筑大面近似档（clearcoat 湿冰面+sheen 冷边+iridescence 微彩，
   无折射采样须声明）；hero 冰件真透射走 transparent-system。
2. **雪 makeSnowMaterial**：蓝白斑驳+风纹+glint 闪点（emissive 只在
   闪点，阈值 0.9965 防星空）+sheen 绒边+clearcoat 融 crust。
3. **月 makeMoonMaterial**：反照率斑（月海暗斑）+环形山（向阳 rim
   亮/背阳内影，sunAzimuth 驱动）+明暗界线 terminator（phase=
   亮面占比，R6 +0.2 机制参数化）。
4. **玻璃真透射 makeGlassTransmissionMaterial**（禁 opacity 冒充）：
   transmission=1、thickness 光学路径随件尺寸（大碗色深）、
   attenuation 体积吸收（色在体积：薄淡厚浓）、ior 1.52（F0 .043）。
   色散：δ=(nF−nC)/(nd−1)=1/Vd（Vd=59），×6 tuned 使边缘微彩
   可读；three r160 无 dispersion 属性，onBeforeCompile 把透射
   采样拆 RGB 沿折射位移方向偏移（蓝弯多红弯少，spec 3.1 顺序），
   r167+ 自动改赋 material.dispersion。iridescence 薄膜只作微彩。
   **亮度守卫**（R4 教训）：tint 先向白回收 0.18 再进吸收，
   attenuationDistance 为材料常数 0.45（不随尺寸缩放，否则厚薄
   同色；0.85 档透射奶白 dose 实证），且联动保证最弱通道透射
   T≥0.55——饱和靠吸收谱形（min 通道压低、max 通道近全透）与
   吸收加深，不靠压暗整体。奶感定位：env/emissive 降档 meanL
   不动时奶来自透射背景本身，改 attenuationDistance 才有效。
   辉光走 emissive 通道 `userData.setGlow(0..1)`，不用 opacity。
5. **alphaBudget(nEff, aTotal)**：嵌套 alpha 件单层 alpha 反解
   （spec 嵌套 alpha 预算）。嵌套真透射纪律：透射件互相不在
   透射 RT 内（spec 8），depthWrite=true 时前件实心遮后件读作
   粉彩盘（dose1 实证）；nested>1 自动改 transparent 混合
   （alpha 由透射率导出）+关深度写+FrontSide，不透明 rim/hub
   锚定嵌套；单件档保持 depthWrite=true/DoubleSide。
纯函数核：rng/iceWallPixels/snowPixels/moonPixels/pixelStats/
glassBowlParams/alphaBudget，单测 tests/material-identity.test.mjs
21/21（确定性/蓝优势/霜顶>节理/光池非均匀/粗糙反相关/glint 稀有/
terminator/亮度守卫/谱形/δ 由 Abbe 导出）。

## 用法
```js
import { makeIceWallMaterial, makeSnowMaterial, makeMoonMaterial,
  makeGlassTransmissionMaterial, applyIceIdentity }
  from '.../systems/material-identity.js';
const wall = makeIceWallMaterial(THREE, { w: 12, h: 18, seed: 7 });
const snow = makeSnowMaterial(THREE, { repeat: [10, 3], seed: 8 });
const bowl = makeGlassTransmissionMaterial(THREE,
  { tint: [0.83, 0.16, 0.16], radius: 1.52, nested: 25 });
bowl.userData.setGlow(0.8); // 演奏辉光
```

失败模式：emissive 均匀回填=发光塑料（光池须局部）；衰减距离随
尺寸缩放=厚薄同色；只回收饱和不守亮度=R4 过暗；色散 scale 过大
整面彩虹（棱镜量级误用器皿）；glint 阈值过低=星空雪；嵌套真透射
碗互相消失未声明（spec 8，靠 rim/hub 读嵌套）；r160 色散注入
chunk 字符串漂移时 userData.dispersionPatched=false 须查。
诚实边界：冰墙近似档无折射采样；透射屏幕空间单次、无多重内反射；
色散 RGB 三射线非光谱；像素场颜色 tuned 待 held-out 标定；
真实 GPU 帧时间 UNVERIFIED（SwiftShader）。

## 验证记录（2026-12-17，rerun11/material）
- R1 ice-cathedral 变体 vs 终版 base 同机位 960×600：meanL
  .306→.314、mid .619→.674、cold .868→.871、hiSat .112→.095
  （光池局部化代价）、draw 181 不变、errors []。
- R2 glass-armonica 变体 vs base：meanL .321→.358（守亮度，
  R4 过暗未重演）、hiSat .0014→.0031、bright .024→.023、
  draw 270、errors []；剂量阶梯 dose1-4 见 log。
  详情 validation/rerun11/material/log.md，无独立评审分数。
