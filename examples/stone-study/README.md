# 岩石标本

用固定机位观察一块程序化生成的岩石，查看同一模型的灰模和材质帧，再用随包工具检查 PNG。场景采用米制，静态无时钟。轮廓、刻面与落地接触在灰模中可读，最终帧用冷暖光色分开主体和台面。停止条件是两种帧都能导出，最终帧通过下方三道门。

[场景 IR](scene-ir.js) 保存相机、灯光、稳定主体 ID、尺寸和种子。[渲染入口](scene.js) 读取 IR，将 Three.js 注入 [石块生成件](../../adapters/threejs/forms/stone-piece.md)，并按生成件的底面偏移贴地。

## 生产入口自检

从包根运行，输出目录放在包外。需要本机 Chrome/Edge，必要时设置 WORLDFORGE_BROWSER。可省略最后的 Three.js 模块路径，改用 CDN。

```sh
node examples/stone-study/produce.mjs ../stone-runs /path/to/three.module.js
node examples/stone-study/produce.mjs ../stone-runs /path/to/three.module.js --negative
```

第一条运行一个候选，生成带碎石的棚拍灰模，四门通过后才给岩面和台面绑定程序材质，采集 renderer.info、贴图、组装、密度和门禁证据。单候选未做独立评审，预期 PARTIAL。第二条故意声明错误占宽带，预期结构 FAIL 且不生成 candidate.png。命令成功只表示符合上述预期。每次打印独立的证据目录。

改造其他场景时沿用 produceStatic 回调，将示例的脚本 launch 换成本题已有的 out，替换题材规格、生成件、声明和场景网址。页面显式回传实际的 PNG、计数及材质，按阶段分开渲染。不要将脚本自检登记为自然触发。

## 同机位对照

默认走自适应曲面、岩面高度场与摄影棚光照。地址末尾加 `?shape=0&lighting=0` 回到旧版。单查网格时用 `?grain=0` 和 `?shape=0` 比较，前者保留新形体但关闭细纹，后者关闭新形体与细纹。单查光影用 `?lighting=0`。逐项开关及近似边界见 [光影规格](../../spec/render-quality.md) 第 6 节。

## 运行并检查

在仓库根目录启动示例，打开终端打印的本机地址。示例用 Node.js 24 和支持 WebGL 2 的浏览器验证。默认从 CDN 加载固定版本 Three.js 0.160.1。

```sh
node examples/stone-study/serve.mjs
```

离线时，可将本机已有的同版本 `three.module.js` 路径作为最后一个参数传入。示例服务只监听本机。

1. 勾选「灰模」，观察轮廓、刻面与台面接触。可导出 `stone-graybox.png` 留档。
2. 取消勾选，点击「导出 PNG」，将 `stone-study.png` 保存到仓库根目录。
3. 执行下列命令。最后一条使用固定机位下的归一化主体外框。改机位后须重新量框。

```sh
node tools/first-draft-gate.mjs lint examples/stone-study/scene.js
node tools/frame-gate.mjs stone-study.png
node tools/pixel-assert.mjs stone-study.png
node tools/verify.mjs separation stone-study.png --subject 0.292,0.269,0.724,0.811
```

这个示例用于验证安装、引擎接入和机械门。画面优劣与跨设备性能仍需各自评估。

## GPU 帧时验证（探针钩子）

场景已注册 `window.__worldforgeProbe` 合作式钩子，可用整场景
GPU 帧时工具测量。URL 参数 `?probe=1&width=&height=&pixelRatio=&quality=high|medium|low|auto`
控制分辨率、像素比与质量档；渲染器身份由工具从真实 WebGL2
上下文实测，本页不自报。固定端口起服务后在另一个终端运行
（真机测量不要带 `--software-control`，带上它的是负对照，
必须判 BLOCKED）：

```sh
PORT=18734 node examples/stone-study/serve.mjs
node tools/gpu-verify.mjs --scene "http://127.0.0.1:18734/?probe=1&width=1920&height=1080&pixelRatio=1&quality=high" --target-p95 16.7 --samples 240 --warmup 60
node tools/gpu-verify.mjs --scene "http://127.0.0.1:18734/?probe=1" --software-control --target-p95 16.7
```

口径与证据边界见 `spec/eval-freeze-four-arm-mechanisms.md` §4。
帧时只证性能不证画面。
