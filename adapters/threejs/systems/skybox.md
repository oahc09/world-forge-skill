# skybox @bound

> 参考实现（可移植）：理论/参数见 spec/render-systems.md §3，本文件只留 Three.js 用法与验证记录。
来源: 用户判定"缺失天空盒导致背景单调"(fresh3 v7); 替代 gradient-sky 纯色带壳
精确度: @bound 参数有界(独立评审待定)
定位（2026-12-17 P1）:天空主推件;helpers/gradient-sky 已降极简档(纯渐变+太阳盘),仅低预算/背景大半被遮时用。

## 内容
四段渐变 + 日/月盘(pow 盘面+双层 halo, >1 进 bloom) + fbm 云层(平面投影双层漂移,
太阳侧亮边 silver lining + 朝日透光, 地平淡出) + 星空(三层 hash 星+闪烁) +
银河带(fbm 密度+暗尘埃带挖空+带内密星) + 地平余晖。云在星上合成(遮星)。
预设 night/dawn/day/dusk; sunDir 与 lighting key 同源(单一事实源)。
输出 pow(c,2.2) 转线性喂 post-system ACES 链(与 gradient-sky 同约定)。

## 用法
```js
import {makeSkybox, sunDirection} from '.../adapters/threejs/systems/skybox.js';
const sunDir = sunDirection(azimuthDeg, elevationDeg); // 或直接给向量
const sky = makeSkybox(THREE, 'night', {sunDir, radius:400, time:2.35});
scene.add(sky); // renderAt 内 sky.userData.setTime(t)
```
天空进 sceneCubemapIBL 捕获 => IBL 反射含云/盘面, 非空渐变。
失败模式: coverage 过低云糊满天/过高无云; radius 须 < camera far 且 > 场景;
云投影在天顶拉伸(平面投影固有), coverage 调参看诊断帧不看数值。
诚实边界: 2D fbm 云非体积云, 无自阴影; 星非真实星表; 单壳无视差。

2026-12-18:宽辉光/云透光/镶边指数 9/18/6→3/5/3 并压增益——高指数在 s≈0.75-0.9 陡降+ACES 饱和平台投影成竖直硬缝(沙丘盲评抓获,隔离渲染定位);日盘/紧辉光保锐利。
