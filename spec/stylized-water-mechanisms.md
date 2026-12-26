# 风格化水机制提炼（dxu/wobble-fx stylized-water，MIT）

来源：https://github.com/dxu/wobble-fx/tree/main/stylized-water
（commit 2b83681，2026-12-25）。分母：全仓 192 文件 94MB；
stylized-water 57 文件，其中自研代码 17 文件约 3031 行
（docs/*.mjs+waves.js+index.html）全文只读，README 全文；
vendor Three.js/addons/meshopt 约 9 万行第三方只结构读未逐行；
Poly Haven 扫描资产（gltf/webp/bin）与 cover.jpg 二进制未读、
不入包；style.css 未逐行。未运行、未构建、未复制代码/数值表/
looks 预设。MIT 只学原理原创实现 detail/stylized-water，
未实渲，PARTIAL。本件是 realistic-water/water-shader-lab 的
续作：水光学与分层巡游已有（spec/water-rendering、
water-lab-mechanisms），只补风格化增量。

核心一句话：九种风格不是九套 shader，是一套水 + 一份
119 项设置表；look 只是相对默认值的稀疏差分。焦散同一
细胞场靠 lift/jitter/walls 三个旋钮改语义：床面阳光→
表面泡沫→霓虹网格→熔岩裂缝→冰裂纹。

## 1. Look = 稀疏差分，设置表生成一切
settings 表每项 key/label/default/min/max/step/hint 一行，
uniform 声明、面板滑杆、look 滑动过渡全由表生成；加设置
只加一行+shader 按名引用。look 只列与默认不同的项，
默认项即写实水（lookDeltaAudit：未知 key 判错、差分计数、
默认值复现基线）。12 个主滑杆对所有 look 相同、位置即
风格指纹，其余按组折叠，look 的 3 个情绪色置顶。
反模式：每风格一套 shader/一份全量参数拷贝，改一处漏八处。

## 2. 焦散语义重映射
同一 Voronoi 细胞边场（F2-F1）：lift 0 投床面是聚焦阳光，
lift 1 抬表面成 paint（≤1 是颜料、>1 溢出成光）；
jitter 0 细胞对齐成霓虹网格，jitter 大自然不规则；
rough 把线锯齿化成裂纹；walls 沿视线步进查细胞跨越，
把线挂成冰层裂缝墙；under 第二层在表面下重画一遍。
causticRoleAudit 机械查角色单调：lift 增床面份额降、
表面份额升；jitter 0 网格度最高。反模式：为每风格新写
一套图案函数，图案与语义绑死。

## 3. 像素足迹守卫（fwidth 封顶）
线宽/锐度按像素足迹封顶：表面焦散 sharp=min(sharp,
0.85/fwidth) 防远岸线细于像素；细焦散远处先淡出防碎点；
等高线足迹过大时退化为均值防摩尔纹；火花太小时平均化；
粗糙层逐层在细于像素前停。footprintGuard：有效锐度
≤像素上限且随足迹增大单调降。反模式：固定锐度全屏，
远景闪烁碎点。

## 4. 浮盖层（crust）与破裂清盖
浮岩/雪/浮萍是同一 billow 阈值场：crust 控覆盖率，
broken（泡沫/坡度）把盖推开——溅水清出路径；split 控
焦散能否穿盖裂出（熔岩裂缝发光 vs 雪盖全遮）；pieces
把片状盖打成整块小圆片（浮萍），sheet 模式随波弯、
pieces 模式整块骑浪。coverAudit：覆盖随 crust 单调升、
随 broken 单调降、split=0 时焦散不穿盖。

## 5. 九点波求解与视觉限幅分离
481×481 高度场，9 点 Laplacian（边邻权重 4×角邻保圆），
k=(c·dt/dx)²，120Hz 两子步保稳定；retention 逐格由
岸距×水深定（岸边吸波防反射）；限幅 h/(1+2.8|h|) 只用于
绘制与接触，原始时间片不动供下一步。waveAudit：常数场
Laplacian=0、k 超 CFL 上限判不稳定、限幅单调有界且
小信号近恒等。flow 只缩放 swell/焦散/泡沫漂移时钟，
球与点击的波速独立——冰 flow=0 冻结漂移但球波仍在
（flowClockAudit 两时钟分账）。

## 6. 局部 patch 上传与 tile 对齐
CPU 脉冲只脏一小块：上传脏区与上一脏区的并集（刚安静
的格也要以零送达 GPU），且按 16 格 tile 对齐——部分
覆盖 tile 在某类 GPU 上约 3% 读到垃圾且随波扩散全池。
patchUploadAudit：上传区 ⊇ 本次∪上次、边界 tile 对齐、
空脏不上传。反模式：只传本次脏区、任意矩形直传。

## 7. 冲击动量配对账
一次冲击三段配对：中心下压+环状抬升（体积守恒）、
0.49 周期回弹上推、1.0 周期等量下压收尾，不注入净
动量；泡沫是含气状态量逐 tick ×0.934 衰减。impactLedger
查三段符号与量级配对、净冲量≈0。移动体前半压后半
稀疏、船首波双扇。反模式：只下压不回弹，池面越点越低。

## 8. 水片应变破裂与滴继承
溅水片 192 列×17 行材料网格：逐点强度场预置薄弱点，
当前面积/初始面积=拉伸，margin=强度-年龄-0.008·拉伸
单调递减，margin 过零撕裂，撕下滴继承该点真实位置与
速度（非随机重生）；唇部 beading 额外生滴。sheetAudit：
margin 单调、拉伸大先破、滴速度=片速度。已有
water-lab sprayPhase 三态，本条补应变定量账。

## 9. 深度二阶差描边
描边不用颜色边缘：深度缓冲在平面上线性、只在折面/
剪影弯折，二阶差分大处即线。depthEdge：平面二阶差=0
不描、折面描、远景归一。反模式：颜色 Sobel 把纹理
细节全描成线。

## 10. 滑动过渡可打断
look 切换 1.6s smoothstep 滑动全部设置；中途选新 look
从当前屏上值出发不跳回；用户拖某滑杆，该 key 立即
退出滑动归用户。slideAudit：打断后该 key 不再被滑动
改写、其余继续、终点精确等于目标。reduced-motion
滑动时长 0 直接到位。

## 11. 镜像反射的覆盖回退
平面镜像斜近裁剪只反射水上几何；陡波面反射方向超出
镜像覆盖时混入同一全景图（光照与反射同源）；ruv 近
边界向 calm 位置回退防拉伸。mirrorAudit：坡度大回退
份额升、边界处偏移收零。镜像只在 mirrorStrength>0
时渲染，省一整遍场景。

## 边界
未运行源仓、未实渲、无真 GPU：九 look 画面质量、481²
GPU 求解帧时、Apple tile 垃圾率（作者自述约 3/100）
均未亲验。119 项设置与九 look 数值未抄，纯核只证
机制账成立。资产扫描不入包。
