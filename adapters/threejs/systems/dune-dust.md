# systems/dune-dust @approx PARTIAL 沙丘尘墙骨架
> 规格:spec/coverage-gaps.md §3。状态 PARTIAL:已实渲标定2026-12-17(§5)/未独立盲评。
- 病灶:沙漠题只有 sand 材质,对称正弦丘读雪堆。本件:高度场非对称剖面(迎风缓升/背风滑落面近休止角/锐脊蜿蜒+沿脊振幅调制+风纹)+坡向顶点色;尘墙确定性粒子云(密度底部偏重+解析湍流+前锋自相似推进)+三层 slab 体积近似。风沿+X,脊线大体沿 Z。
- API:`dunePlan/duneProfile/duneHeightAt/duneShadeAt/duneAudit`、`dustWallPlan/dustAlphaAt/createDustWall/stepDustWall/dustWallAudit` 纯函数核;`makeDune(THREE,o,mats)` 返回 mesh;`makeDustWall(THREE,o,mats)` 返回 `{group,state,plan,step(dt),audit()}`;`makeDuneDust(THREE,o,mats)` 组合返回 `{group,dune,dustWall,step(dt)}`。
- 参数起始档 derived/estimated:默认 H8m/λ64m/crestAt .76 得迎风最大坡约14°、背风约30°(审计函数复算);H/λ≲0.13公式带(迎风/背风坡角两式同界,超带读悬崖)。尘墙起始位置走o.originX(step覆写group.position.x真bug已修2026-12-17);粒子圆形软边贴图+slab alphaMap羽化(无贴图读方块/墙板已修);count墙面每10m²≳1粒。材质 sand 类,uv 8m/tile 起始档按 tileMeters 反推。
- 边界:无风沙输运/脊线迁移、slab 无真体积光照自阴影、粒子非软粒子深度淡出(叠 particle-system)。单测 tests/coverage-gaps.test.mjs 沙丘尘墙段(含剖面脊点连续回归)。2026-12-18 天空竖直硬缝回修:隔离渲染证主因在 skybox 宽辉光/云透光高指数陡降+饱和平台(已降指数压增益),尘墙侧缘密度阶跃为叠加项——粒子 z 侧缘 asin 渐隐+前锋羽化带、slab 侧/顶/底面 alpha 置零(只留前后大面,消除穿层数阶跃)。
