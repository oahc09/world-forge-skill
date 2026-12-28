# glTF 2.0 核心机制(逐特性拆解,非扩展)

2026-12-26 并行子任务 A。依据 Khronos glTF 2.0 规范原理原创整理,
不复制规范原文/代码。纯核 detail/gltf-core(@exact 语义求值+审计),
单测 tests/gltf-core.test.mjs(16 例)。本包此前 glTF 覆盖近乎零
(仅 material-extensions 提及 KHR sheen、detail-polish 记借件体积坑)。
分母 74 项:已支持(本核可求值语义)29 / 审计支持(只验合法性)35 /
降级声明(渲染语义归宿主)8 / 不支持 2(GLB 容器解析、图片解码)。
状态表机械源 = 纯核 `GLTF_CORE_FEATURES`,本文件与它对账,不另抄一份计数。
扩展(KHR_materials_*、Draco、instancing 等)不在本文件,归并行子任务 B。

## 一句话

glTF 核心就是「索引引用的一堆数组 + 一套金属-粗糙 PBR + 骨骼/变形/关键帧」。
最大的坑不在公式,在默认值和通道:只写 baseColor 的材质默认是**全粗糙金属**,
metallicRoughness 贴图 **G=粗糙、B=金属**写反就全错,
emissive 贴图配默认 factor [0,0,0] 直接黑。审计先于渲染。

## 0. 总纪律

- 所有跨对象引用是数组下标(整数 ≥0),不是名字;名字只给人看。
- 未知字段 fail-closed:纯核每个审计把不认识的键报进 issues。
  `extensions`/`extras`/`name` 是规范允许的透传位,不报但也不解释。
- `extensionsRequired` 未列入 `extensionsUsed` 或有宿主不支持的扩展必须拒绝渲染,不许装作核心渲染;
  `extensionsUsed` 未知扩展可忽略,但核心回退值必须本身像样(assetAudit)。
- 坐标:右手系、+Y 上、+Z 朝向观察者(资产前向)、单位米、角度弧度。
  宿主若是左手系/厘米制,转换在导入层一次做完并声明(降级)。
- 颜色纪律:baseColor/emissive 贴图 sRGB 编码,采样后解码到线性再乘 factor;
  metallicRoughness/normal/occlusion 贴图 linear,不解码;alpha 通道永远 linear。
  量测:sRGB 0.5 解码 = 0.214,不解码当线性用亮 2.34 倍(0.25 处 4.91 倍)。

## 1. asset / scene / node

| 特性 | 参数/默认值/取值域 | 渲染语义 | 常见坑 | 我们怎么支持 |
|---|---|---|---|---|
| asset.version | 必填,核心只认 "2.0" | 版本门 | 写 "2" 或缺省 | assetAudit 判死 |
| asset.minVersion | 可选 | 读者最低版本要求 | 高于读者能力还硬渲染 | 警告 |
| asset.generator/copyright | 可选字符串 | 无渲染语义,溯源 | 把它当功能开关 | 审计透传 |
| extensionsUsed/Required | 字符串数组 | 必需扩展不支持=拒绝 | 忽略 Required 渲染错图 | assetAudit fail-closed |
| scene(顶层) | 默认场景下标,缺省 0 | 启动显示哪棵树 | 下标越界 | sceneGraphAudit |
| scenes[].nodes | 根节点下标数组 | 树的入口集合 | 根同时是别人的孩子 | 审计判死 |
| node.children | 下标数组,构成树 | 父变换乘子变换 | 环、双亲(DAG) | DFS 环检+双亲检 |
| node.matrix | 16 数列主序,默认单位阵 | 局部变换整体给出 | 按行主序读,平移跑到最后一行 | nodeLocalMatrix 原样返回;平移在 [12..14] |
| node.translation | vec3,默认 [0,0,0] | T | — | T*R*S 合成 |
| node.rotation | 四元数 xyzw,默认 [0,0,0,1] | R | 写成 wxyz;非单位长度 | 单位长审计(容差 1e-4) |
| node.scale | vec3,默认 [1,1,1] | S,负分量=镜像(翻转绕序) | 负缩放后背面剔除反了 | 合成;镜像声明归宿主 |
| matrix 与 TRS | 互斥,不可同现 | 二选一表达局部变换 | 导出器两个都写 | 审计判死 |
| node.weights | 数数组,长=morph target 数 | 覆盖 mesh.weights 的实例权重 | 长度与 target 数对不上 | 审计+ morphBlend 求值 |
| node.mesh/camera/skin | 下标,可同现 mesh+skin | 节点挂什么 | skin 无 mesh | 审计判死 |
| 孤儿节点 | 不被默认场景到达 | 合法但通常是死重 | 以为删了其实还在文件里 | 警告列名单 |

被动画驱动的节点必须用 TRS 不能用 matrix(动画通道改的是 TRS 分量),
animationAudit 判死。

## 2. mesh / primitive

mesh = 一组 primitive(每 primitive 一种材质)+ 可选默认 morph weights。
primitive 是真正的绘制单元。

| 特性 | 参数/默认值/取值域 | 渲染语义 | 常见坑 | 我们怎么支持 |
|---|---|---|---|---|
| mesh.primitives | 必填非空 | 逐个 draw | 空数组 | meshAudit |
| mesh.weights | 长=target 数 | 默认 morph 权重 | 与 node.weights 混淆优先级(node 覆盖 mesh) | 审计+morphBlend |
| attributes | 语义名→accessor 下标,必填 | 顶点流 | 语义名拼错被静默忽略 | 未知语义判死(自定义须 `_` 前缀) |
| POSITION | VEC3 float | 顶点位置;accessor 必须带 min/max | 无 min/max 包围盒没法算 | primitiveAudit+accessorAudit |
| NORMAL | VEC3 float | 平滑法线 | 缺失时宿主要推导平面法线,观感全变 | 缺失警告 |
| TANGENT | VEC4 float,w=±1 | xyz 切线,w 手性定副切线方向 | w 丢了法线贴图镜像处翻转 | 类型审计;手性语义声明 |
| TEXCOORD_n | VEC2 float/ubyte/ushort(normalized) | 第 n 套 UV,textureInfo.texCoord 选 | 整数 UV 没开 normalized 读成 0..255 | 警告 |
| COLOR_n | VEC3/VEC4,同上 | 顶点色,乘 baseColor | 以为是 sRGB(规范按线性乘) | 类型审计 |
| JOINTS_n | VEC4 ubyte/ushort | 每顶点 4 个关节下标(指向 skin.joints 顺序) | 以为是节点下标 | 成对+类型审计 |
| WEIGHTS_n | VEC4 float/整数 normalized | 蒙皮权重,和应为 1 | 和≠1 顶点漂移;全零塌原点 | skinWeightsAudit 归一 |
| 自定义属性 | `_` 前缀 | 宿主自用 | 不带下划线冒充标准语义 | 放行但不解释 |
| indices | SCALAR ubyte/ushort/uint | 索引绘制;缺省=顶点顺序直绘 | 用 int32 有符号;normalized | 审计判死;直绘归宿主(降级) |
| mode | 0..6,默认 4 TRIANGLES | POINTS/LINES/LINE_LOOP/LINE_STRIP/TRIANGLES/TRIANGLE_STRIP/TRIANGLE_FAN | strip/fan 绕序交替,背面剔除翻面 | 枚举审计;拓扑展开归宿主 |
| targets | morph delta 数组,每项 POSITION/NORMAL/TANGENT 子集 | base+Σw·delta | 各 target 属性集不一致;delta 当绝对位置 | 一致性审计+morphBlend |
| material | 下标,可缺省 | 缺省=默认材质(白、全粗糙、金属、OPAQUE) | 以为缺省是灰色电介质 | resolveMaterialDefaults({}) 即默认材质 |

所有属性 accessor 的 count 必须相等(=顶点数),target delta 同理。

## 3. accessor / bufferView / buffer

三层:buffer 是字节仓,bufferView 是仓里一段,accessor 是「怎么读这段」。

| 特性 | 参数/默认值/取值域 | 语义 | 常见坑 | 我们怎么支持 |
|---|---|---|---|---|
| buffer.byteLength | 必填正整数 | 仓大小 | 与实际文件长对不上 | bufferAudit |
| buffer.uri | 相对路径或 data: URI;缺省=GLB 的 BIN chunk | 字节来源 | 纯 JSON 里缺省 uri 没数据 | 标记 embedded;GLB 解析不支持(明说) |
| bufferView.buffer/byteOffset/byteLength | offset 默认 0 | 切片 | offset+length 超仓 | 越界审计 |
| bufferView.byteStride | 4 的倍数,[4,252] | 交错顶点流的步长;缺省=紧密打包 | stride<元素大小元素重叠;给 indices 用 stride | 审计+span 计算 |
| bufferView.target | 34962 顶点/34963 索引,可选 | GPU 绑定提示 | 当成必填或写错值 | 枚举审计;绑定归宿主(降级) |
| accessor.componentType | 5120 BYTE/5121 UBYTE/5122 SHORT/5123 USHORT/5125 UINT/5126 FLOAT | 分量类型(注意没有有符号 INT 5124) | 写 5124 | 枚举+字节数表 |
| accessor.type | SCALAR/VEC2/VEC3/VEC4/MAT2/MAT3/MAT4 | 每元素分量数 1/2/3/4/4/9/16 | MAT 列主序且可能带填充 | 分量数表 |
| accessor.count | 正整数 | 元素个数 | 与 bufferView 容量对不上 | 矩阵各列起点 4 字节对齐，普通与稀疏值均计列填充。span=stride·(count−1)+元素字节−末列尾填充，越界判死 |
| accessor.byteOffset | 默认 0,须对齐分量大小 | view 内偏移 | 未对齐 | 对齐审计 |
| accessor.normalized | 默认 false;整数类型(除 UINT)可开 | 整数映射 [0,1] 或有符号 [-1,1](-max 钳 -1) | float 开 normalized | normalizedDecode 求值+合法性审计 |
| accessor.min/max | 与 type 同长;POSITION 与动画 input 必填 | 包围盒/时间范围,已是解码后值 | 写归一化前的值;min>max | 长度+序审计 |
| accessor.sparse | count+indices(无符号)+values | 在基底上覆盖少数元素 | sparse.count>count;indices 类型错 | 全套审计 |
| accessor 无 bufferView | 合法 | 基底全零(常与 sparse 配) | 以为是坏数据 | 警告说明 |

## 4. material 核心(pbrMetallicRoughness)

公式骨架:所有 factor 与对应贴图**相乘**;贴图缺省按 1(颜色类按白)算。

| 特性 | 参数/默认值/取值域 | 渲染语义 | 常见坑 | 我们怎么支持 |
|---|---|---|---|---|
| baseColorFactor | 线性 RGBA,默认 [1,1,1,1],各 [0,1] | 电介质漫反射色/金属镜面色;alpha 供 alphaMode | 把 sRGB 值直接填进来(应先转线性) | 默认补全+effective 求值 |
| baseColorTexture | sRGB,alpha linear | 乘 factor | 当 linear 采样发闷/发亮 | sRGB 解码后相乘 |
| metallicFactor | 默认 **1**,[0,1] | 0 电介质 1 金属,中间值是混合 | 只写颜色以为是塑料,其实粗金属 | 默认钉死+省略警告 |
| roughnessFactor | 默认 **1**,[0,1] | 感知粗糙度 | 同上,全粗糙无高光形状 | 默认钉死 |
| metallicRoughnessTexture | linear;**G=roughness,B=metallic**,R 未用 | 逐像素乘两个 factor | G/B 写反(常见于自制打包) | 通道审计+channelPackingError 量测 |
| normalTexture | 切线空间法线图,linear;scale 默认 1 | 扰动法线;无 TANGENT 时宿主须推导切线 | scale 当强度百分比乱调;绿通道方向约定不一致 | scale 默认+审计;切线推导归宿主 |
| occlusionTexture | linear,**R 通道**;strength 默认 1,[0,1] | 只压间接光(IBL),不压直射;结果=1+strength·(ao-1) | 以为压所有光;strength=0 还以为有效 | effective 求值(strength 0→1,0.5/ao0.2→0.6,1→0.2) |
| emissiveFactor | 线性 RGB,默认 [0,0,0] | 自发光乘子 | 有贴图忘设 factor=全黑 | 黑 emissive 警告+量测 [0,0,0] |
| emissiveTexture | sRGB | 乘 emissiveFactor | 同上 | 解码相乘 |
| alphaMode | OPAQUE(默认)/MASK/BLEND | 见下 | BLEND 不排序穿帮;MASK 边缘锯齿 | alphaVerdict 求值 |
| alphaCutoff | 默认 0.5,[0,1],仅 MASK | alpha<cutoff 丢弃,等号保留 | 非 MASK 时设了没用 | 无效设置警告 |
| doubleSided | 默认 false | false 剔背面;true 双面且背面法线翻转 | 薄片/叶子忘开;开了不翻法线背面发黑 | 审计;剔除归宿主(降级) |
| textureInfo | index 必填,texCoord 默认 0 | 选贴图与 UV 套 | texCoord 指向不存在的 TEXCOORD_n | 审计(UV 存在性需结合 primitive,宿主复核) |

alpha 三模式量测(alpha → 合成权重;MASK cutoff 0.5):

| alpha | 0 | 0.25 | 0.49 | 0.5 | 0.75 | 1 |
|---|---|---|---|---|---|---|
| OPAQUE | 1 | 1 | 1 | 1 | 1 | 1 |
| MASK | 0 | 0 | 0 | 1 | 1 | 1 |
| BLEND | 0 | 0.25 | 0.49 | 0.5 | 0.75 | 1 |

通道打包写反量测:纹素 G=0.25/B=0.9(低粗糙高金属),正确读
roughness 0.25/metallic 0.9,写反读 roughness 0.9/metallic 0.25,
两量各错 0.65——画面从抛光金属变哑光塑料,不是小误差。

BRDF 本体(GGX/Smith/Schlick)不在本文件:见 spec/material-extensions.md
与 detail/filament-brdf;本文件只管参数语义与数据合法性。

## 5. texture / image / sampler

| 特性 | 参数/默认值/取值域 | 语义 | 常见坑 | 我们怎么支持 |
|---|---|---|---|---|
| texture.source | image 下标,可缺省 | 图从哪来;缺省靠扩展供图 | 核心资产缺 source 无图 | textureAudit |
| texture.sampler | sampler 下标,可缺省 | 缺省=REPEAT 包裹+宿主自动过滤 | 以为缺省是 CLAMP | 审计+声明 |
| image.uri | 相对路径/data URI,与 bufferView 二选一 | 外部图 | 两个都写 | 二选一审计 |
| image.bufferView+mimeType | mimeType 只认 image/png、image/jpeg(核心) | 内嵌图 | 写 webp 还以为核心支持(那是扩展) | 审计;解码不支持(明说) |
| sampler.magFilter | 9728 NEAREST/9729 LINEAR,可缺省 | 放大过滤 | 填 mip 模式 9987 | 枚举审计;采样归宿主(降级) |
| sampler.minFilter | 9728/9729/9984..9987,可缺省 | 缩小过滤,9984+ 用 mip 链 | 无 mip 远处闪烁摩尔纹 | 审计+mip 警告;生成 mip 归宿主 |
| sampler.wrapS/wrapT | 默认 10497 REPEAT;33071 CLAMP;33648 MIRRORED | UV 出界行为 | 图集 UV 用 REPEAT 串图 | 默认补全+枚举审计 |

## 6. animation

animation = channels(绑到谁的什么)+ samplers(时间→值曲线)。

| 特性 | 参数/默认值/取值域 | 语义 | 常见坑 | 我们怎么支持 |
|---|---|---|---|---|
| channel.sampler | sampler 下标 | 用哪条曲线 | — | 审计 |
| channel.target.node | 节点下标,可缺省(扩展用) | 驱动谁 | 驱动 matrix 节点 | 审计判死 |
| channel.target.path | translation/rotation/scale/weights | 驱动什么 | 写 color/opacity(核心没有) | 枚举审计 |
| sampler.input | SCALAR float accessor,秒,升序,带 min/max | 关键帧时刻 | 非升序;单位毫秒 | 类型/minmax 审计(升序需读数据,宿主复核) |
| sampler.output | 类型随 path:TRS=VEC3/VEC4/VEC3,weights=SCALAR | 关键帧值 | weights 时 count 忘了乘 target 数 | 计数审计 |
| interpolation LINEAR | 默认 | 逐分量线性;rotation 用 slerp | 四元数逐分量 lerp 不归一 | sampleAnimation 求值 |
| interpolation STEP | — | 保持前帧到下一帧跳变 | 以为是平滑 | 求值 |
| interpolation CUBICSPLINE | output 每帧三元组[in切线,值,out切线],count=3×帧数 | 三次 Hermite,切线乘区间时长;rotation 结果归一 | 忘了三倍计数;切线不乘 dt | 计数审计+Hermite 求值 |

量测:零切线 CUBICSPLINE 0→1 在 u=0.25/0.5/0.75 得
0.15625/0.5/0.84375(smoothstep 形),LINEAR 同点 0.25/0.5/0.75。
区间外钳端点不外推(循环/往返是宿主播放策略,不是规范语义)。

## 7. skin / camera

| 特性 | 参数/默认值/取值域 | 语义 | 常见坑 | 我们怎么支持 |
|---|---|---|---|---|
| skin.joints | 节点下标数组,必填非空,顺序即 JOINTS 索引 | 骨骼集合与编号 | 重复关节;以为 JOINTS 存节点号 | skinAudit |
| skin.inverseBindMatrices | MAT4 float accessor,count=joints 数;可缺省=单位阵 | 绑定姿势逆矩阵;jointMatrix=关节全局阵×IBM | 顺序与 joints 对不上;缺省却不在原点绑定 | 计数/类型审计+缺省警告 |
| skin.skeleton | 节点下标,可选 | 骨骼根提示 | 当成必填 | 审计 |
| 蒙皮求值 | 4 关节加权(jointMatrix 加权和) | 线性混合蒙皮 | 权重和≠1 | skinWeightsAudit 归一 |
| camera.type | perspective/orthographic,必填且与同名对象匹配 | 投影种类 | 两个对象都写 | cameraAudit |
| perspective.yfov | 必填,(0,π) 弧度 | 垂直视场角 | 填角度制 60 | 范围审计 |
| perspective.aspectRatio | 可选,缺省用视口宽高比 | 宽高比 | 写死与窗口不一致拉伸 | projectionMatrix 参数 |
| perspective.znear | 必填 >0 | 近平面 | 设 0 深度全毁 | 审计 |
| perspective.zfar | 可选,缺省=无穷远投影 | 远平面 | zfar/znear>1e4 深度精度 z-fighting | 警告+无穷投影矩阵 |
| orthographic.xmag/ymag | 必填非零 | 半宽/半高(米) | 当全宽填,画面小一半 | 审计+矩阵 |
| orthographic.znear/zfar | 必填,zfar>znear | 深度范围(znear 可为负的实践存在,规范只要求序) | — | 序审计 |
| camera 节点朝向 | 看节点 -Z,+Y 上 | 相机位姿来自节点变换 | 按 +Z 前向摆相机,画面反转 | 声明(降级,宿主摆位) |

projectionMatrix 给列主序 OpenGL 约定(NDC z∈[-1,1])解析式;
宿主若用 [0,1] 深度(Vulkan/WebGPU 风格)须自行换算并声明。

## 8. 题材路由行(给协调者登记 routing-index §8)

| glTF/glb 资产导入/材质通道打包/alpha模式/accessor合法性/骨骼变形动画审计 | spec/gltf-core-mechanisms.md | detail/gltf-core |

## 边界

- 本核是审计+语义求值,不是加载器:不解析 GLB 容器、不解码图片、
  不读 buffer 实际字节(input 升序、JOINTS 实际值域、texCoord 存在性
  等需读数据的检查标宿主复核)。渲染语义 8 项降级归宿主实现。
- 未实渲验证:alpha/通道/sRGB 量测是解析求值,不是画面证据;
  真资产(样本模型)全量审计未跑,PARTIAL。
- 扩展全部不在本文件;KHR_materials_* 等归并行子任务 B,
  两文件分母不重叠:本文件 74 项只数核心。
