# One Square Metre 一平方米触感小景（PARTIAL）

来源：one-square-metre.lazypers.chatgpt.site 本体文本只抓到标题+
「01 03 / Wash Day」，玩法据 VibeGamer 介绍页核（2026-12-22 发布）：
三件 Three.js 研究共用一块悬浮一平方米草皮——Wash Day 扫风过草+
拽晾衣绳上的亚麻床单/红围巾；Thaw Line 慢描融霜出露痕、按住
催橙花、霜会合拢；Seed Vault 画圈起风涡升翅果种子、侧 flick
散开。鼠标/触摸/WASD+Shift，快捷键补记（快照 2026-12-25 介绍页复核，计数口径=介绍页文本、作者自述）：1–3 切景，风力与 Light/Fine/Ultra 画质三档，M 静音、H 藏 HUD、P 出高清 PNG。未实机、作者与许可未
证实，只学思想原创 detail/tactile-patch。

## 分工
草/植被、布料、天气霜雪、粒子种子、音频已有不重做。缺的是
「手即天气」的触感账与固定面积约束：
1. gustBend：扫风弯草按距离平方衰减，涟漪延迟=距离/波速，
   不是整片同时倒。
2. clothTug：拽布位移被钉边吸收，钉处应变峰、自由边位移峰，
   松手过冲、应变超限判撕裂风险。
3. thawStep/blossomReady：慢描才融（停留量随速度反比）、快扫
   几乎不融；霜指数回冻；开花要停留累积且霜已退，两个条件
   缺一不可——和霜赛跑是核心张力。
4. seedVortex/flickScatter：画圈角速度→切向速度→升力/重力比
   过 1 才升空；侧 flick 把旋转换成散，阈值双门。
5. patchBudget：面积锁死 1m²，画质档=草叶数上限账，超档
   必须别处砍，约束本身是设计（小而密胜大而空）。
6. breezeGain：风声增益跟手部能量平滑，静止归零，不常驻
   循环噪音冒充反应式音频。
PARTIAL：未实渲未试玩，参数起始带，介绍页数字不作定数。
