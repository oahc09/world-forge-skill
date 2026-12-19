# systems/cloth-system @approx PARTIAL 布料 verlet/XPBD 骨架
> 规格:spec/coverage-gaps.md §1(五组/选型/失败模式/验收)。
> 状态 PARTIAL:已实渲标定2026-12-17(§5)/未独立盲评,跨题视觉 UNVERIFIED。
- 病灶:此前只有 organic-surface membrane 解析薄膜,布料题无风响应/垂坠耦合。本件:粒子网格+结构/剪切/(可选弯曲)距离约束,verlet 积分+XPBD 柔度投影,钉扎 top/corners/left/none,重力+确定性风场(基风+空间相位阵风),固定 dt 子步步进逐位可复现,可选地面平面钳制。
- API:`clothPlan(o)`/`createClothState(plan)`/`stepCloth(state,dt,env)`/`clothAudit(state)` 纯函数核;`clothGeometry(THREE,plan)`+`updateClothGeometry(geo,state)` 网格更新接口(只写 position+重算法线);`makeCloth(THREE,o,mats)` 返回 `{mesh,state,plan,step(dt,env),update(),audit()}` 非裸 mesh,add 时取 `.mesh`。
- 参数起始档 estimated:`cols/rows` 按褶皱波长反推(每波长≥6 格),`substeps` 8 起(刚度上限由子步决定非迭代),`compliance` 旗帜/窗帘 1e-7..1e-5、软垂坠 1e-4..1e-3,`damping` .015。静止帧先预沉降数十步。标定2026-12-17(spec §5):风量级|wind|≈0.5-1.0g满张、<0.35g读平板;corners双角承重substeps12-16+compliance1e-6..3e-6(maxStretch1.03-1.05,substeps8达1.48-1.96橡皮);bend横幅/旗默认关垂坠开;风斜交布面+光位声明。
- 边界:无自碰撞/场景碰撞(仅 floorY 平面)、无撕裂缝线拓扑、风为解析场非气动耦合;材质叠 fabric 类,透光薄布叠 thickness-volume。单测 tests/coverage-gaps.test.mjs 布料段(钉扎漂移0/拉伸有界/风偏转 bypass/确定性)。
