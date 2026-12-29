# 风场研究

从仓库根运行 `node examples/field-study/serve.mjs`，打开终端显示的本机地址。浏览器默认从 CDN 加载 Three.js 0.160.1。离线可在命令末尾传同版独立文件 `three.module.js` 的路径。地址后加 `?t=2` 可暂停在第 2 秒。拖动进度条回放 0–30 秒，点击「灰模」按同一机位检查轮廓与连接。

## 看哪些现象

- [模型与参数](model.js) 用米、秒和弧度。支柱 → 轴座 → 轮心 → 叶片构成装配树。默认九片，三级预算包含轮心。改变叶片数时观察件数和连接误差。预算只覆盖逻辑节点，螺钉、环等装饰由[渲染层](scene.js)添加。
- 石块沿路径、草丛绕中心分布，基座周围留空。检查 `makeStudy().diagnostics` 里的缺口和拒绝原因。间距以中心计，实体边界可能重叠。
- 石块按放置点的湿度改变颜色、粗糙度和清漆。风轮与草丛共享一个风场采样，前者有惯性，后者有回复力。草丛以根部转动近似弯曲。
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
