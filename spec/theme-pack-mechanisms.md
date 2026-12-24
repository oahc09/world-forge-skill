# 双模式主题包交付物（PARTIAL）

来源：yuzhiqiang1993.github.io/antigravity-themes 站体空壳（主题清单
抓不到），证据来自其贡献指南。主题资产许可未见，不复制。只学机制
原创 detail/theme-pack。

## 分工
WCAG 正文门、壁纸运动纪律、OKLCH/CVD 已有不重做。缺交付型账：
1. themeAudit：light/dark 配对齐全、18 个 syntax token 逐个在场、
   对比度矩阵（正文/primary ≥4.5、注释 ≥3.0 这一档）、明背景须真
   比暗背景亮——简单反色判问题。
2. wallpaperZoneAudit：home 主视觉只占上半区向下淡出、chat 细节只放
   左右边缘，阅读中心不许被壁纸侵占。
3. svgSafetyAudit：禁 script/foreignObject/外部 URL、体积预算、
   prefers-reduced-motion 是否声明单独报。
4. petSheetAudit：声明式桌宠精灵表 512×256、4×8 网格、脚锚、
   台词≤28 字且占位符不许丢，零 JS 纯声明。
登记不吸：社区注册表治理（所有权/评分/曝光）属运营非世界生成。
PARTIAL：未抓到真实主题包逐件核，阈值按指南声明未亲测 CI。
