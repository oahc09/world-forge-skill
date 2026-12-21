# vfx-forms @approx PARTIAL

> 参考实现（可移植）：形态表示判据见 spec/particles-and-post.md §1.10，本文件只留 Three.js 用法与验证记录。
来源: 2026-12-20 Unity VFX round5「换形态表示」沉淀；程序化原创，无外部资产/纹理。
精确度: @approx 机制成立、参数经验标定；真 GPU 帧时间 UNVERIFIED。

## 机制（每道 A=粒子/盘面现件在 vfx-recipes，B/C=本件实体表示）

- **爆炸 shell/hybrid** `makeFireballShell`：SDF lobe 融合计划
  （`fireballShellPlan` 基元表，方向高斯隆起近似 smooth-min 融合面，
  声明近似非真等值面提取；静态真提取走 forms/sdf-form）+ fbm 噪声
  侵蚀体积壳 shader（温度 ramp 五段、侵蚀 alpha、ndv 收边）+ 暗冷
  烟壳（蓝灰与晚霞暖橙色相分离、底部暖边受火光、顶部覆盖留火光
  窗口）；hybrid 加 membrane 火舌（沿方向性喷射锥）、受光实体碎片
  弹道、地面尘环。失效：壳 alpha 全满读作熔岩球；烟与背景同色相
  读作晚霞的一部分；各向同性 lobe 读作圆团（喷射锥给方向）。
- **传送门 tunnel/ribbon** `makePortalTunnel`：tunnel=真三维隧道
  （内壁锥壳厚度视差 + 7 层撕裂环半径/深度递减交替旋转 + 螺旋管带
  盘旋入喉 + 喉部暗盘消失点 + 门缘实体碎片）；ribbon=5 条螺旋宽带
  实体带 + 撕裂 rim。失效：环同半径同深度读作靶心贴纸；壁 alpha
  过高读作塑料管；无喉部暗盘透见背景。
- **闪电 tube/hybrid** `makeLightningBolt`：管状几何主通道
  （`lightningPlan` 段表、Murray 半径收分、节点隆起亮斑、芯亮度
  封顶 ~1.3 不过曝白管、晕管壳芯:晕≈1:3）+ 分叉细管空中收尾 +
  落点裂纹发光实体带；hybrid 与粒子晕/分叉叠加（管变细）。失效：
  芯 glow 拉满读作白管；分叉同亮读作蛛网；无裂纹/环境闪光脱节。
- **治愈 bud/core-ribbon** `makeHealBud`：bud=有机花芽
  （organic-surface membrane 双环花瓣开合呼吸 + thickness-volume
  jade 透射光核去塑料 + 花蕊管/光珠 + 叶座）；core-ribbon=透射光核
  + 3 条螺旋实体宽带 + 瓣膜裙。失效：水晶 flatShading+高 emissive
  读作塑料图标；花瓣 opacity 全满无 fresnel 读作纸花；光核过曝。

- **混合 mix-*（blind1 后）**：纯换形态盲评输给旧形态（熔岩球/
  卡通贴纸盘/霓虹管/塑料白菜），mix 变体 = 旧成立件为主体 +
  实体只做内层：爆炸 mix-shell/mix-crack 小破碎火核+粒子烟火
  外层膨胀（壳大而实必读熔岩球，须缩小+侵蚀间隙+外层扩散）；
  传送门 mix-rings/mix-helix 盘面涡旋居中+subtle 深环/细螺旋管
  （尖刺/波浪环读卡通贴纸，螺旋管过亮读线描蚊香）；闪电
  mix-halo/mix-nodes 锯齿白芯条带主弧+管细晕/节点（光滑等宽管
  读霓虹管，节点过亮读珠串）；治愈 mix-bud/mix-ribbon 半透明
  去饱和瓣（厚度渐变/瓣尖透光/弱脉纹）+螺旋粒子时序+小光核
  （不透明饱和瓣读塑料白菜，瓣叠加洗白须降 opacity 与色深）。

组装包内件：organic-surface（membrane）、branch-curve（平行移动
标架/Murray）、thickness-volume（jade 透射）、sdf-form（lobe 计划
同族）。新写：侵蚀壳/隧道/芯晕管/花芽组合 shader 与几何，包内无
现成件，属 VFX 形态层通用机制。

## 用法

```js
const { makeVfxForm, VFX_FORM_VARIANTS } = await import(A + 'vfx-forms.js');
const form = makeVfxForm(THREE, 'explosion', 'hybrid', { seed: 42 });
form.object3d.position.y = 0.5;
scene.add(form.object3d);
// 帧循环: form.update(t);  // t 纯函数, scrub 一致
// 配套粒子层按形态隐藏主体层 (demo-entry HIDE_LAYERS 表为参考)
```

失败模式：实体形态与粒子主体层同开必双主体打架（隐藏表须逐道
登记）；侵蚀/alpha 参数随背景亮度重标定；update(t) 外改 uniform
破 scrub。验证：tests/vfx-forms.test.mjs（计划确定性/Murray/纵深/
双环）；实渲候选对照与盲评见研究原件（证据图未随包）。
