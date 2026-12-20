# 岩石标本

用固定机位观察一块程序化生成的岩石，查看同一模型的灰模和材质帧，再用随包工具检查 PNG。场景采用米制，静态无时钟。轮廓、刻面与落地接触在灰模中可读，最终帧用冷暖光色分开主体和台面。停止条件是两种帧都能导出，最终帧通过下方三道门。

[场景 IR](scene-ir.js) 保存相机、灯光、稳定主体 ID、尺寸和种子。[渲染入口](scene.js) 读取 IR，将 Three.js 注入 [石块生成件](../../adapters/threejs/forms/stone-piece.md)，并按生成件的底面偏移贴地。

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
node tools/verify.mjs separation stone-study.png --subject 0.298,0.25,0.727,0.782
```

这个示例用于验证安装、引擎接入和机械门。画面优劣与跨设备性能仍需各自评估。
