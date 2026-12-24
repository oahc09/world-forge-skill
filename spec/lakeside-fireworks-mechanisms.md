# Lakeside Pixel Fireworks 湖畔像素烟花机制（2026-12-24，PARTIAL）

对象：firework.domintai.com（标题 Lakeside Pixel
Fireworks · Interactive Winter Town，加载文案提及
wave field；本体 JS 空壳、搜索无介绍，玩法画面
未亲验、许可未证实）。以下按标题题材通则原创，
不称复刻、不声称原站有这些功能。粒子/后处理/
像素相场已有覆盖（spec/particles-and-post、
spec/pixel-phase-mechanisms），缺的是「像素烟花+
湖面波场倒影+冬夜小镇」组装账。纯核
`adapters/threejs/detail/lakeside-fireworks.js`
（@approx，常数为艺术起始带）。

## 1. 像素量化火花
火花位置吸附像素格、轨迹逐格跳，不出中间色、
不做平滑抗锯齿——利落像素感来自量化与调色板
守恒，不是低分辨率糊图（`pixelSparkStep`、
`paletteAudit`：颜色必须在板内）。

## 2. 弹体生命周期
升空（尾迹）→爆开（径向初速）→下落（重力+阻力）
→熄灭（亮度衰减到零才回收）。爆心高度、火花数、
寿命三账决定一发读作烟花还是噪点
（`burstLifecycle`：阶段由时刻解析判定、scrub 一致）。

## 3. 湖面波场倒影
倒影不是镜像复制：关于水线镜像后被波场横向
错位、纵向拉长、亮度衰减；波相位随时间走，
倒影闪烁与波同步。无波错位的倒影读作贴图
（`lakeReflectionAudit`：镜像+错位有界+衰减<1）。

## 4. 烟花光耦合小镇
爆光照亮雪地/屋顶/湖面，强度按距离衰减、颜色
随爆色；窗灯暖光与天空冷色分账，爆光不许冲掉
窗灯层次（`townLightCoupling`）。

## 5. 冬夜小镇分层
天空/远山/小镇剪影/湖面/前景雪岸五层，窗灯是
小镇层的语义点不是随机撒点；雪地承接爆光与
窗光的地面反光（`townLayerAudit`）。

## 6. 终幕密度预算
多发同爆火花总数与 overdraw 有预算，超限先减
每发火花数不减发数（终幕读作齐射）；像素格
占用率可机械判定（`finaleBudget`）。

## 7. 登记未做
原站交互方式（点击发射？自动秀？）未证实，
指针映射只登记不立项；真渲染/音效是宿主工程。
未实渲，效果 PARTIAL。
