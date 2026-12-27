# Cory PBR 材质库机制（§164，PARTIAL）

来源：github.com/corysimmons/pbr，commit 4cab21f（2026-12-19），代码与生成贴图 MIT，8 张 HDRI 为 Poly Haven CC0。分母 105 文件/32MB：四路只读深读——前端 14 文件 1415 行全文、api 全文（appearance.json 4671 行抽样约 795 行）、程序化管线全文（recipes.json 25259 行抽样约 25 条）、构建/分发/QA 全文（ranges.json 与 maps/index.json 单行过长未读原文，结构由消费方反推并标注）；贴图本体不在仓内（Releases 116 包约 95GB），未下载、未运行、未复制代码与数值表。667 材质等数字为仓内数据对账（packs 求和），生成耗时等作者自述不作定数。

一句话：它不是新 PBR 模型，是免费材质资产库加预览微调导出工具。材质模型是 metallic-roughness 子集（albedo sRGB / normal OpenGL+Y / ARM 打包 AO·rough·metal / height 16-bit），无 clearcoat、sheen、anisotropy、transmission、SSS、emissive、alpha。真价值在资产与工程：语义遮罩跨通道一致、单一损失场掉漆、高度契约、给 agent 的静态目录、ZIP 随机读分发。它供图，我们供模型，互补不竞争。

## 1. 极小 recipe + 周期场引擎
每材质生成参数只有 kind/form/base/accent/rough/seed 六个，4096² 周期网格上 SDF 结构场加 fBm/Voronoi 噪声场一次算出四通道；噪声栅格 circular pad、Voronoi 中心取模、划痕跨边重画——无缝来自每个原语周期，不靠事后修缝。size（tile 米数）不进生成器，物理坡度靠查看器 preset 补偿，须登记。审计 `recipeAudit`：未知 form 必须报错（原仓静默降级是缺口）、id 子串开关（改名即改材质）必须声明、seed 随机调用顺序冻结。

## 2. 语义遮罩复用
结构场输出高度加 trim/inset/band 三张语义遮罩，albedo、metal、rough、height 共用同一组：凸边先掉漆露铁、凹处留涂层积灰、inset 压暗降金属。跨通道一致性来自同一遮罩，不是各通道各画一遍。审计 `semanticMaskAudit`。

## 3. 单一损失场分带
掉漆由一个标量损失场（裂纹网+边缘应力+磨损+划痕+崩口）与阈值比较，分带出漆面/底漆/裸铁/翘边，四通道由同一分带派生。审计 `lossFieldAudit`：分带阈值单调、每带四通道齐全。

## 4. 法线与 AO 派生
法线只从 height 来，增益按梯度 RMS 归一化并钳制——几百材质手感一致，代价是法线与 height 物理比例逐材质脱钩，须声明。AO 是多尺度凹陷量（模糊减原图取正），无地平线积分；AO 同时进 ARM、albedo 压暗、预览乘 AO 有双重压暗风险。审计 `normalGainAudit`。

## 5. 高度契约
relief（增益）/midpoint（零高度灰值）/bias（毫米）三者语义钉死；导出 height 重定基到中点 0.5 保持 16-bit；mesh depth 只进 settings.json 不进 PNG，只拿图不用 settings 位移尺度就丢；clamp 截断峰谷不可逆须预告。位移预览：高度场按网格间距 LOD 过滤、非整数 repeat 接缝 fade、斜率软钳制扰动法线。审计 `heightContractAudit`。

## 6. 外观统计烘焙进目录
构建期量每材质均值色、accent 点缀色（饱和度乘覆盖权重，专留小面积高饱和）、对比度、rough/metal 有效均值（先逐像素加偏移 clamp 再平均，量生效值不是裸图值），阈值派生 matte/glossy/busy/dark 感知词，agent 无 embedding 无服务端即可筛。缺口：accent 无最低门槛且消费端未接、均值抹平分布、appearance 与生成脚本已脱钩且无新鲜度校验——吸收时必须带哈希新鲜度门。审计 `appearanceStatsAudit`。

## 7. 给 agent 的静态目录
全静态无鉴权：index→catalog（下载一次本地过滤）→单材质详情（带引擎接入契约：normal 朝向、ARM 通道序、调整是否烘焙、位移深度与 bias）→collections 场景短名单每组 12 个加同序拼图（先看图再选）→llms.txt 操作规程（含行为约束）。id 是稳定键 name 只是标签；URL 模板 REPLACE 替换。审计 `agentCatalogAudit`。

## 8. ZIP 随机读分发
ZIP 用 STORED 不压缩，每张 PNG 是包内连续字节，预先算好偏移索引，Worker 用 HTTP Range 从大包里只取一张图进边缘缓存——GitHub Release 当对象存储。签名 URL 与公开缓存隔离、限流暂停跨实例共享但不误伤已缓存、查链与填充双层单飞有界等待。最大盲区：切出的字节是不是那张图全程没人验（不验 PNG 魔数），ranges 与包漂移静默灾难——吸收时必须补魔数与长度校验。审计 `rangePackAudit`。

## 9. 导出烘焙一次
编辑逐像素烘焙进 PNG（tint 线性乘、法线翻 Y 重归一、rough/metal 加偏移 clamp、height 重定基），settings.json 写明不要重复应用表面修改；scale/tiling/光照不烘焙只进 settings。四格式 unreal/gl/dx/original 区分法线朝向与 ARM 打包/分开。审计 `exportBakeAudit`。

## 边界
硬编码 CUDA 无 CPU 降级、seed 只保证同环境复现、albedo 在 sRGB 空间做算术、碳纤维 metal=0、熔岩无 emissive、mesh 孔无 alpha、物理尺寸官方声明近似。QA 全量数据对账强，但不验真实 ZIP 偏移、PNG 像素、真 GPU 画面。未实渲、未下载贴图、真 GPU UNVERIFIED，PARTIAL 不摘。资产使用须逐件核许可（MIT/CC0 分开）。
