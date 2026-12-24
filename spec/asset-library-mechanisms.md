# 外部资产库接入机制（Charge Open Movie Library 介绍文提炼，PARTIAL）

来源：MODELING HAPPY 2026-12-23 介绍文（modelinghappy.com/archives/73345），
Blender Studio 短片《Charge》素材库：原分两包、CC BY，现合并一包、
改 CC0（免署名、可改编商用），经 Blender Extensions 搜索安装。
内容：工厂设备/工具小物（锤/螺丝刀/扳手）、沿墙配管与格栅/木地板
等建筑件、按材质分拣的废料零件+预组装件、锈/木/金属/混凝土材质、
烟/爆炸/火花/弹着冲击/火焰特效。只读介绍文，未下载资产；
资产本身不进包（包内 0 图、零依赖不变），只学接入账，原创实现
detail/asset-library。

## 与已有覆盖的分工

- 路线 F 真实数据锚定的许可分级（representation-routes）管「能不能用」；
  本件管「用了怎么入账」：逐件清单、依赖闭包、组装展开、入场归一。
- production-governance 管生产期去重/回收/内存；本件管外部库进门前审计。
- visual-reference-library 管参考图采样；外部 3D 资产不是参考图，
  入场后仍走 1.6 对象规格与四关，资产精细不豁免轮廓/结构关。

## 五件账

1. **许可逐件判定** licenseGate：包级 CC0 声明不代替逐件核对
   （一包里混入第三方件是常态）。CC0 全放行免署名；CC-BY 须署名；
   NC 商用 block、ND 改编 block、SA 改编同许可；未知许可 block 不猜。
   判定输入是实际用途（商用/改编/再分发），不用途不预判。
2. **清单审计** auditLibraryManifest：每件 id/kind/license/source/
   version/hash 齐才可复现可回滚；kind 五类 prop/kit/assembly/
   material/vfx-cache；非材质件 units 须归一到米；仿真缓存
   （烟/爆炸）额外须 frameRange+fps，时间轴对不上就是错位特效；
   deps 闭包逐项查，贴图/材质未随包当场报，不等渲染时才发现粉紫。
3. **预组装展开** expandAssembly：废料预组装件是双刃——省拼装，
   但三角数与实例数藏在组装里。展开成叶子计数+三角预算进
   declare 顶账；嵌套可、成环抛错、空组装抛错。
4. **材质配额** materialQuota：废料按材质族（金属/木/锈…）配额
   最大余数法精确分配，总数不漂；散布位置仍走既有散布纪律，
   配额只管构成比，不管摆位。
5. **入场归一** normalizePlan：源单位→米缩放、Z-up→Y-up 轴映射
   显式声明；实测尺寸与预期差 >3 倍报尺度疑错（cm 当 m 是
   资产入场第一大坑），不静默缩放冒充。

## 纪律

- 外部资产入场声明来源/版本/hash 进 declare assetRoute，
  混合体逐项列（SKILL §3）；CC0 免署名不等于免入账。
- 资产库更新（合并包/换许可/新版本）按版本钉住，升级走
  清单 diff，不静默跟随 latest。
- 特效缓存（烟/爆炸）是烘焙结果不是机制：帧率/帧段/尺度
  三账对齐才可用，换机位穿帮风险声明 PARTIAL。

PARTIAL：未实渲、未真下载该库核对逐件许可与单位；
Blender Extensions 安装通道是宿主工程，不进规格层。
