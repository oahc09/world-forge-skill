# asset-detail @approx PARTIAL 程序化资产精细度管线

> Unity VFX round6 沉淀（2026-12-20）：骨架成立后地板维卡在资产精细度
> （柱光滑死黑/石板棋盘/碎块玩具/水晶塑料），本件把「投入资产」做成
> 可分档、可测的管线。纯程序化原创，零外部资产、零 AI 贴图。

## 档位（assetPlan）
- `base` 现版：512 纹理、无几何/光影增量，默认不改变任何画面。
- `tex` 纹理档：1024 同源 PBR 四图 + 主体纹理 + 粒子 detail 提升。
- `hi` 全档：tex + 真几何（凹槽/位移/细分/多叶）+ 光影（补光/接触
  AO/阴影图 4096/bloom 与分级微调）。
- declare 顶：desktop 三角 1.5M / draw 300，`sceneCounts(root)` 实测。

## API
```js
import { assetPlan, hiPbrMaps, makeVortexTexture, makeCrystalInclusionTexture,
  makeEmberTexture, makeBoltTexture, makeErosionAtlas,
  flutedShaftGeometry, displacedSlabGeometry, fracturedShardGeometry,
  grassClumpGeometry, sceneCounts } from './asset-detail.js';
const maps = hiPbrMaps(THREE, { kind: 'stone', size: 1024, seed: 23,
  base: [0.2, 0.185, 0.17], mossK: 0.4, roughBase: 0.92 });
const mat = new THREE.MeshStandardMaterial({ ...maps, roughness: 1 });
```
- `hiField(kind,size,seed)` 纯核：周期网格 fbm 多倍频（8–256 格）+
  裂纹随机游走分叉+苔+磨损，同源 height/moss/crack/wear/lowH 四场，
  kind = stone/slab（板缝下沉）/rock（岩层）/metal（拉丝+铜绿）。
- `hiPbrMaps`：color（SRGB）/normal（Sobel）/rough（磨损变滑、苔变糙）/
  AO（低频腔体+裂纹）四图同源派生；mip 开、aniso 8、数据图线性；
  1024 默认，2048 可选（生成成本随面积涨，近景 hero 才开）。
- 主体纹理：`makeVortexTexture`（多臂丝缕+边缘断续+中心纵深）、
  `makeCrystalInclusionTexture`（生长纹+裂纹亮脉+气泡）、
  `makeEmberTexture`（暗岩+裂纹熔光，map/emissiveMap 同图）、
  `makeBoltTexture`（纵向丝缕+节点）。
- `erosionAtlasField/makeErosionAtlas`：4×4 多变体侵蚀 sprite 图集
  （烟/焰/火星/尘各 4 变体，变体均值两两可分，单测锁）。
- 几何：`flutedShaftGeometry`（真凹槽半径调制+entasis+崩边+断顶）、
  `displacedSlabGeometry`（顶面位移+倒角下沉）、
  `fracturedShardGeometry`（detail1 位移+面法线破裂面）、
  `grassClumpGeometry`（9 叶弯曲叶面+叶尖透光顶点色）。

## 接入点（round6）
- `vfx-stage` `asset` 选项：柱/石板/祭坛/碎石/火盆金属四图，hi 档
  凹槽柱身/位移石板/多叶草/远山 detail/补光与阴影图。
- `vfx-recipes` `makeVortexDisc/makeHealCore` `asset` 选项：涡旋纹理
  叠加+星尘纵深、水晶内含图+transmission/thickness/attenuation。
- `vfx-forms` `makeFireballShell` `asset` 选项：余烬纹理碎块，
  hi 档破裂几何+增密。
- demo `?asset=tex|hi|final` 切换，默认 base（final=hi 骨+地板维病灶修复+克制光色，round6 第二阶段候选）。

## 失败模式 / 边界
- 纹理档只骗光照不改轮廓：柱凹槽必须 hi 几何档才有剪影，tex 档
  凹槽只在法线里（近景仍读光滑），选档时声明。
- 1024 四图 × 多材质 CPU 生成为秒级（headless 实测见研究原件），
  同 kind+seed 应共享 maps，勿每 mesh 一份。
- aoMap 共用 uv channel 0（three r152+）；几何 UV 乱则纹理乱。
- transmission 在 SwiftShader/低端 GPU 成本高且效果与真 GPU 不同，
  真 GPU UNVERIFIED；降级先关 transmission 保内含图。
- PARTIAL：候选图未独立盲评（round6 第一阶段），不宣称达 4.0。
