# 镜头、滚动指挥与指针交互（MengTo/Skills 吸收，MIT）

来源：3d 镜头类 + web-design 滚动/指针族 + procedural-film。数值作者自述标 tuned。

## 1. 物理镜头
传感器门36×20.25mm，fov=2·atan(sensorH/(2f))；焦距/机位/焦平面/光圈四者独立，dolly 改透视、zoom 只裁切（验收24→58mm不移机近远对齐不变）。焦点取 view-space depth（欧氏使焦平面落主体后）；薄透镜模糊∝f²与倒数深度差，带符号半径分前景/背景，gather 拒绝跨锐边远样本、前景覆盖外扩、焦内全分辨率回合成；maxPx≈height*0.013、半径按目标缓冲像素重算。鱼眼 dolly-zoom：spread=1+0.72w、主体向量除spread、tan(fov/2)乘spread保主体尺寸、curve=0.30w²、每帧从保存机位重建防累积。
第一人称：gaze 与 eye 分开 key，眼先转躯干迟几帧；平移=视差、FOV=变焦不可互替；目标存道具局部坐标；smoothstep 仅自包含 push，跨剪辑续动用端点速度非零曲线。

## 2. 相机所有权状态机
铁律：一个状态机、每帧一次最终相机写入；输入只发请求，route/orbit/transition 不得各自改相机；新请求从当前姿态替换 pending 不排队。Scroll tour 章节关键帧 CatmullRom 与线性按 arcWeight=sin(lt·π)·0.65 混合（路点权重0构图精确、段间成弧）；阻尼1−exp(−6.8dt)；mood 分段插值+userLockedMood；PMREM 预热（首次同步200–700ms冻结）、阴影每10帧刷、DoF 深度 pass 前关 shadowMap 并 finally 恢复。Orbit inspect：hover 倾斜 az±0.30/el±0.09、pointerdown 与 inspect 冻结倾斜（否则100ms点击目标移6px致落空）；点击<6px且<600ms；取消精确回原姿四位小数验证。Virtual tour：路线键存 progress/pos/target/fov 与页面高度解耦；世界状态由 route 坐标派生不用定时事件（seek 后门关相机脸）。

## 3. 滚动指挥 scroll conductor（落地页三维骨架）
scroll 位置是唯一状态，派生而非累积；exact progress 管导航/无障碍/门控，smoothed 只管相机视觉，两者分离。章节是数据台账（camera/light/fog/focus/assets/responsive），只换文案不换空间关系的章节拒绝。DOM 承载语义 canvas 承载场所，关文案3D帧仍须有意义。数值：4–8章、damp(smooth,target,5.2,dt)、scrub0.8–1.4且 ease:"none"（scroll 本身是计时）、dwell平台约1.15屏、章节索引 f<0.39 翻转、快跳只演最后一程。验收：慢/快/反向/拖条/锚点/深处刷新/resize 逐段走；20个u值正反直跳reload可见样式签名全等；隐藏章节 visibility:hidden+inert（opacity0仍可聚焦是缺陷）；reduced-motion 跳已构图章节帧。预算包络：DPR移动1.25–1.5/桌面1.5–2、可见三角150–300k/500k–1.2M、draw50–90/90–160、阴影光1–2/2–4、首屏3–6MB/5–10MB、帧时≤16.7ms。

## 4. 单相位场景组织
建造/平面图入场/扫描/四季/巡游由一个归一化状态驱动全部子系统，终点严格回原场景。建造：件ID+最终变换+travel+start、支撑定序、线框领先实体（wire0.17/solid偏移0.055时长0.16）、phase=1偏移全零同机位比对。平面图：4幕单时间轴6.8–7.5s、1:1世界坐标、铰链折 pivot在真实折缝、波前 clay→PBR、终点FOV 0误差交接、5个确定性截图检查点。四季：四权重和1、阻尼1−exp(−1.4dt)、每帧从基值×权重求解（逐帧染色必漂移）、积雪须暴露掩码、季节与时辰天气解耦最终光照只派生一次。溶解：实体粒子同蚀刻函数静止位求值、面积采样、偏移×曝光精确归位、拾取打完整网格。

## 5. 指针交互法则
粒子按行进距离发射不按定时器（实测同路径慢/快1885 vs1738=1.08×，定时2537 vs1545=1.64×；验收快慢计数比≤约1.1×）。指针只写归一化坐标、阻尼在帧循环、矩形 ResizeObserver 缓存（pointermove 里 getBoundingClientRect 是帧尖峰）、离开重入重置上一点防拉桥。trail间距7px寿命1.6s单帧上限14；mouse-orbit alpha=1-(1-0.055)^(dt*60)帧率无关、近组yaw0.055/pitch0.026远组0.030、lookAt跟随0.42；flashlight未clamp局部坐标使相邻卡共享光源；reveal半径桌面260px。

## 6. 手部接触与角色
先摆物体标对置接触点；父级变换下两点都转local再相减；第二接触靠屈指/腕转修正（整体平移脱开第一点）；所有权单transform、释放保世界变换；检查五时刻+临时侧视。重定向 D=C·Rpose·Rrestᵀ·Cᵀ、四元数反极连续化、planted期移动鞋底定踝；验收边界：通道检查不测脚滑，须着装面独立验。布料分区自由度、XPBD114节点192Hz×9迭代、姿态时钟与风时钟独立。

验收：镜头对齐不变性、相机单写者、scroll签名等值、指针快慢比、接触五时刻帧。

## 7. 相机飞行交付契约（2026-12-19 Astra Worlds）
世界交付标准是「能被拍」不是「能看截图」：飞行时长预算开工前声明（20s 单飞行/72s loop/九镜头组三档参考，作者自述非定数）；镜头表逐镜登记（起止姿态/时长/揭示对象），与 §3 章节台账同构合并；揭示语法：建立（语境全景）→接近（主体）→环绕细节（符号锚点特写）→拉回语境，loop 须闭合（首尾姿态/速度连续）；walkthrough 提交级 ≤3min。验收：飞行全程主体不丢、锚点逐个入画、loop 接缝无跳变；只交静帧不交飞行判 PARTIAL（静态原型除外）。世界包契约：自包含禁 CDN、preview 图、包体上限声明、沙箱可运行；previs 分工（世界定布局/相机、视频模型给 look、stand-in+character sheet 保跨镜同一人）为下游选项，未实测 PARTIAL。

- 画廊回指针：跟随手感/防穿地/前馈与负空间取景见 spec/astra-gallery-mechanisms.md §6（生成件 systems/camera-feel，PARTIAL 单测/未实渲/未独立评审），世界包外壳/降级/回放惯例见 §8（detail/delivery-kernels、detail/software-raster，PARTIAL）；相机所有权与 §7 交付契约仍以本文件为准；包体双账已裁决（画廊 §15 第 4 项）：§8 大包体数字是带作品号的描述性观察、永不升格为许可，首屏包络（§3）为默认规范带，总包体上限逐项目 declare 声明、超首屏部分须分块/懒加载。
