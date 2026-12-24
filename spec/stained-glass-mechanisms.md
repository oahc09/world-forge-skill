# 彩绘玻璃光传输机制（stained-glass-mechanisms）

来源：iamtechartist/threejs-stained-glass-animals（MIT，Copyright
2026 Techartist，commit fdc8928，2026-12-22 建仓）。只读源码文本
深挖，未运行、未复制代码/资产/常量。动物与石件为 Tripo 建模 +
Blender 骨骼动画资产（许可证覆盖模型与纹理，品牌名/logo 除外），
本规格只提炼机制，原创实现 `detail/stained-glass` 纯核。
效果层 PARTIAL：未实渲、真 GPU/帧时 UNVERIFIED，参数为起始带。

## 0. 一句话原理

彩绘玻璃场景的光不是「一盏方向光 + 阴影贴图」，而是**光先被
孔径墙染色、再被室内物染色**的双层乘积；玻璃体本身是可拆的
片集合，片既是材质单位、装配单位，也是投光单位。同一份片数据
（片 id/随机/铅条掩码）贯穿表面着色、阴影染色、投彩、变形装配。

## 1. 对照覆盖（已有不重做）

| 源机制 | 包内已有 | 处置 |
|---|---|---|
| 透明介质 Snell/Fresnel/吸收 | transparent-media、thin-sheet | 已有 |
| 焦散能量网格 | caustic-grid、caustics | 已有 |
| 身份守恒元素变换 | identity-morph | 已有（本件补片级切体） |
| 步态相位/滑步 | animal-gait、leg-locomotion | 已有 |
| 水面高度场/平面反射 | water-heightfield、planar-reflection | 已有 |
| Bloom/ACES/后处理链 | post-system | 已有 |
| 光视角双层染色光图 | 无 | **补 §2** |
| Voronoi 铅条片场+逐片随机 | 无（pattern-texture 非片语义） | **补 §3** |
| 按铅条切体+逐片装配编排 | identity-morph 只有元素池匹配 | **补 §4** |
| 玻璃体投彩球极幻灯 | 无 | **补 §5** |
| 体积步进非均匀步+相函数分账 | shot-elements 有体积降级预算，无步进账 | **补 §6** |
| 静/动光图缓存失效 | production-governor 有回收，无光图账 | **补 §7** |
| UI 厚玻璃控件折射 | ui-and-motion 有玻璃控件，无 SDF 折射账 | 登记未做 |
| 程序化音景/玻璃铃 | audio-scape | 已有（听感 UNVERIFIED） |
| 相机五机位/巡游暗场切换 | camera-and-interaction | 已有 |

## 2. 光视角双层染色

- shell 层：孔径墙（玫瑰窗/侧窗）从光源方向渲染成图，石黑、
  玻璃染色、洞白；接收点投影采样，mip 软度随离墙距离线性
  展宽（有限太阳角径半影代理，`shellLod` 起始带须标定）。
- inside 层：室内遮挡者从同一光向渲染颜色+深度，石黑、玻璃
  自身染色；接收点深度严格大于遮挡者+bias 才吃染色
  （`occluderTint`），同深判受光防自阴影 acne；多 tap 平均
  软边（`occluderTintPcf`）。
- 合成 `stainedIncident`：光色×shell×inside 分量乘积；tint
  分量 >1 抛错（增益进光色账，不许染色层偷增能）。
- 玻璃体染色账 `glassTint`：底色^gamma×gain 钳 1，铅条处
  乘 (1-leadBlock×mask)；gamma<1 因透射比反射亮。
- 失败模式：bias 太小自阴影条纹、太大漏光穿墙；shell 分辨率
  不足时窗格糊成色块（软度带与分辨率须同账）；双层都采样
  同一玻璃会双重染色（孔径玻璃只进 shell，室内玻璃只进
  inside，归属须声明）。

## 3. Voronoi 铅条片场

- 周期 Voronoi F2−F1 为到铅条距离代理，`paneField` 出
  leadMask/片 id/逐片倾斜/色深/条纹角；随机由片 id 哈希
  派生，与采样顺序、RNG 流无关（确定性）。
- 铅条占幅 `leadFraction` 审计：占幅过高画面碎、过低不读作
  铅条玻璃；起始带为经验值，须实渲标定，不作定数。
- 逐片倾斜使片在运动中依次闪光（法线扰动有界 ±0.5 哈希量
  乘宿主系数）；色深分布偏暗（depth 幂律）防全片同亮。
- 失败模式：UV 拉伸区片形畸变（须按表面米制缩放 cells）；
  周期环绕在 UV 接缝处片 id 跳变（接缝须藏或声明）。

## 4. 按铅条切体与装配

- `cutBodyIntoPanes`：三角按质心 UV 片 id 归片，顶点按
  (原顶点,片 id) 分裂（缝点双份），并查集得片连通分量，
  每片出质心/法线/三随机/序坐标。三角数守恒、每三角三顶点
  同片为审计不变量。
- `paneAssembly` 纯函数：释放时刻=base+spread×序坐标+
  jitter×随机（鼻端序坐标小先装），k=smoothstep，位置
  home→body+sin(πk) 弧隆起；热账：落座前升、落座峰值、
  指数冷却（熔铅）；goes 反向回窗。renderAt(t) 口径可乱序。
- 失败模式：片数与三角密度不匹配时大三角跨多片归属任意
  （质心采样误差，须细分或声明）；装配中途片穿墙（宿主须
  钳制玻璃面一侧，本核只出编排账）；序坐标轴选错装配方向反。

## 5. 玻璃体投彩幻灯

- `castSlide`：接收方向球极投影（正下中心、无缝、近地拉伸
  自然），分母钳制防天顶奇点并显式报 clamped；衰减
  (1−(r/reach)²)²，LOD 随距离增；facingYaw 使投彩随身体转。
- `castMix` 平光↔幻灯混合账；slideWeight 域外抛错。
- 失败模式：幻灯图与本体片色不一致读作贴花（须同色板派生）；
  reach 内无遮挡投彩穿墙（近似声明，远距离衰减掩盖）。

## 6. 体积步进分账

- `volumeMarch`：步界 t0+(far−t0)u^1.5 近密远疏，透射
  T 连乘、内散射 ΣT(1−st)L；`hgPhase` 前向散射钳制防
  正对光源爆值。光束颜色须与 §2 同源（同一 shell/inside
  采样），否则光束与地面色块对不上——这是本作最关键的一致性。
- 失败模式：步数不足条带、深度边缘漏光（须深度感知模糊，
  宿主件）；密度场与几何无关时光束穿墙（须空间掩码）。

## 7. 静/动光图缓存

- inside 光图静物层只渲一次缓存，每帧拷贝静层叠动层
  （`lightCacheFrame` 出操作账）；静物变更显式 invalidate，
  忘失效=染色过期且无报错，账本计数供审计。
- 失败模式：动层深度与静层拷贝顺序错（动层须后绘且深度
  测试对静层深度）；拷贝格式/深度纹理不可拷贝平台须回退
  全渲并声明。

## 8. 登记未做

- UI 厚玻璃 SDF 折射+色散边（post 内控件玻璃）：与
  ui-and-motion 合并评估后点名再开。
- GPU 编排（多 pass 材质注册表：main/mirror/sun/lan/inside
  五图材质分派）：宿主工程，本核只出账。
- 资产管线（Tripo/Blender 骨骼、片纹理烘焙）：外部资产，
  不进规格层。
