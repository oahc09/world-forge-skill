# UI 布局、动效与玻璃控件（MengTo/Skills 吸收，MIT）

来源：web-design117+ui9 按机制族蒸馏。风格卡形容词层不吸收，只取token骨架。数值作者起步值标tuned。

## 1. 布局 token schema
32张风格卡共享骨架：一个responsive inset+max-width贯穿nav/正文/卡片/footer；结构线在独立pointer-transparent层略在内容inset外；层级靠邻近对齐不靠嵌套容器；每视口一个焦点。guide线不透明度10–17%；framed-grid 1px边框gap16 pad clamp(16,2vw,28) bracket18；display clamp(3rem,8vw,8.5rem)近实心行高、label≥11px、body16–18px、正文measure独立于display。排印三角色 display身份/body阅读/mono索引；装饰数字低对比位置可预测；真实标题在语义HTML图只是呈现。字幕HUD：1080p label13px大写/body20px/inset16、面板先按完整句定尺寸、24fps约13帧打完。

## 2. 动效 token 双口径（别混）
产品UI：micro120–200ms、状态180–260、popover220–320、段落入场400–800、hero800–1600、stagger40–90。电影叙事：文字揭示0.8–1.1s、卡片0.9–1.2、词stagger35–70ms、行80–140、卡60–100、Lenis lerp0.08。缓动共性 power3.out/power4.out/expo.out/cubic-bezier(0.16,1,0.3,1)；入场ease-out退场ease-in更快；stagger引导阅读序；全站一个smooth-scroll引擎；reduced-motion渲染最终态非缩短时长。验收：动画中阅读控件稳定可点、导航CTA入场完成前可用、无JS静态首帧完整。

## 3. 玻璃控件两档（不许混称）
CSS档frost：backdrop blur(18px)saturate(140%)、填充rgba(15,23,42,0.45/0.62)、radius24、内高光inset0 1px0 rgba(255,255,255,0.12)；progressive-blur 8层0.5→64px倍增每层mask12.5%步进总高12%。
真折射档：场景渲染到纹理、圆角矩形SDF法线、平面保细节高曲率只给肩部、沿法线外采样rim反射、掠射才色散。IOR1.46、偏移thicknessPx*ray.xy/max(-ray.z,0.15)、black-glass中心约70%黑、RGB分离只掠射几px、rim1px带亮度地板。press高斯凹陷+局部减光学厚度，release波700–1000ms crest/wake双高斯、距离物理像素空间（宽方按钮波速一致）；moss按压85ms释放150–220ms。控件本体真HTML（焦点命中键盘），shader只画光学层，同progress驱动。验收：斜线测试靶面内可辨肩部弯曲rim衔接、亮暗背景、标签锐利、键盘全程、≥44px触摸、fallback同填充、1×2×都查。禁blur冒充折射。

## 4. 氛围与落地页纪律
氛围层有界section内、密度按面积、每系统可命名职责toggle关掉变差才留；选型约40+颗canvas、少量DOM/SVG、数千真3D才WebGL；dither像素格肉眼可见非film grain；落叶侧滑由翻滚同相位驱动；depth-snow深度4–13 focus6.5、9采样扫36ms快门；weather倾斜∝v²、闪电DOM层文字之下opacity≤0.18；文字scrim对比正文≥4.5:1大字≥3:1、像素预算280万。hero对象短循环快首帧poster兜底、按材质合并、draw call比三角更决定帧率（1.3M三角18calls可120fps，200k/900calls不行）；台阶退台deck封口防自发光漏轮廓。

## 5. 转化页（仅展示站）
首屏主张/主CTA/证明信号/产品视觉、一个主CTA、证明紧贴主张、FAQ6–12、证明真实或标sample、CTA动词一致、200%zoom/focus/mobile wrap。

验收：token表可机械查、玻璃斜线靶、动效双口径不混、氛围toggle。

## 6. UI占幅下限压缩（rerun10 R9 glass/mouthful 实证）
> 反例登记（输轮·不叠终版·禁默认）：盲评双输，前景 hero 型 UI 禁压；本节只登记压缩顺序与失败边界，不作默认动作。
- 压缩顺序：先去容器（panel 背景/边框/blur 占幅大过文字本身，裸字+投影保留可读），再降字号内距（标题->12px、按钮 padding 3x9），最后降功能带高（键盘 46->32px、键帽带高占屏高 15.7%->9.3%）。glass UI 占幅估算 7.6%->3.5%。
- 腾出幅面必须还给主体（相机 dist 7.5->6.9 主体 +9%），只缩 UI 不放大主体=背景空幅变大（mouthful bright 反升实证；svg meet 受宽限时主体增幅不自动兑现，须改形体宽高比）。
- 功能保留声明随压缩一起交付：控件只缩不删，逐项点名仍可点；下限由可点面积与可读字号定，不由美观定。
- 张力声明：当 UI 件本身是参考图前景 hero（如 Astra 大键帽）时压缩与构图相悖，须在 log 明说并待盲评判回弹，不默认压到底。
