# 浏览器加载代码挖掘与证据分级机制（PARTIAL）

来源：用户 2026-12-25/26 明令「浏览器加载代码都可以看」「挖掘代码」，
11 站实测（bisat/transient/nocturne/fish/night-pool/filament/frost-shatter/
hitotsubu/one-square-metre/terrarium/studioziver day-052）。
证据边界：实时浏览器工具不暴露 DevTools Network/HAR/脚本文件名，
逐条请求清单未取得；本轮代码层证据来自公开源码仓/公开介绍/运行态
实测三路对账，不把运行态观察冒充逐行源码深读。只学原理、原创实现，
不复制代码/资产/数值；闭源站的未授权移植镜像明确不用（见 §4）。

## 1. 证据五档，宣称不得越档
档位由低到高：标题空壳 < 二手介绍 < 运行态亲验（进主场景+交互生效）
< 加载代码可读（bundle/字符串/参数表）< 源码仓逐文件深读。
「仔细学过/深挖」只许用在后两档；运行态亲验只能宣称机制存在与
交互生效，不能宣称实现方式。纯核 evidenceTierAudit 机械判越档。

## 2. 加载代码分母先行
挖 bundle 前先报：几个文件、各多大、有无 source map、混淆程度、
能读到哪一层（字符串/参数/逻辑）、哪些只能运行态反推。
分母缺失时结论封顶 PARTIAL。loadedCodeAudit 判分母完整性。

## 3. 运行态反推要留反证口
从画面/面板反推的机制（如 frost 面板参数组、filament 面板分母、
terrarium 125 立方体）标「运行态亲验·实现未读」；与通则臆补分开：
亲验的保留、臆补的删或降级、漏掉的补。runtimeClaimAudit 判标记。

## 4. 未授权镜像不用
闭源站即使有人把页面代码移植到公开仓，未授权即不用其代码作证据
（filament 实测：公开移植仓自述原作闭源未授权，MIT 只覆盖集成层）。
只用原站运行态+公开介绍。mirrorLicenseAudit 判许可链。

## 5. 分母冲突不静默改数
同一分母多源冲突时并列登记来源与日期，不挑一个当定数
（hitotsubu 宝石种数：原站文本曾记 85、公开评测与作者帖记 72，
冲突未决前两数并列）。denominatorConflictAudit 判冲突登记。

## 6. 11 站代码层结论（2026-12-26）
- frost-shatter：源码仓 csdjk/GameDev-AI 公开 MIT（86 commits），
  站点为其 Three.js demo；运行态亲验冰封人像+点击碎冰+参数面板
  （模型/环境/冰壳裂纹碎片水滴）+URL 同步参数。源码逐文件深读
  因执行风险检查阻断未完成，机制仍通则原创、待安全渠道复核。
- filament：闭源（作者 liyue_ai），three.js+程序化腿模+PBR 内联
  单文件约 1.6MB 为二手转述；运行态亲验面板分母（12 色/9 档厚度/
  8 纹理/4 裙摆/5 鞋履）。未授权镜像不用。
- night-pool：页面自述 Three.js+Tone.js、cel-shaded；运行态亲验
  划水/点花/切场景。脚本清单未取得。
- terrarium：WebGPU 原生 WGSL（作者 Luis Bizarro，125 立方体、
  磨砂玻璃+黄铜框）；本浏览器无 WebGPU 未渲染，控件层亲验。
- one-square-metre：Three.js 三个微交互研究（Wash Day/Thaw Line/
  Seed Vault），手势即天气；场景切换亲验、画面未核。
- hitotsubu：72/85 种冲突并列；摩擦抛光、辉度累积、过磨永久云化、
  未发现优先抽选（评测转述 56%）为二手+运行态亲验混合。
- transient：ERC721TL 合约+IPFS 媒体+7 天 reserve auction，
  作品本身是 MP4 非交互程序，无代码机制可挖，平台机制登记。
- bisat/nocturne/fish：未进主体（纯色/白屏/卡加载），只有控件层
  证据，不写机制，BLOCKED 待能渲染环境重试。
- studioziver day-052：冰块苹果+锤子点击裂纹亲验，滑杆参数未读。

验收：纯核单测解析值/不变量/负对照；未实渲，效果 PARTIAL。

## 7. 四站浏览器实测对账（2026-12-26，strata/quartz/lagoon/moss）
浏览器真打开了，但证据要说清：云浏览器无 WebGPU，三件 webgpu.toys
（quartz/lagoon/moss）全部停在壳层，画面与加载代码都没拿到；
strata 被误访成 webgpu.toys/strata-waterfall 得 404，那不是目标站
证据，目标站本轮未实测。四站机制仍 BLOCKED，不臆补。
壳层亲验到的真增量三件，已入纯核：
- 能力门降级（capabilityGateAudit）：API 不可用时明示
  「WebGPU is not available in this browser」、保留标题与变体名、
  给桌面下载版替代路径——降级只降渲染不降信息，与本包
  「降级不降真实性」同构；未渲染不许宣称机制亲验。
- 变体分母具名（variantDenominatorAudit）：lagoon 六园
  Oculus/Strand/Grotto/Arcade/Dune/Rotunda、quartz 八色
  Ice/Amethyst/Cobalt/Ruby/Citrine/Peridot/Emerald/Opal、moss 六花
  Bellflowers/Daisies/Buttercups/Poppies/Lavender/Lilies，壳层列名
  只证分母与命名语义（建筑型园名/宝石色名/花种名），不证
  涟漪耦合/色散实现/开花时序。目录层 visited 4/108 与日期
  （moss 12-26、quartz/lagoon 12-25）同理只证目录账。
- 目标 URL 对账（targetUrlAudit）：访问 URL 与目标 URL 不一致时，
  404/失败结果不得记到目标站头上，先对账再下结论。
下一步仍是能跑 WebGPU 的浏览器抓 bundle+运行态，或桌面版对照；
在此之前四站维持 BLOCKED 登记（台账 §138/§139/§144，本节 §145）。
