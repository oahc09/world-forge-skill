# vfx-stage @approx PARTIAL

> 参考实现（可移植）：舞台判据见 spec/particles-and-post.md §1.10，本文件只留 Three.js 用法与验证记录。
来源: 2026-12-20 Unity VFX round4「重做舞台再冲 4 分」+ round5 形态修沉淀；参考图仅本地学习构图/明暗/纵深量化，未复制资产/纹理/构图，全部纹理程序化生成。
精确度: @approx 机制成立、参数经验标定；真 GPU 帧时间 UNVERIFIED。

## 机制
- **三概念案** temple（暗黄昏神殿废墟，默认胜案：B 黑曜暗舞台方向 + A 神殿结构）/ obsidian（黑曜尖刺+熔岩晶）/ moss（苔石林缘）。结构/材质语言/远景/光色四维真不同，小图独立评审选优（round4：B 光色/不抢戏胜、材质地板 2.5；A 结构可读但日光给自发光特效设天花板；C 过曝出局）→ 胜案为暗舞台：特效是全图唯一高亮主体，舞台平均亮度 ≤ 主体芯 40%。
- **程序化 PBR 三图** 同一 fbm 高度场派生 color/roughness/normal（裂纹刻入高度场、苔藓按噪声+高度混入），柱身凹槽纹理变体；线性域色值纪律：石材 0.07–0.16、日光石 0.3 读作惨白（round4 实测洗白根因之一）。
- **五层纵深** 前景框景岩/草（≤画宽 18%、不挡主体）→ 中景柱列/火盆/倒柱 → 祭坛主体台 → 三层远山空气透视（线性色 0.02–0.09 递增、雾色同系）→ 天空渐变+fbm 云带+星月。远山生硬色块根因：色值过高+雾色过亮，压到近天空暗部才成立。
- **形体** Lathe 柱础/柱头/阿巴克斯、断柱锯齿顶、横梁残段、倒地柱鼓、实例化石板（逐块色差/高差/缝隙）、水洼低粗糙反光、接触 AO 盘、祭坛三级台+弱发光环。
- **round5 形态修** 柱补光（相机侧暖反弹+冷填充，强度<<太阳）+柱身/柱础柱头材质分区+环箍消死黑；远景换 forms/distant-ridge 三层真脊线（暗 tint 压空气透视量级）删城堡平剪影；火盆侵蚀锥壳真火焰+炭块降 emissive（治橙蛋）；石板逐块色差/倾角加大、草压暗矮化+实例色差、前景岩换 forms/stone-piece 节理刻面。
- **光照** 半球+阴影太阳+蓝 rim；sky 可克隆进 PMREM 作 scene.environment（IBL），envMapIntensity 石材 ≤0.3 防洗白；火盆点光闪烁（update(t) 驱动天空云与火光，确定性函数）。

## 用法
```js
const { makeVfxStage } = await import(A + 'vfx-stage.js');
const stage = makeVfxStage(THREE, { concept: 'temple', seed: 7 });
scene.add(stage.group);
scene.fog = new THREE.FogExp2(stage.pal.fog, stage.pal.fogD);
// 可选 IBL: pmrem.fromScene(只含 stage.sky 克隆的场景) -> scene.environment
// 帧循环: stage.update(t);
```
失败模式：舞台亮度接近主体芯必抢戏（日光案天花板）；远山色值 >0.1 读作平面色块；石板无逐块色差读作棋盘；火盆炭火 emissive 过高读作蛋黄平面色块（round5 侵蚀火焰壳治）；草太高太亮读作塑料刺；柱无补光整柱死黑、远景平剪影（城堡/色块山）断纵深（round5 补光+distant-ridge 治）。逐项 round4 实渲对照见研究原件（证据图未随包）。
验证：tests/vfx-stage.test.mjs（概念案差异/布局不变量/确定性）；实渲与盲评见 spec/evidence-ledger.md Unity VFX round4 条。
