# GameDev-AI 增量二：雪轨与封面保真（PARTIAL）

来源：csdjk/GameDev-AI（MIT）HEAD 7d0096a 对照已吸收基线 2377e42。
判定：无确证新机制条目——Featured 的 Snow Trails/Point Cloud/
Rain Ripples 是已登记 162 Unity/URP studies 三件被精选展示，
属曝光升级非新分母；雨涟漪/点云出生账已有不重做；模型替换预览
与 replay kit 是宿主工程（显式上限 64MiB/30万顶点/50万三角、
Draco 不支持、锁定/撤销语义登记在此不落地）。
唯一值得补的已登记项：雪地可变形轨迹（证据仅标题+README 一句，
机制细节未亲核，按通用机制原创 detail/snow-trail，不冒充该 demo 实现）。

1. stampTrail：胶囊段压痕，中心下陷、边缘隆起， displaced 体积守恒
   不凭空消失；压痕不穿透雪深。
2. trailAudit：压前/压后总体积对账+最小雪深。
3. coverFidelity：封面与首帧平均色误差 ≤4/255 的保真门（源仓旧审计
   候选，非本次新条目），超差判封面与实机不一致。
PARTIAL：未亲核实现、未实渲；反例最小化回填登记未做（验证层候选）。
