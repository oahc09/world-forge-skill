# 显式图形 API 规格（Vulkan / D3D12 / Metal / WebGPU，规格层）

> 定位：显式 API（explicit API）的**同步与资源纪律唯一事实源**。
> 本文件是规格层：定义危害分类、最小同步集、资源生命周期与验收
> 自查表，不绑定某一 API 的函数签名；四 API 映射表（§9）是落地
> 对照，字段/枚举名以各 API 官方规范为准（已确认机制）。
> 数值分级：机制与枚举语义 = 已确认；帧数/容量/阈值带 = tuned
> 起始预算；性能量级 = estimated，未实测不冒充。
> 与既有文件分工：帧时间分账/资源记账归 spec/engine-architecture.md
> §5/§7，本文件管「为什么必须同步、同步到什么程度算对」；
> WebGL2 降级边界见 spec/graphics-foundations.md §10，
> 显式 API 不可用时整表降级声明，不假装等价。

## 0. 总纲：显式 = 驱动不再替你猜

隐式 API（OpenGL/D3D11）里驱动做三件事：追踪资源危害自动同步、
运行时编译/修补管线状态、托管内存驻留与上传。显式 API 把三件事
全部还给应用：**危害不声明 = 未定义行为（不是慢，是错）**，
且错误形态是偶发花屏/挂死/某驱动正常某驱动崩，不可复现性本身
就是危害未声明的签名。

三条总纪律：

1. **同步只声明真实依赖**：多同步丢并行度（GPU 空转），
   少同步是 UB。目标是最小集（§2），不是「全屏障保平安」——
   全局 barrier 串行化一切，在移动 TBDR 上还会强制 tile 落盘，
   性能与功耗双输。
2. **状态变更是显式事件**：layout 转换、descriptor 更新、
   PSO 切换都进帧账（engine-architecture §2 Pass 账的下层），
   不许「改了参数下一帧自然生效」的隐式假设。
3. **验证层常开于开发期**：Vulkan validation layers /
   D3D12 debug layer+GBV / Metal API validation / WebGPU
   浏览器控制台错误——验证层零报错是交付门，不是可选调试手段；
   关验证层才正常 = 危害未声明，判 FAIL。

## 1. 同步危害分类

危害 = 两次访问同一资源（或同一子资源：mip/层/区域）之间存在
依赖而无同步。按访问对分类，处置手段不同，不许混谈：

| 危害 | 形态 | 典型场景 | 后果 |
|---|---|---|---|
| RAW（写后读） | Pass A 写 RT/buffer，Pass B 读 | GBuffer→光照、compute→draw 间接参数、mip 生成链 | 读到旧数据/半成品，花屏或闪烁 |
| WAR（读后写） | Pass A 读纹理，Pass B 写同一纹理 | 上帧历史缓冲被本帧覆盖、TAA history 复用 | 读到被覆盖的数据，时域效果撕裂 |
| WAW（写后写） | 两 Pass 写同一目标无序 | 多 compute 写同一 UAV、并行录制命令合并 | 结果不确定，逐帧随机 |
| 呈现危害 | 渲染写 swapchain image 与显示引擎读并发 | acquire/present 同步缺失 | 撕裂/黑帧/校验报错 |
| 跨队列危害 | 图形队列与 compute/copy 队列并发访问 | 异步 compute 后处理、DMA 上传与渲染并发 | 同上且更难复现 |
| CPU–GPU 危害 | CPU 改写 GPU 仍在读的 buffer/descriptor | 每帧更新 uniform 却单缓冲、descriptor 原地改 | 偶发错位一帧、参数串帧 |

分类纪律：

- 危害按**子资源**判定：同一纹理不同 mip/层可并行
  （mip 链生成逐级 RAW 必须逐级同步；不同层写互不危害）。
  粗粒度全纹理 barrier 合法但丢并行，规格声明粒度选择。
- 只读共享无危害：多 Pass 读同一纹理/buffer 不需要同步，
  为只读加 barrier 是纯浪费，自查表（§10）逐项剔除。
- 隐式同步点要显式登记：render pass 的 subpass 依赖、
  dynamic rendering 的 attachment 顺序、Metal 的 encoder
  边界、WebGPU 的 pass 边界——这些是 API 免费给的同步，
  规格里写明「靠哪条隐式边」，不许既靠它又重复加 barrier，
  更不许以为有其实没有（跨 pass 的 UAV 读写在 D3D12
  无隐式同步，Vulkan 同理）。

## 2. Barrier 最小集

一条 barrier = 三元组声明：**执行依赖**（前一阶段完成→后一阶段
开始）+ **内存可见性**（写对读可见，含 cache 刷/失效）+
**layout/状态转换**（§3）。三者缺一在某些 API 上靠默认值蒙混，
跨 API 移植必炸。最小集推导法：

1. 列资源访问图：每 Pass 对每资源标注 读/写 + 阶段
   （vertex/fragment/compute/copy/present）+ layout。
2. 对每条 RAW/WAR/WAW 边，若无隐式同步边覆盖，
   加一条 barrier，stage mask 取**最窄真实阶段**
   （写阶段→读阶段），不许无脑 ALL_COMMANDS/TOP_OF_PIPE→
   BOTTOM_OF_PIPE 全阶段串行（那是把 GPU 流水线抽干）。
3. 同一同步点多资源合并为一条 barrier 批（一次提交多条
   memory/image barrier），barrier 次数进帧账；
   逐资源逐条提交是 CPU 侧浪费。
4. 跨队列边用 semaphore（§6），同队列内用 barrier/event；
   不许用 fence 等 GPU 来代替队列内同步（CPU 阻塞 = 帧率腰斩）。

常见最小集模板（tuned 结构，阶段按实际 Pass 填）：

| 边 | 执行依赖 | 可见性 | 转换 |
|---|---|---|---|
| 阴影图写→光照采样 | depth-attachment→fragment | depth 写→shader 读 | attachment→shader-read |
| compute 写→间接绘制读 | compute→draw-indirect | UAV 写→indirect 读 | UAV→indirect-argument |
| 上传 copy→顶点读 | transfer→vertex-input | transfer 写→vertex 读 | transfer-dst→vertex-buffer |
| 后处理 ping→pong | compute/fragment→fragment | 写→采样读 | UAV/attachment→shader-read |
| 渲染写→呈现 | color-attachment→present | 写→present 读 | attachment→present |

- Split barrier（event 拆分 begin/end，Vulkan event /
  D3D12 enhanced barrier 的 split 形态）：长依赖边
  （如 compute 写完到数个 Pass 后才读）用 split 让中间
  工作填空隙；短边用普通 barrier。规格声明哪些边 split，
  不许全 split（事件管理成本）也不许该 split 的硬串行。
- 移动 TBDR 特别纪律：attachment 在 tile 内驻留时
  barrier/load-store 语义决定是否落盘回主存；
  不必要的 barrier 与 loadOp=LOAD/storeOp=STORE
  是移动端第一功耗病灶，load/store 按真实需要选
  （clear/dont-care/store），进自查表。

## 3. Layout / 状态转换

- 资源状态机：每资源任一时刻处于一个 layout（Vulkan）/
  resource state（D3D12）/ usage（WebGPU 由 pass 推导）/
  Metal 无显式 layout（靠 encoder 与 hazard tracking）。
  转换是 barrier 的一部分（§2 三元组），不是独立免费操作：
  转换可能触发 cache flush、tile 落盘、压缩元数据解压
  （如 DCC 解压），成本真实存在。
- 通用 layout（GENERAL / COMMON）是合法偷懒但有价：
  放弃压缩与专用路径，采样性能与带宽受损；
  规格声明哪些资源常驻通用 layout 及理由
  （如 compute 读写纹理），渲染目标与采样纹理
  不许无理由常驻 GENERAL。
- 转换图纪律：帧内每资源 layout 路径画成链
  （如 undefined→attachment→shader-read→attachment…），
  链首用 undefined/discard 声明旧内容可弃（省一次读回）；
  跨帧保持 layout 的资源（history 缓冲）链首尾相接，
  不许每帧从 undefined 重来又指望内容还在。
- 深度/模板、MSAA resolve、swapchain image 的转换
  是校验报错高发区：resolve 目标与源的 layout、
  present 前的转换、acquire 后的初始状态逐项写明。
- D3D12 enhanced barriers（barrier groups / layout 枚举）
  与 legacy resource barriers 语义等价、表达更细；
  规格以「状态+同步范围」描述，落地选哪套声明之，
  不混用两套于同一资源。

## 4. Descriptor 更新频率分账

Descriptor（绑定）按更新频率分四账，频率决定机制，
混账是 CPU 开销与危害的共同来源：

| 账 | 频率 | 内容例 | 机制 |
|---|---|---|---|
| 全局账 | 进程/场景级 | 环境图、BRDF LUT、全局 sampler | 启动时建、常驻，永不逐帧改 |
| Pass 账 | 每帧每 Pass | 相机矩阵、光照参数、RT 绑定 | 每帧一份（frames-in-flight 轮换，§6） |
| 材质账 | 材质实例级 | 材质参数、贴图集 | 材质创建时建、变更时重建/版本化 |
| 绘制账 | 每 draw | 物体矩阵、实例数据 | push constant / dynamic offset / ring buffer 切片 |

纪律：

- **在用 descriptor 不可原地改**（CPU–GPU 危害）：
  改 = 新分配或等 fence 确认帧完成；descriptor 池按
  frames-in-flight 分区轮换，池耗尽策略（扩池/回收）
  写进规格，不许运行时静默失败。
- Bindless（descriptor indexing / bindless heap）把材质账
  压成索引传递，适合材质/贴图数量大且多变的场景；
  代价是索引越界即 UB、驻留管理自理。规格声明
  bindless 范围（哪些账进 bindless）与索引生命周期
  （贴图释放后索引回收的栅栏），不许全场无脑 bindless。
- Push constant / root constant 容量小（Vulkan 保证
  ≥128 B，estimated 常用 128–256 B）只放绘制账热数据；
  超了走 dynamic uniform buffer，不许把材质账塞 push。
- Sampler 与纹理分离绑定（Vulkan combined vs separate）
  按组合爆炸程度选：sampler 种类少而纹理多时分离省 descriptor；
  规格声明组合策略，WebGPU/Metal 的 sampler 模型差异见 §9。

## 5. PSO 编译与 Pipeline Cache

- PSO（pipeline state object）= 着色器+固定功能状态全集
  的不可变对象；运行时首用编译是卡顿源（shader 编译
  数十至数百 ms 量级，estimated，驱动/平台差异大）。
- 纪律：**PSO 全集在加载期枚举编译**（材质×Pass×
  顶点格式×RT 格式的实际组合集），运行时只查表切换；
  运行时新组合出现 = 规格缺陷（变体爆炸未收口），
  记录并回补枚举表，不许靠异步编译掩盖。
- Pipeline cache 持久化：Vulkan pipeline cache blob /
  D3D12 PSO library / Metal binary archive / WebGPU
  无显式 cache（靠浏览器缓存）——cache 落盘、带版本键
  （驱动版本+着色器哈希），版本不符整表失效重建；
  cache 命中率进启动账（冷启动/热启动分别报）。
- 变体收口：材质扩展瓣开关（spec/material-extensions.md
  §0 的 ε 保变体）与 PSO 枚举是同一件事的两面——
  开关组合数决定 PSO 数，规格给出组合上限（tuned，
  如单材质 ≤8 变体）与超限合并策略（改 uniform 分支
  而非编译期开关，分支在像素级一致时近免费）。
- 异步编译档（如需）：占位 PSO（低配材质）先行、
  编译完成热替换，替换时机与视觉跳变声明之；
  不许无占位地同步等编译。

## 6. 内存类型、Staging 与驻留

- 内存两大类：device-local（GPU 显存，快，CPU 不可直写）
  与 host-visible（CPU 可映射，带宽/延迟差）。
  静态资源（网格、贴图）一律 device-local + staging 上传；
  逐帧小数据（uniform、动态顶点）host-visible ring buffer
  或 device-local+staging 按大小分账，阈值声明（tuned）。
- Staging 流程：host-visible staging buffer → copy 命令
  → device-local 目标 → barrier（transfer→目标阶段，§2）。
  Staging 区池化复用、按 fence 回收，不许每资源新建
  staging 分配；大批量上传合并 copy 批。
- Host-visible 的 cache 语义：coherent 内存免手动 flush、
  non-coherent 必须 flush/invalidate 对齐到 atom size；
  规格声明所选内存属性，不许假设 coherent 到处有
  （移动平台差异大）。Mapped 指针常驻映射 vs 逐帧 map/unmap
  二选一写明。
- 子分配：大块 device memory 子分配（VMA 类分配器）
  而非逐资源 vkAllocateMemory（分配次数有上限，
  常见 maxMemoryAllocationCount 量级 4096，estimated）；
  D3D12 placed resource / Metal heap / WebGPU 内部托管
  同理。分配器策略与碎片回收进资源账
  （engine-architecture §7）。
- 驻留与超订：显存预算按 RT+几何+贴图+history 分账报数；
  超订时降级顺序（贴图 mip 驻留、RT 分辨率、history 份数）
  预先声明，不许靠驱动分页救场（分页卡顿不可控）。

## 7. Frames-in-Flight 与 Timeline Semaphore

- Frames-in-flight（FIF）：CPU 提前录制 N 帧、GPU 异步执行。
  N 起始带 2–3（tuned）：N=1 CPU/GPU 串行浪费，
  N 过大输入延迟与内存（每帧一份 Pass 账资源）线性涨。
  每帧槽位（frame slot）持有：command buffer/allocator、
  Pass 账 descriptor、动态 buffer 切片、同步原语。
- 同步原语分工（不许混用）：
  - **Fence**：GPU→CPU（帧槽可复用、staging 可回收、
    readback 就绪）。CPU 等 fence 只等最旧槽位，
    不等当前帧。
  - **Binary semaphore**：队列间/呈现边的一次性信号
    （acquire→渲染→present 链）。
  - **Timeline semaphore**（Vulkan timeline / D3D12 fence
    本质即 timeline / Metal shared event / WebGPU 无对应，
    靠 queue.onSubmittedWorkDone）：单调递增值信号，
    一物多用——帧槽回收、跨队列依赖、上传完成都可挂
    同一 timeline 的不同值，替代 semaphore 堆。
    规格声明 timeline 值分配纪律（谁递增、值域划分），
    值回绕/复用错误是长跑数小时后才炸的典型危害。
- Swapchain image 数与 FIF 解耦：image 数由呈现模式
  与平台定（§8），帧槽数由延迟预算定，两者取 min
  协调 acquire 等待；acquire 失败（out of date /
  suboptimal）重建 swapchain 路径必须存在且可测
  （窗口 resize/旋转/最小化恢复）。
- 输入延迟账：FIF × 帧时长 + 呈现队列深度 = 延迟下限，
  交互敏感场景（背屏/触摸）N 与 present 模式联动标定，
  延迟数值报账不拍脑袋。

## 8. Dynamic Rendering vs Render Pass；Swapchain Present 选型

### Dynamic rendering / render pass

| 维度 | Render pass（经典） | Dynamic rendering（Vulkan 1.3 / D3D12 / Metal / WebGPU 的 pass 模型） |
|---|---|---|
| 声明 | 事先声明 attachment/subpass/依赖图 | begin 时给 attachment 列表 |
| 隐式同步 | subpass 依赖、layout 自动转换 | 无 subpass 概念，转换全手动 barrier |
| TBDR 优化 | subpass 内 attachment 留 tile、input attachment 免落盘 | 靠 load/store op 与 transient attachment 声明等价表达 |
| 灵活度 | 组合爆炸（每种 attachment 组合一个 RP 对象） | 任意组合即时开始 |
| 适用 | 移动 TBDR 深度优化、多 subpass 延迟管线 | 桌面/通用、Pass 组合多变、与 D3D12/Metal/WebGPU 模型对齐 |

- 规格口径：以 dynamic rendering 模型写 Pass 账
  （attachment+load/store+手动 barrier），
  落地移动 Vulkan 且需要 input attachment 省带宽时
  声明降级/升级为 render pass 的条件与收益实测；
  不许两套模型在同一帧混用同一 attachment。
- Load/store op 纪律（TBDR 功耗核心）：内容不需保留
  用 dont-care、首用 clear、末用 store 只给要读回/
  呈现的 attachment；MSAA resolve 目标与源的
  store 组合逐项声明。桌面 IMR 上 load/store 影响小
  但语义仍须正确（dont-care 后读 = UB 不是慢）。

### Swapchain present 选型

| 模式 | 语义 | 延迟 | 撕裂 | 适用 |
|---|---|---|---|---|
| FIFO（vsync） | 队列按刷新节拍呈现 | 高（队列深度×帧时长） | 无 | 默认档、功耗敏感 |
| Mailbox | 三缓冲，最新帧替换待呈现帧 | 中低 | 无 | 帧率高于刷新、要低延迟 |
| Immediate | 立即翻页 | 最低 | 有 | 竞技/延迟优先且接受撕裂 |
| FIFO relaxed | 迟到帧立即呈现 | 中 | 迟到时有 | 帧率在刷新附近抖动 |

- 选型写进规格并与 FIF（§7）联动；模式不可用时
  回退链声明（mailbox→FIFO 为常规回退，immediate
  不许静默回退成 FIFO 还宣称低延迟）。
- 呈现格式/色彩空间：sRGB 格式 swapchain 与线性
  渲染的编码所有权唯一（render-systems §7 tonemap
  所有权同理）：要么 swapchain 格式做编码、
  要么输出 shader 做，两处都做 = 双重编码发白。
  HDR 输出（HDR10/PQ/scRGB）是呈现端独立档，
  与渲染 HDR 分开声明（lighting-theory §3）。
- 帧率节拍：present 等待不许阻塞录制线程设计之外
  的工作；帧 pacing（提前量、抖动吸收）在规格里
  给目标（tuned，如帧时长抖动 p95 预算），
  不靠「vsync 开了就平滑」。

## 9. 四 API 映射表

同一规格概念的四列落地对照（字段名以官方规范为准；
「—」= 无一等公民，须声明替代路径）：

| 概念 | Vulkan | D3D12 | Metal | WebGPU |
|---|---|---|---|---|
| 命令录制 | CommandBuffer + pool（按帧槽） | CommandList + allocator（按帧槽） | CommandBuffer + encoder | CommandEncoder → pass encoder |
| 队列 | VkQueue（图形/compute/transfer 家族） | CommandQueue（direct/compute/copy） | MTLCommandQueue | 单 queue（多 queue 为扩展） |
| Barrier | vkCmdPipelineBarrier2（stage/access/layout） | ResourceBarrier / enhanced barriers | encoder 边界 + hazard tracking（可关） | pass 边界隐式；pass 内 storage 读写靠 pass 拆分 |
| Layout/状态 | VkImageLayout 显式 | D3D12_RESOURCE_STATES | —（usage 声明于创建） | 由 pass attachment/binding 推导 |
| Descriptor | DescriptorSet + layout + pool | DescriptorHeap（CBV/SRV/UAV/sampler） | Argument buffer / 直接绑定 | BindGroup + layout |
| Bindless | descriptor indexing | shader-visible heap + 索引 | argument buffer 数组 | —（bind group 数量受限） |
| Push 数据 | PushConstant | RootConstant | setBytes | —（uniform buffer 切片替代） |
| PSO | VkPipeline + pipeline cache | PipelineState + PSO library | RenderPipelineState + binary archive | RenderPipeline（createRenderPipelineAsync） |
| 内存 | VkDeviceMemory 子分配（VMA 类） | Heap + placed/committed resource | MTLHeap / buffer storage mode | buffer usage + mappedAtCreation（托管） |
| 上传 | staging buffer + copy | upload heap + copy | shared/managed buffer + blit | writeBuffer/writeTexture（队列内） |
| Fence（GPU→CPU） | VkFence / timeline semaphore 等待 | ID3D12Fence（timeline 本质） | MTLSharedEvent / completion handler | onSubmittedWorkDone |
| 队列间信号 | semaphore（binary/timeline） | fence signal/wait 于队列 | MTLEvent/shared event | —（单队列内顺序执行） |
| 呈现 | VkSwapchainKHR + present mode | DXGI swapchain + present interval/tearing flag | CAMetalLayer drawable | canvas context configure + present 隐式 |
| Render pass | VkRenderPass 或 dynamic rendering | 无 RP 对象（barrier+RTV 绑定） | RenderPassDescriptor | RenderPassDescriptor |
| 光追 | VK_KHR_ray_tracing_pipeline / ray query | DXR（raytracing pipeline / inline） | intersection function / ray tracing API | —（无一等公民，见 §11 降级） |
| 神经/超分 | 厂商扩展/独立 SDK（§12） | 同左（DirectML/厂商 SDK） | MetalFX | —（自定义 compute 近似，声明之） |
| 验证 | validation layers | debug layer + GBV | API validation / GPU capture | 浏览器错误域（error scope） |

映射纪律：规格写概念、落地查表；表中「—」处在目标 API
落地时必须有声明的替代路径与丢失项（如 WebGPU 无 bindless
→ 材质账改 bind group 分组；无 timeline → 帧槽回收改
onSubmittedWorkDone 粒度，延迟账重算）。

## 10. 危害清单自查表（验收）

交付/移植时逐项过，任一 FAIL 不许以「我机器上正常」关闭：

| # | 检查 | 判据 |
|---|---|---|
| 1 | 访问图完整 | 每 Pass×资源 读/写/阶段/layout 有表，无表外访问 |
| 2 | RAW/WAR/WAW 全覆盖 | 每条危害边有 barrier/semaphore/隐式边登记，隐式边注明出处 |
| 3 | 只读无多余 barrier | 只读共享边无 barrier（抽查 barrier 批逐条问责） |
| 4 | Stage mask 最窄 | 无无脑 ALL_COMMANDS 全串行（或有书面理由） |
| 5 | Layout 链闭合 | 每资源帧内链首尾可述，discard 处内容确可弃，跨帧链相接 |
| 6 | 通用 layout 有理由 | 常驻 GENERAL/COMMON 资源逐项声明 |
| 7 | Descriptor 不原地改 | 在用绑定无原地更新；池按帧槽分区、耗尽策略存在 |
| 8 | PSO 加载期枚举 | 运行时无首用编译（日志/计数证明），cache 版本键正确 |
| 9 | Staging 池化回收 | 无逐资源 staging 分配；回收挂 fence/timeline |
| 10 | 内存属性声明 | coherent 假设逐平台核实，non-coherent flush 对齐正确 |
| 11 | FIF 与延迟账 | N 值、每帧槽资源、输入延迟下限报数 |
| 12 | Timeline 值纪律 | 递增方唯一、值域划分、无复用/回绕风险 |
| 13 | Swapchain 重建路径 | resize/旋转/out-of-date 可测恢复，present 回退链声明 |
| 14 | 编码所有权唯一 | swapchain 格式 vs 输出 shader 只一处做 sRGB/HDR 编码 |
| 15 | Load/store 按需 | dont-care/clear/store 逐 attachment 问责（TBDR 功耗） |
| 16 | 验证层零报错 | 开发构建验证层全开跑通代表性场景，报错清零 |
| 17 | 跨队列边显式 | 异步 compute/copy 与图形的每条边有 semaphore/timeline |
| 18 | Readback 不阻塞 | 读回走 fence 异步，无逐帧同步 map 等 GPU |

验收证据：访问图 + barrier 批清单 + 验证层日志 +
冷/热启动 PSO 编译计数 + 帧账（barrier 数/descriptor
更新数/upload 字节）。软件渲染/无目标硬件时同步正确性
标 UNVERIFIED（验证层在软件实现上通过 ≠ 真机驱动无危害），
不冒充实测。

## 11. 混合光追规格层（只规格，不实现）

定位：光栅主干 + 光追补账（反射/GI/阴影/ AO 中选账），
与 lighting-theory §5/§6 的回退链思想同构。本节只定
分账、回退、降噪契约与真值参照协议；加速结构构建、
着色器绑定表等实现细节不在本包规格内，落地时按目标
API 光追规范（§9 映射行）另行成文。

### 分账

- 每账声明光追与否与理由：反射（镜面 GI）、漫反射 GI、
  阴影（面积光软影）、AO——四账独立开关独立预算，
  不许「开了光追」一句话全账齐上。预算三数：
  每像素射线数（spp）、最大弹跳、射线长度上限
  （超长射线回退环境，见下）。
- 光追账与既有账互斥扣减：光追反射接入则 SSR/IBL
  镜面份额按混合权重下调；光追 GI 接入则探针 GI
  份额下调（lighting-theory §1 重复计光纪律同等适用）。
  混合权重写成公式进规格，不许两账各算满额再平均。
- 加速结构（BVH）更新账：静态几何建一次、动态几何
  refit/rebuild 分账，更新成本进帧账；BVH 内存与
  构建尖峰（场景加载/传送）声明降级（先光栅兜底、
  BVH 就绪后切光追账）。

### Miss 回退链（权重和 = 1）

射线未命中或超预算时的回退是规格的一部分，不是实现细节：

```
L = w_hit · L_hit + w_miss · L_env/sky + w_cut · L_probe/IBL
w_hit + w_miss + w_cut = 1   （逐像素逐账成立，可测）
```

- 回退链顺序声明：真命中 → 屏幕空间（SSR/SSGI，
  屏内真细节）→ 探针/IBL（远景兜底）→ 天空/环境色，
  与 Lumen/Unity 的逐级兜底同构（lighting-theory §6）；
  每级权重由命中距离/粗糙度/屏内有效性导出，公式进规格。
- 权重和验收：调试视图输出三权重通道，逐像素和
  ∈[0.99,1.01]（tuned 容差）；和 >1 即双计光，
  和 <1 即漏光变暗，两者都 FAIL 不调参掩盖。
- 粗糙表面射线：粗糙度高时单射线方差爆炸，
  规格声明粗糙阈值以上回退 IBL 的权重曲线
  （estimated 起始：roughness >0.6 以 IBL 为主），
  不许全粗糙度同 spp 硬追。

### 降噪输入契约

低 spp 光追必须降噪，降噪器输入契约在规格层定死，
换降噪实现不许改契约：

| 输入 | 要求 |
|---|---|
| 噪声辐射（逐账分离） | 反射/GI/阴影分开喂，不许合成后降噪（性格不同） |
| Albedo / 法线（GBuffer） | 与光栅 GBuffer 同源同分辨率口径，法线为 shading normal |
| 深度 + 运动矢量 | 时域重投影用，运动矢量含相机+物体运动（§12 同源） |
| 命中距离（反射账） | 虚拟深度重投影用，缺失时声明反射时域稳定性降级 |
| 方差/样本数 | 降噪强度自适应依据；无方差输入的降噪器声明固定强度档 |

- 降噪输出进合成的时点：线性 HDR 域、tonemap 前
  （particles-and-post §2.1 链序）；降噪后接 TAA 时
  两时域系统串联的鬼影风险声明，优先单时域
  （降噪时域或 TAA 二选一为主）。
- 失败长相：降噪糊掉接触影/细几何（引导信号缺失）、
  时域拖影（重投影无遮挡剔除）、反射在粗糙面成块
  （spp 不足+降噪半径过大）。验收用静帧收敛对照：
  同机位静置 N 帧后与离线真值（下）比对残差。

### 离线真值参照协议

- 真值源：离线路径追踪（同场景同材质同光照，
  spp 足够收敛、声明数值）或高 spp 光追静帧累积；
  真值与实时帧同机位、同曝光、同 tonemap 口径，
  差异只许来自算法不许来自标定漂移。
- 比对指标：逐账误差图（反射/GI/阴影分开）、
  全场 meanLum 差、指定探针像素（染色/檐下类
  lighting-theory §6 判据点）数值差；阈值 tuned
  写进验收，不以「看起来接近」关闭。
- 真值协议是参照不是目标：实时档允许系统性偏差
  （回退链/降噪的已知丢失），偏差方向与量级记录在案；
  新偏差出现（回归）与已知偏差分开报。

## 12. 神经渲染超分接口（规格层）

定位：时域超分（DLSS/FSR/XeSS 类）与神经渲染的
**输入契约与边界**。超分不是免费分辨率：输入契约
不满足时鬼影/闪烁比原生低分辨率更差，规格先行。

### 输入契约（缺一声明降级）

| 输入 | 契约 |
|---|---|
| 低分辨率颜色 | 线性 HDR（tonemap 前）或声明的显示域口径；与曝光分离喂入 |
| 深度 | 与渲染同源，声明线性/非线性、反转与否（particles-and-post §1.5 同纪律） |
| 运动矢量 | 逐像素、含相机+物体运动，单位像素、方向约定（本帧→上帧）写明；透明/粒子运动缺失处声明 |
| Jitter | 亚像素抖动序列（Halton 类）与投影矩阵偏移同源，jitter 相位逐帧推进、与 TAA 共用一份 |
| 曝光 | 当前帧曝光值/预曝光因子，超分在曝光归一化空间工作 |
| 反应掩码/透明层（可选） | 透明物、粒子、UI 分离合成的掩码；UI 永不进超分，超分后合成 |

- 渲染分辨率与输出分辨率比（质量档）声明：
  档位表（质量/平衡/性能的缩放比）为 tuned 起始带，
  实际以目标 SDK 档位为准；动态分辨率与超分联动时
  缩放比变化率钳制，防呼吸感。
- 与 TAA 关系：超分内含时域累积，与独立 TAA
  **二选一**，双开 = 双重时域糊化+鬼影；
  锐化在超分后（particles-and-post 锐化节），
  锐化量随缩放比标定。

### DLSS / FSR / XeSS 差异（规格相关面）

| 维度 | DLSS（NVIDIA） | FSR（AMD） | XeSS（Intel） |
|---|---|---|---|
| 硬件要求 | RTX Tensor Core（帧生成限更新代） | 全平台 compute（DP4a 路径更佳） | Arc XMX 最佳，DP4a 通用路径 |
| 输入契约 | 颜色/深度/MV/jitter/曝光齐全 | 同左（FSR2/3 时域档） | 同左 |
| 帧生成 | DLSS Frame Generation（光流+深度） | FSR Frame Generation | XeSS Frame Generation（版本相关） |
| 集成形态 | SDK/Streamline | 开源 SDK | SDK |
| 规格注意 | 档位与锐化口径自有 | 反应掩码对透明物重要 | 两条路径质量差声明 |

- 差异只影响可用性与质量档，不影响输入契约：
  规格按契约写一份，三家映射落地；某平台无可用
  超分时回退 TAA+原生分辨率或动态分辨率，
  回退声明不许静默降分辨率冒充超分。
- 帧生成（插帧）与超分分开声明：插帧增显示帧率
  不降输入延迟（甚至升），延迟账（§7）单独报；
  UI/准星类元素插帧伪影的分离合成声明之。

### 3DGS 确定性边界

3D Gaussian Splatting 类神经/点基渲染接入时的边界：

- **确定性**： splat 排序（深度排序）与混合顺序决定
  结果，排序不稳定（同深度并列、异步排序）= 逐帧
  闪烁且同种子不可复现；规格声明排序键与并列裁决，
  验收含同帧重渲染逐像素一致（validation-protocol
  确定性口径）。
- **与光栅混合**：3DGS 层与网格层深度合成的契约
  （谁写深度、谁测深度、透明排序归谁）写明；
  3DGS 无真几何深度（splat 中心深度近似），
  与网格穿插处误差声明，不许宣称精确遮挡。
- **光照账**：3DGS 颜色多为烘焙视角相关色，
  不响应动态光照/阴影；接入动态光照场景时
  声明其为静态账，与 GI/阴影账的互斥关系
  （lighting-theory §1 分账）——动态光照变化时
  3DGS 层不跟随是已知丢失，写进降级声明。
- **预算**：splat 数、排序成本、填充（大 splat
  overdraw 同粒子 FSE 纪律，particles-and-post §1.7）
  报数；LOD（splat 抽稀/合并）策略声明。
