# exact-loop @approx

> 参考实现(可移植):理论见 spec/codevember-mechanisms.md。
来源:2026-12-17 akella Codevember 30 日逐个研究提炼(PolyForm
Noncommercial,只学机制原创实现);单测 tests/exact-loop.test.mjs 21/21。

## 机制(纯函数核,零依赖)
- **螺旋循环** screwLoop/screwIndex:一周期前进 K 节点+一螺距,
  整数圈守卫(非整数接缝必跳直接抛错)。
- **自相似层级** selfSimilarLevels:log 尺度匀速,层级轮换+交界 fade。
- **年龄生命周期** ageEnvelope/cohortAge:分段包络+出生错相队列。
- **烘焙容差打包** packKeyframes/packMaxError:贪心最少关键帧,
  插值误差≤tol 验收(半像素容差的世界单位换算由调用方给)。
- **传播前沿** onsetField:Dijkstra 脉络速度场(腐蚀/生长到达时间)。
- **焦散亮度** causticBrightness:1/|det(I+depth·H)| 钳制。

## 用法
```js
const E = await import(A + 'exact-loop.js');
const s = E.screwLoop(t, 6, { pitch: 2, nodesPerLoop: 8 });
const kept = E.packKeyframes(bakedFrames, pixelTolWorld);
const onset = E.onsetField(w, h, speedMap, [[x0, y0]]);
```
失败模式:容差按世界单位给错数量级会压掉运动;onset 速度图须
脉络通道先行标定;自相似 fade 层数不足时外层 pop。
