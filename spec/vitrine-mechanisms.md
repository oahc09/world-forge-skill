# Vitrine 机制提炼（PARTIAL）

来源：felixpy/vitrine（MIT，Copyright 2026 Felix Yang，commit 41159a4，
2026-12-19 只读文本三线深挖：5 技能约 3970 行 references + 五场景
276 文件/约 5.9 万行源码，未运行其代码）。上游引用（Afterlight/
AnyWater/Cloud Lab 等）不在其 MIT 覆盖内，只学机制不搬代码/常数/资产；
瓦片数据源端点不照搬。全部生成件原创实现，PARTIAL，未独立评审，
真 GPU UNVERIFIED。经验阈值（clip/banding/flicker/LUFS 等）为作者
自述未校准，不写成硬门。

## 0. 评估结论

Vitrine 骨架是诊断方法论而非效果配方：按可观测误差选表示、先问
「存的是什么量」、单变量隔离+留出验证、找第一个有损环节、source
notes 溯源。效果层（水/云/post/阴影）与本包大面积重叠；真增量在
存储量语义与缓存失效、光栅 portal、平面反射、斜率矩过滤、接触
事件账本、声音传播、A/B/repeat-A 比较、飞行辅助、离线资产管线。
本轮落五件纯核（下），其余登记为规格纪律或按需吸收。

## 1. 存储量语义（规格纪律，最高优先）

缓存/烘焙前先声明存的量，四类不可混：visibility（遮挡比例）、
irradiance（入射辐照）、outgoing radiance（出射，含 albedo）、
optical depth τ。典型 bug：irradiance 当 outgoing 再乘一次 albedo；
平均 τ 当平均透射（两射线 τ=0/4：平均透射 0.509，非 exp(-2)=0.135，
过滤必须在透射域）。焦散是**替换**未聚焦光照而非叠加（叠加=造
能量），check：ΣEᵢAᵢ=透射通量、压平界面图案消失。缓存依赖键图：
shape→density→visibility→radiance→history 各自 revision，下游只
依赖上游键（与 caustic-grid 失效键纪律同源）。空跳须保守上界，
平均密度 mip 不能当空界。gi/ssgi/volumetric-cloud/caustics 引用
本节声明存储量。

## 2. 观察契约与受控比较（detail/comparison-gate）

每条视觉 claim 调参前写死：claim、证据类型及其限界（照片定不了
单像素材质、测绘图约束尺寸、片段揭示惯性）、matched 变量、
target/control 区、预留 held-out（视角/光/运动）、reject 判据、
成本条件（equal-cost 或 equal-quality）。有参考迁移加三字段：
被保护的原强项、新媒介新增可观察量、同一观察的基线处理；
未证明优势前只叫 extension 不叫 advantage。
A/B/repeat-A：同页跑 A、B、fresh 重跑 A，change 与 drift 分离；
drift 与 change 同量级→INCONCLUSIVE（先查时钟/种子/历史），
control 区变化→未隔离，drift 禁止从 change 相减，单 repeat 不估
噪声分布，完美重复只确立采样像素。pulse 实验（same inputs now,
different pasts）测 onset/峰值/恢复，判别材料持久 vs view-history
ghost。比较器管因果与可重复性，不产 realism 分数（分数归
score-loop）。次级效果两次调参仍不成立→移除复检，不降透明度掩盖。

## 3. 光栅 portal（detail/portal-render）

补 portal-gates 的光栅半边：虚拟相机 = exit·inverse(entry)·camera，
门面 screenUV 采样 RT（离轴投影无需 UV 映射）；双面门 sideDot
带内双渲；渲染时隐藏对侧返回门防递归。本包补原作三缺口：斜切
近平面（Lengyel 推广显式 NDC 端点，GL -1/1 与 WebGPU 0/1 分开，
check 代回原近平面复现原投影）、穿越状态变换（位置/速度/朝向
刚体映射+迟滞防抖）、递归深度与 RT 分辨率按门屏占比预算。
地平线俯仰补偿为经验 hack，非严格几何，标注使用。

## 4. 平面反射（detail/planar-reflection）

补 ssr-system 的屏外/平面半边：反射矩阵+斜切裁剪、湿润度驱动
反射 mip（干糊积水清，单调）、坡度扰动 UV 随粗糙放大随湿润收敛、
Fresnel 加权、图层代理契约（真实物体只进主相机、代理剪影只进
反射相机，双进/双缺为违反）。镜像 handedness 只处理一次。

## 5. 斜率矩过滤（detail/slope-moments）

存 (sx,sy,sx²,sy²) 先成积再建 mip（顺序不可换），方差→有效粗糙度
rEff=(r⁴+k(vx+vy))^¼，k 为标定系数须以闪烁量测标定。与
specular-aa 分工：彼管导数方差，此管 mip 矩。procedural bump 用
物理单位 reliefMeters，解析 check：h=0.4x+0.2y→n=normalize(-0.4,-0.2,1)。

## 6. 飞行辅助（detail/flight-dynamics）

game-assist 非气动仿真：协调转弯 ω=g·tan(bank)/v、滚转速率/加速度
双限幅+阻尼（稳态坡度副翼回中）、短按 authority ramp、反向输入
即时制动、襟翼速度包线、载荷因子→失速上抬、自动驾驶航向误差→
目标坡度。纯核可单测；真实地球瓦片（Mercator/调度/图集双缓冲）
价值高但数据源授权重，按需以 provider 接口吸收，本轮不落。

## 7. 登记不落件（按需吸收，防机制堆积）

- 接触事件账本：变形面逆查询 F(q,t)=p、closing/slip 分解、痕迹存
  接收者坐标、事件 ID 共享粒子/音频/相机——串 water/contact/audio，
  下一轮优先候选。
- 声音传播：portal 近似（到达方向定位可见开口）、空气吸收/遮挡
  三联动、接触驱动 foley、RT60/模态比值表、母带 makeup 补偿与
  离线 LUFS/dBTP 审计——扩 audio-scape 候选。
- Blender 离线资产管线：本包无此域；与零依赖/包内 0 图定位需裁决，
  建议独立可选 adapter（轴共轭 C@M@C⁻¹、float_color AO、coverage-
  preserving mip alpha、量化误差账、首个有损环节对照法），不默认吸收。
- GPU 粒子压实（稳定前缀和+indirect+落点反馈）、云光照同场烘焙、
  surf 状态网格、hero 光学解析代理反射：需先定 WebGPU 档位策略。
- Rapier 物理/骨骼重定向/NPR cel/航电：题材件，按题吸收。
- 标定数据表（米制尺寸/albedo 量级/F0/安息角/土层剖面）：事实数据
  原创重排，标注起始估计实测优先，待 lookdev 规格轮。

## 8. Held-out 验证（本轮）

新题「雨后石板广场双门回廊」CPU 实渲三列（bare/skill/锚规格面板，
包外 validation/vitrine-20261219）：skill 列 portal 门内异景+
积水倒影（平面反射屏外信息）+斜率矩湿石板高光，bare 无 portal
无倒影。解析探针：斜切代回、斜率方差 0.04/0.01、change/drift
判读、协调转弯率。单人自评非独立，真 GPU UNVERIFIED。
