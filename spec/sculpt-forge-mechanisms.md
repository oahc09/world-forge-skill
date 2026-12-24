# SculptForge 雕刻机制（PARTIAL）

来源：github.com/islandmed/SculptForge（GPL-3.0-or-later，
commit d119f71，只读文本未运行未复制）：免费开源桌面雕刻
应用，密网格/重拓扑/绘画/AI 生成/LOD/Unreal·Blender·USD
管线。GPL 代码与资产不吸收，只学抽象机制原创重写
detail/sculpt-forge；性能数字为作者自测（M1 Pro、负载中
A/B 交错），不作定数。

## 已有不重做
SDF 隐式融合、余切拉普拉斯/Taubin、QEM 简化、marching
tetrahedra（geometry-kernels）、体素贪心四边形（voxel-mesh）、
Gaussian splat 解析、资产许可账、MCP 管线账已有。缺的是
雕刻工作流本身的账。

## 真缺口六组
1. **笔刷即配方**（brushRecipe/dabPositions/brushFalloff）：
   笔刷是数据不是代码，可安全分享；键域与范围是契约，
   宽松加载钳制+丢未知键并报告，严格（画廊）模式越界/
   未知直接拒。dab 按弧长以半径相对间距放置、余量跨段
   携带不在接头堆积；衰减硬度移平台边、尖锐度幂化，
   中心恒 1、 rim 恒 0。
2. **统一影响钩子**（vertexInfluence/cavityGate/
   symmetryMirrors）：所有位移笔刷经同一 influence=
   hidden?0:1-mask，遮罩笔刷禁用此钩子；cavityMask 符号
   选腔/脊；对称镜像去重（含落在对称面上的点）。
3. **属性保全账**（attributeAudit/quadPairAudit）：属性
   惰性存在，缺席=默认（无遮罩/组 0/全可见）零内存；
   拓扑操作逐属性声明命运（exact/插值/最近/继承/重置/
   丢弃/拍平），未声明即问题，voxel remesh 声称 UV/组
   exact 是不可能声明。quad partner 须互指、恰共享一
   边、同面组，否则解除配对——过期配对比无配对更坏。
4. **雕刻层与 LOD**（layerCompose/layerFlatten/lodChain）：
   层=blend shape，base+Σweight·delta；拓扑变更带不动
   层时按当前权重拍平进 base，外观逐位保留。LOD 链几何
   比率递减、blend shape 每级存活才算链完整。
5. **重拓扑选型**（remeshChoice/voxelResolution）：voxel
   求水密可雕基底（组/隐藏/UV 重置明说）、quad 求流向+
   跟随面组+对称、decimate 求属性 exact；分辨率由最小
   保留特征反推（每特征 ≥2 格），不凭感觉填数。
6. **预测笔画与生成器入场**（strokeLatency/
   generatorIntake）：求解可落后、预览盖住未解 dab、帧率
   与 dab 成本解耦；判 preview lag 与 pop（预览→真面跳
   变）不只判 surface lag，松手不许堵 UI，A/B 交错同负载
   才可比。生成器入场：裁主体→居中方图≤1024→轮询→焊
   缝→morph 转层→默认 voxel 水密；密钥永不进命令行，
   来源/许可逐服务记账。

## 登记未做
动态拓扑细分、quad remesh 求解器、xatlas UV、纹理绘画
图层合成、Send to Unreal/Blender bridge 协议、SPZ/splat
转水密网格、AI 服务真实接入——宿主工程或 GPL 边界，
点名再开。未实渲未试玩，效果 PARTIAL。
