# 风场研究

从仓库根运行 `node examples/field-study/serve.mjs`，打开终端显示的本机地址。浏览器默认从 CDN 加载 Three.js 0.160.1。离线可在命令末尾传同版独立文件 `three.module.js` 的路径。地址后加 `?t=2` 可暂停在第 2 秒。拖动进度条回放 0–30 秒，点击「灰模」按同一机位检查轮廓与连接。

## 艺术方向与资产对照

用左上角菜单或以下查询参数切换。保留相同种子，固定在第 2 秒检查。

| 地址后缀 | 观察点 |
| --- | --- |
| `?art=study&t=2` | 原标本，居中、固定机位 |
| `?art=dawn&t=2` | 晨光，旗绳引导、明暗分带、先推后拉 |
| `?art=night&t=2` | 月夜，低机位、引路灯阵列、先拉后推 |
| `?art=night&t=2&asset=procedural` | 同一灯体改用旋转剖面生成灯罩 |
| `?art=night&t=2&story=off` | 保留机位和配色，去掉灯径、局部灯光和足迹。晨光下同样可关闭旗绳与足迹 |

在控制台用 `window.__worldforgeProbe.directionReport()` 查六维标签、计划色彩、构图和资产拒绝记录。晨光或月夜下调用 `window.__worldforgeProbe.focusStill(0.065)` 返回以轮心为焦点的画布。单位米，0 为针孔，非零取 16 个样本，按显示图线性化平均，仅适合静帧，常规帧时不含该操作。天空为屏幕背景，竖屏优先保护风轮。

夜景复用随包原创灯罩，见 [props.json](props.json)。试用本地静态网格时运行 `node examples/field-study/serve.mjs <three.module.js> <自选清单.json>`，服务将以该文件替代默认清单。只指定允许本机浏览器读取的清单。沿用示例字段，positions 是扁平 xyz，indices 是外向三角形，hash 由 `meshDigest(entry)` 生成。role 为 lamp-cap，目标宽 0.34 m，每盏灯含绳段最多 520 三角形。asset=auto 可回退，asset=library 要求合格原件。贴图与骨骼不在这个静态入口解码。外部署名义务见报告，分发前核对许可。

## 生境与运动对照

同一机位打开 `?t=2`（生长期）、`?t=2&season=0.5`（休眠期）和 `?t=2&meadow=off`（平地锥形草对照）。season 取 0–1 年周期。季节只改变草丛长势与颜色，种子、根位和风轮保持一致。对照同时移除坡地和远景，不用于拆分单项性能成本。近景 52 块石头与 68 丛草单独计数，远景报存活簇数。坡地按解析高度和局部切平面近似，网格离散会产生少量接触偏差。

点击「运动诊断」或打开同一服务的 `/motion.html`。以 1/120 秒固定步采样 8 秒，可拖动回看双球首撞、枝条关节、浮箱与四足接触。平面图用于检查机制，横向显示范围按各图适配。风载按演示比例换算为枝条加速度与浮箱风速。整段风车回放到 30 秒停止，周期性仅针对阵风分量。

## 表面对照

固定在 `?t=2`，与 `?t=2&surface=off` 对照。每次只追加一个选项。用 `&background=dark` 换天空与雾色，用 `&angle=side` 改角度，用 `&distance=near` 或 `&distance=far` 改距离。`&light=cool` 同时切换光向和色温。检查漆层、金属和轮心在不同条件下是否仍可区分。

## 五通道采集与自动曝光复验

在服务地址后加 `?probe=1&t=2&width=640&height=400&pixelRatio=1`，等待场景出现。在浏览器控制台执行以下代码。只在探针模式开放曝光编辑，采集期间保持时间、画幅和相机不变。

```js
const p = window.__worldforgeProbe;
const reference = p.captureEvidence();
p.setExposureEV(2);
const bright = p.captureEvidence();
console.table(p.locateDifferences(reference, bright).findings.slice(0, 5));
const repair = await p.repairExposure(reference);
console.log(repair.verdict, repair.applied, repair.ledger?.experience);
```

`reference` 包含 RGB、线性深度、视空间法线、材质、对象编号与名称表，编码和限制见 [诊断视图](../../spec/diagnostic-views.md)。`setExposureEV` 接受 −4 到 +4 档。取参考帧后改变时间导致物体移动时，`REFERENCE_MISMATCH` 表示拒绝用曝光修位置差异。相同参考与输入得到 `NO_DEFECT_DETECTED`。采集和自动修复会同步回读多帧，请与常规计时分开运行。

曝光恢复只适用于同一场景已有可信参考的回归检查。只在多个对象同向变化、其余四通道不变、曝光试探响应可重复时试修。每轮最多移动 1 档，最多 5 轮，以前景 RGB 通道平均绝对误差不超过 1 个字节值为验收线。无法达标则恢复调用前的曝光。整体色调、艺术偏好、局部材质缺陷需另行判断。

## 看哪些现象

- [模型与参数](model.js) 用米、秒和弧度。支柱 → 轴座 → 轮心 → 叶片构成装配树。默认九片，三级预算包含轮心。改变叶片数时观察件数和连接误差。预算只覆盖逻辑节点，螺钉、环等装饰由[渲染层](scene.js)添加。
- 石块沿路径、草丛绕中心分布，基座周围留空。检查 `makeStudy().diagnostics` 里的缺口和拒绝原因。间距以中心计，实体边界可能重叠。
- 石块按放置点的湿度改变颜色、粗糙度和清漆。风轮与草丛共享一个风场采样，前者有惯性，后者有回复力。草丛沿局部切面扎根，用随高度增长的剪切近似弯曲。
- 运行 `node tests/motion-system.test.mjs` 检查固定步回放、超预算、布局、材质响应与连接。界面显示采样时刻的最大锚点距离，不覆盖实体碰撞。示例用于验证机制协作，未作独立视觉评分。

## GPU 帧时验证（探针钩子）

场景已注册 `window.__worldforgeProbe` 合作式钩子，可用整场景
GPU 帧时工具测量。URL 参数 `?probe=1&width=&height=&pixelRatio=&quality=high|medium|low|auto`
控制分辨率、像素比与质量档，probe 模式暂停自动播放、由探针
逐帧驱动；`quality=auto` 按真实帧间隔 p95 走动态质量阶梯
（只调像素比与阴影，MSAA 需重建渲染器）。渲染器身份由工具
从真实 WebGL2 上下文实测，本页不自报。固定端口起服务后在
另一个终端运行（真机测量不要带 `--software-control`，带上
它的是负对照，必须判 BLOCKED）：

```sh
PORT=18735 node examples/field-study/serve.mjs
node tools/gpu-verify.mjs --scene "http://127.0.0.1:18735/?probe=1&width=1920&height=1080&pixelRatio=1&quality=high" --target-p95 16.7 --samples 240 --warmup 60
node tools/gpu-verify.mjs --scene "http://127.0.0.1:18735/?probe=1" --software-control --target-p95 16.7
```

口径与证据边界见 `spec/eval-freeze-four-arm-mechanisms.md` §4。
帧时只证性能不证画面。
