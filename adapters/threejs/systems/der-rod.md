# der-rod @approx PARTIAL

> 参考实现(可移植):理论见 spec/codevember-mechanisms.md #4 Tangle。
来源:2026-12-18 规格级机制深入实现(PolyForm Noncommercial 只学机制
原创实现);单测 tests/der-rod.test.mjs 13/13。

## 机制(纯函数核,零依赖)
离散弹性杆 DER:自由度=中心线顶点 x_i + 每边扭转角 theta_i;参考标架
沿杆平行移动(零参考扭转),材料标架 d1/d2 由 theta 旋转参考标架。
能量三项(拉伸 EA/弯曲 EI/扭转 GJ,自然曲率 kappa[1/m]+自然扭转率
[rad/m,静止 dtheta/ds;右手螺旋 Frenet 挠率 +tau 对应 -tau]):
- `createRod({points,EA,EI,GJ,rhoA,naturalCurvature,naturalTwistRate})`
- `energy()` 分项账;`frames()` 给 t/u/d1/d2(管渲染+扭转条纹用 d1)
- 力三档:`forces()` 反向模式 AD 精确梯度(tape,平行移动无三角
  Rodrigues 形式,与数值梯度差 ~1e-7);`forcesNumeric()` 中心差分
  对照;`forcesAnalytic()` 解析近似(kb Jacobian 链式,标架变分项
  忽略——natW=0 误差<0.5%,natW 大时可达 ~13%,只作快速档)
- `step(dt)` 半隐式 Euler 动力学,拉伸波速 CFL 自动子步(上限 400,
  超限须降 EA/升 rhoA/改准静态;位置全钉时传 substeps:1)
- `relax()` 准静态松弛:弯曲/扭转力显式+边长 XPBD 投影(绕 EA 病态
  刚度),theta 人工惯量只改路径不改平衡;悬臂/成螺旋走此路
- `minimize()` L-BFGS 最小化总势能(EA/EI 病态比下收敛慢,备用)

## 数值验收(单测)
AD=数值梯度;Hooke 端部力;悬臂挠度/Euler-Bernoulli=0.92;
扭转梯度=T/GJ;自由杆能量漂移<0.2%、动量守恒 ~1e-17;
解析螺旋自然能量<直杆 2%,直杆松弛成螺旋能量降>90%。

## 用法
```js
const { createRod, straightRodPoints } = await import(A + 'der-rod.js');
const rod = createRod({ points: straightRodPoints(30, 3), EA: 2e4, EI: 1, GJ: 0.8,
  naturalCurvature: [3.19, 0], naturalTwistRate: -0.68 }); // 螺旋静止形
rod.relax({ pins: new Set([0, 1]), pinTheta: new Set([0]), dt: 0.0012, damping: 6, maxSteps: 6000 });
const { d1 } = rod.frames(); // d1 方向画条纹显扭转
```
失败模式:dt 超 CFL 且子步触顶 -> 爆炸(先查 EA/rhoA);相邻切向反平行
(折叠 180°)平行移动退化;自接触/摩擦未实现(#4 接触部分仍规格级),
绳结/缠绕题须另加接触层;各向同性 EI,扁带类须扩双弯曲刚度。
