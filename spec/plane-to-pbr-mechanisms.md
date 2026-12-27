# PlaneToPBR 机制（§165，PARTIAL）

来源：github.com/ScarlettStudios/PlaneToPBR，commit bda86ba，GPL-3.0-or-later，只学原理、原创实现、不复制代码。分母约 40 文件：scripts 8 个 Python（operators/utils/hf_client/platform_client/panels/properties/extension_draw/addon_runtime）+ 根 __init__ 全文只读，README/AGENTS/manifest 全文，tests 5 份结构读加 test_pro_flag 全文，其余测试、CI/pyproject/Containerfile 结构读；assets 12 张图（含约 102MB 演示 gif）未读。克隆因网络卡住改走 GitHub 接口逐文件读。未运行、未调用远程服务、未装 Blender。

一句话：它本身不算 PBR——AI 模型在远程（README 称 CLIPSeg 分割、DeepBump 法线/粗糙、MiDaS 深度，服务端代码不在仓内、未亲验），仓里是薄客户端：把一张图送出去，拿回四张图，拼一块带位移的平面。帮的是「单图变立面资产」的管线契约，补不了材质模型和形体先验。

## 1. 五图契约：diffuse 是原图本身
生成物只有四张且位置定死：depth、normal、roughness、mask；diffuse 直接用用户原图字节，不去光照、不修色。prompt 只引导分割（如 windows），不改其他图。审计 `mapSetAudit`：五槽齐、diffuse 来源声明为原图、prompt 作用域只到 mask。代价明说：原图烘焙的光影阴影会进 albedo，换光照就穿帮——这是立面贴片的固有上限，不是 bug。

## 2. 语义 mask 当粗糙度覆盖，不当透明
mask 区域（窗玻璃）把 roughness 向常数 0.082 混合：rough' = mix(rough, 0.082, mask)。语义分割驱动的是材质参数覆盖，不是 alpha 抠图。纯核 `maskRoughnessBlend`。缺口登记：原仓 roughness 与 mask 必须同时存在才接线，缺 mask 时整张粗糙图被静默丢弃；玻璃只降粗糙不设 metallic/透射，是电介质近似。吸收时缺图要明报降级，不静默丢槽。

## 3. 深度位移预算：细分级数对纹理分辨率
平面 SIMPLE 细分 6+1 级：一块四边形变 128×128 格（约 1.6 万面），depth 以 strength 1.0、mid_level 0.5 沿法线位移。审计 `displacementBudgetAudit`：格数、每格对应纹素、strength 相对平面尺寸的比例。原仓 strength 1.0 对宽 2 的平面是半个平面宽的起伏，MiDaS 又是相对深度无真实尺度——剂量必须按场景标定并声明，默认值只能当起点。细分超过纹理分辨率是浪费，低于则深度细节被网格吃掉，两头都查。

## 4. 平面尺寸与宽高比
宽定死 2、高 = 2/宽高比，scale 不应用。审计 `planeAspectAudit`：宽高比守恒、非均匀 scale 未应用时位移与法线方向的畸变要声明。立面贴片先对齐占幅再谈材质，和 R32 同源。

## 5. 色彩空间纪律
diffuse 走 sRGB，其余四图 Non-Color（线性）。审计 `colorspaceAudit`：数据图误标 sRGB 直接 FAIL——这正是 §159 量到的静默坑（不解码亮 2.34 倍、通道写反错 0.65）。

## 6. 远程推理契约：按名解析、位置输出要钉死
免费流：先拉 /config 按 api_name 解析 fn_index（不硬编码序号），上传文件、加入队列、SSE 轮询到 process_completed/process_failed，单请求超时 120 秒。审计 `remoteJobAudit`：按名解析、终态集合、超时、失败不吞。脆点登记：四图靠位置顺序对号，服务端改序客户端静默错位——吸收时输出必须带槽名或校验顺序契约版本。

## 7. 异步不堵 UI：工作线程 + 主线程轮询
网络在守护线程跑，0.1 秒定时器在主线程轮询结果，宿主数据只在主线程碰。审计 `asyncJobAudit`：单飞、取消通道、进度诚实。原仓生成进度是假的（每 tick +2 取模），生成任务也没有取消——这两件是反面，吸收时进度要么报真实阶段要么明说未知，取消必须能停轮询并丢弃迟到结果。登录流的取消状态机（取消后迟到 session 要远程注销）是正面样本。

## 8. 双管线同一接口、槽位映射不许串味
免费流与 Pro 流都产出同一 textures 字典进同一建平面函数；Pro 流从 zip 按文件名关键词对槽。审计 `slotMappingAudit`：关键词优先级、首个命中不覆盖、死槽明报。原仓缺口：mask 与 ao 共用一槽串味，metallic 映射了却从不接进材质（死槽），吸收时逐槽声明去向。

## 9. 功能开关门控要镜像注销
Pro 未发布时靠环境变量开关整组隐藏：注册、面板按钮、扩展页 UI 三处同门；注销按实际注册过的清单走，开关中途翻转也不漏注/重注。审计 `featureFlagAudit`。令牌轮换即使任务失败也要落盘，401 只刷新重试一次——这两条是通用纪律，登记不展开。

## 10. 输出落点与命名
纹理写进工程目录旁的固定子目录，工程未保存直接报错不乱写；文件名带秒级时间戳，同秒重跑会撞名覆盖——吸收时加序号或哈希。隐私面：只发用户选的那张图，manifest 权限声明与实际网络/文件行为要一致，审计并入 `remoteJobAudit` 的声明项。

## 边界
服务端模型与质量未亲验（CLIPSeg/DeepBump/MiDaS 为 README 自述）；无去光照、无无缝平铺、无 metallic/AO/自发光、无轮廓抠图，平面立面是上限；相对深度无真实尺度。未实渲、真 GPU UNVERIFIED，PARTIAL 不摘。
