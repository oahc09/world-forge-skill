# MengTo Skills 新增增量（PARTIAL）

来源：github.com/MengTo/Skills（MIT，Copyright 2026 Meng To）只读。
上次吸收 301 技能 6 规格，现目录实测 310，新增 9 件（game-vfx/
character-rig/aaa-realism-persistence/game-bosses/video-to-animations/
procedural-dungeons/review-video-scenes/plan-youtube-tutorial/
create-project-history）。第三方资产/服务不在 MIT 内不吸收，
数值 tuned/PARTIAL，作者测试数字未验证。原创实现 detail/mengto-increment。

## 真缺口三件
1. 程序化地牢审计：路线图连通+环数 edges-rooms+1≥1（无环=单线走廊）；
   身体净空审计（可走格 3×3 腐蚀后 flood，抓桥被捏细）；布局/雕刻/
   装饰独立种子流，存档身份含生成器版本，改装饰不改布局。
2. 反应表面：支撑层图传导（同 XZ 不同甲板分层，跨层只经作者连接边，
   对角边须双正交路）；反应同 tick pending 一次结算不连锁；
   状态寿命与特效寿命分离（电弧短、麻痹可长）。
3. 蒙皮装配审计（审计层非生成）：palette 关节索引≠全局节点号、权重和=1、
   克隆隔离骨骼/mixer、握把 propWorld=socket−R·gripLocal。
登记未做：视频→骨骼双时钟重定时、Boss commit 表小补、项目历史账、
视频剪辑 QA、aaa-realism 只摘困难路线测试与失败优先级（与 score-loop
重复且 AAA 词与 director-protocol 禁令冲突，不整件吸收）。
PARTIAL：未实渲，外部生成服务（Tripo 等）不吸收。
