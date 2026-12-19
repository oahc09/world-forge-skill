# portal-gates @approx PARTIAL

> 参考实现(可移植):理论见 spec/codevember-mechanisms.md #15 Mirage
> 与 #29 Portal。来源:2026-12-18 规格级机制深入实现(PolyForm
> Noncommercial 只学机制原创实现);单测 tests/portal-gates.test.mjs 22/22。

## 机制(纯函数核,零依赖)
两门同族:射线携带状态 {phase 时段, throughput 通量, crossings},
穿门变换状态,不复制场景。
- **奇偶门(光栅/shader)**:`parityAt(origin,dir,gates,hitDist,base)`
  数视线到命中点间穿孔径次数,奇偶选时段——shader 里材质双算按
  parity varying 选择,无第二遍绘制。`gateCrossings` 给排序穿门表。
- **状态变换门(光追)**:`transformRayThroughGate(ray,from,to)` 局部
  坐标 (u,v,w)->(-u,v,-w) 刚性真旋转(保距/保角/手性,A->B->A 对合
  恒等);`applyGateState` phase 平移取模(0.5=昼夜翻转)、throughput
  按 transmission 缩放(1=守恒)。
- `makeGateFrame(origin,normal,upHint)`+`makeGate(frame,{halfW,halfH}
  或 {radius},{phaseShift,transmission,pair})`;`rayGateHit` 孔径求交
  (双面、掠射不计、孔径内缩 eps 防边缘闪烁)。
- `traceRay(scene,o,d,{mode:'parity'|'teleport'|'bypass'})` CPU 参考
  光追(球+棋盘地面+phase 天空/日月星):parity 门内夜门外昼,
  teleport 真传送命中出口侧物体,bypass 门作不透明面板(对照帧)。
- `gateFrameSegments(gate)` 门框中心线段,供建框几何。

## 数值验收(单测)
奇偶:穿=1/偏=0/命中后门不计/双门回昼/base 翻转/圆孔径/掠射 null;
变换:保距保角 1e-12、对合恒等、phase 双穿回原、通量缩放;
光追:门内 phase=0.5、门外昼空、传送命中出口球且 crossings=1。

## 用法
```js
const G = await import(A + 'portal-gates.js');
const gate = G.makeGate(G.makeGateFrame([0, 0.2, 0], [0, 0, 1]), { halfW: 0.7, halfH: 1.0 });
// shader 侧等价:每像素 parity = 穿门数%2,颜色 = mix(dayShade, nightShade, parity)
const parity = G.parityAt(camPos, rayDir, [gate], hitDist);
```
失败模式:平面孔径(拱形轮廓靠几何/alpha 裁剪,本件不含);门框阴影
与穿门光照耦合未建模(奇偶门只换着色时段,不换光源位置的阴影图);
多门嵌套解析成立但感知未盲评;traceRay 为参考实现非 GPU 光追。
