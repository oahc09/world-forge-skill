# grass-system @approx

> 参考实现（可移植）：理论/参数见 spec/vegetation-and-forms.md §1，本文件只留 Three.js 用法与验证记录。

程序化草地生成件，替已退役 `grass-tuft`(archive/)（平条/锥簇 = 深色尖刺重复感）。

## 机制
- **Bezier 草叶**：二次 Bezier 中心线（基竖直→尖弯垂），宽度 (1-t)^0.8 收分，
  aSide 插值叶缘压暗/中脉高光；每实例一簇多叶扇开（默认 5 叶 × 3 段）。
- **实例化 + 相机锚定网格**：实例只存格坐标，世界位置 = 相机吸附原点 +
  mod 回绕；随机量由世界格索引 hash 派生，相机移动草不游泳；远距 hash
  抽稀（边缘留 25%）+ 高度淡出防弹出。地形高度/密度遮罩走纹理采样。
- **风多层噪声**：阵风波（fbm 两倍频沿风向行进，压弯成波浪带）+ 扑动 +
  逐叶相位，弯曲 ∝ t²。
- **透光渐变**：wrap diffuse + SSS 近似（视线对太阳叶尖透亮）+ 根部 AO +
  基深尖亮渐变 + 逐簇偏黄变体。

## 用法
```js
const { makeGrassSystem, heightTextureFromFunction, maskTextureFromFunction }
  = await import(A + 'grass-system.js');
const bounds = { minX: -64, maxX: 64, minZ: -84, maxZ: 44 };
const grass = makeGrassSystem(THREE, {
  extent: 82, grid: 150, bladeHeight: 0.44, bladeWidth: 0.11,
  sunDir, bounds,
  heightTexture: heightTextureFromFunction(THREE, hillH, bounds),
  maskTexture: maskTextureFromFunction(THREE, (x, z) => /* 房屋/路=0 */ 1, bounds),
});
scene.add(grass.mesh);
// 每帧: grass.update(camera, time)
```

## 标定要点（肉眼可辨纪律）
- tile/格尺寸：extent/grid ≈ 0.5m 一簇，前景才读得出叶；格 >0.8m 必稀疏尖刺。
- 叶宽 0.09–0.13m、叶高 0.35–0.55m（风格化放大，真实草叶宽 5mm 读不出）。
- 根色贴地表色、尖色亮一档；SSS 只在逆光读得出，顺光靠基尖渐变。
- 遮罩必须挖房屋/路面/镜头前 3m，否则草穿建筑/糊镜头。

## 诚实边界
- 自定义 ShaderMaterial 不接收阴影（与 v4 tuft 同档），接地靠根部 AO+接触影。
- SSS 经验透光非真散射；风顶点弯曲非物理模拟。
- 高度纹理 HalfFloat；遮罩 bounds 外密度 0。真实 GPU 帧时间须实测，
  SwiftShader 截图耗时不代表真机（实例数×叶数×段数×2 = 三角数，stats 可查）。
