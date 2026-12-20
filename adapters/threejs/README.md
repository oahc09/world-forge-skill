# adapters/threejs — Three.js 参考实现（可移植，非唯一支持）

本目录只是 WorldForge 的一份参考实现，不固化为 Three.js 专属。
理论/参数/算法的唯一事实源在 spec/ 与 catalog/（引擎无关）；
本目录 .md 只留该实现的用法、失败模式与验证记录，参数与规格冲突时以规格为准。

## 移植映射（按规格重写生成件，纯函数核逐行可译）

| 规格机制 | Three.js 参考 | Unity | Unreal | C++/Java 自研 |
|---|---|---|---|---|
| 实例化散布/草/植被 | InstancedMesh+instanceColor | GPU Instancing / Graphics.RenderMeshInstanced | Instanced Static Mesh | instanced draw + per-instance buffer |
| 合并几何/顶点色梯度 | BufferGeometry merge+vertexColors | Mesh.CombineMeshes+vertex colors | Merge Actors+vertex colors | 静态批处理+顶点色 |
| PBR 物理材质 | MeshPhysicalMaterial | URP/HDRP Lit | Material (BSDF) | GGX+Smith+Schlick 自研 |
| IBL/环境捕获 | CubeCamera+PMREM | Reflection Probe / APV | SkyLight+Reflection Capture | cubemap 预滤波 split-sum |
| PCSS 软影 | shader 注入 getShadow | URP/HDRP 阴影或自定义 | PCSS (Shadow Map) | blocker search+变半径 PCF |
| 后处理链 | EffectComposer passes | Volume 栈 | Post Process Volume | 全屏 pass 链（见 spec/particles-and-post.md） |
| 粒子 GPU 解析运动 | Points+顶点着色器 | VFX Graph / Shuriken | Niagara | compute/顶点着色器解析式 |
| 程序化贴图三图 | canvas/DataTexture | Texture2D 程序生成 | RenderTarget/程序纹理 | CPU 高度场派生上传 |

纯函数核（噪声/密度/散布/标定公式/路由匹配）与语言无关，逐行可译；
只换几何/材质/纹理/实例化 API。THREE 由调用方注入，本目录零外部依赖。

[岩石标本示例](../../examples/stone-study/README.md) 使用 Three.js 0.160.1
和 WebGL 2。其他系统的兼容性见各模块说明，涉及 shader 注入时应按实际
宿主版本复核。历史校准中已有 r160 和 r186 的独立记录，见
[Filament 材质](systems/filament-system.md)和 [CSM 阴影](systems/csm-system.md)。
