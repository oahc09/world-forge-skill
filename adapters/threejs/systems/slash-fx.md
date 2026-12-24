# systems/slash-fx — 斩击 trait 派生层 @approx PARTIAL

规格：`spec/particles-and-post.md` §1.13。原理吸收自 slashfx
（MIT），原创实现，未复制源码/预设值/文案。

## 用法

```js
import { makeSlashFx, deriveSlashLook } from './slash-fx.js';
const fx = makeSlashFx(THREE, { element: 'fire', path: 'sweep' });
scene.add(fx.group);
fx.update(t); // t 秒, scrub 纯函数; swing 0.34 / life 1.10 参考时钟
```

- `element`：fire/water/lightning/crystal/light/poison/shadow
  预设，或 `traits`+`colors` 自定义（七性状 + 五角色色）。
- `path`：sweep/spin/rising/overhead 预设，或 `keys`
  自定义刀姿关键帧 `[{base:[x,y,z],tip:[x,y,z]}]`（可来自
  角色挥砍动画采样）。
- 纯核：`deriveSlashLook`（trait→层剂量+涌现相）、
  `sampleBladePath`/`sweptRibbonData`（扫掠面）、
  `breakupDeath`/`slashDecay`（定向破碎波）、`flyPiece`
  （解析飞行）、`alphaFromDualBackground`/`flipbookMeta`
  （flipbook 导出契约）、`checkSlashFrames`（帧故障检查）。

## 边界

- 扫掠面近边缘视角读作细线：路径预设已朝向默认相机，
  自定义路径须保证扫掠面投影或滚宽向相机。
- 主体层为 shader 剂量混合骨架；液膜撕裂/重液下灌/浪卷/
  切痕焦痕/自动选机位未做（PARTIAL，见覆盖矩阵）。
- 未独立盲评，机制演示级；真 GPU 帧时间 UNVERIFIED。
- 测：`tests/slash-fx.test.mjs` 260 断言。
