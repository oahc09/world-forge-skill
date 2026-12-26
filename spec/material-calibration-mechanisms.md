# 材质标定机制（惊艳计划第 3 步，2026-12-25）

六种招牌材质（雪/车漆/毛发/皮肤/金属/玻璃）的剂量区间、招牌材质
规则与高光预算。纯核 `detail/material-calibration`（@approx
PARTIAL），单测 `tests/material-calibration.test.mjs`。

**证据等级（先说清）**：下表全部区间标 `estimated`——起点取自
`catalog/material-catalog.md` 44 类的既有起始值（雪 rough 0.85、
车漆 clearcoat 1/0.05、毛发 sheen 0.8/aniso 0.7、皮肤 sheen
0.25、金属 metal 1/env 1.25、玻璃 transmission 1/ior 1.5 等）
加物理常识外推，**未对真实照片标定**，未实渲、未独立评审。
区间是「从这里开始调」的起始带，不是「调到这里就对」。真标定
需要同光照同机位的参考照片对照（见 §5），做完之前 PARTIAL
不摘，引用本表必须带 estimated。

## 1. 六材质剂量区间（hero 档）

参数口径：roughness/metalness/clearcoat/clearcoatRoughness/
sheen/anisotropy/transmission/specularIntensity 为 0–1 档；
sss 为 wrap 近似量 0–1（非真 BSSRDF，见 material-extensions
SSS 五预设）；sparkle 为闪点/漆片密度 0–1（estimated，无引擎
直对应参数，落到微法线/glint/漆片掩码）；ior 为折射率；env 为
IBL 强度倍率。`n/a` 表示该参数对此材质不适用（金属用 F0 色不
用 ior），传了判 dose 错误、不静默忽略。

|材质|roughness|metalness|clearcoat|clearcoatRoughness|sheen|anisotropy|transmission|ior|sss|env|sparkle|specularIntensity|
|---|---|---|---|---|---|---|---|---|---|---|---|---|
|雪 snow|0.78–0.94|0–0|0–0.05|0.4–0.8|0.25–0.55|0–0.1|0–0.08|1.29–1.33|0.35–0.65|0.4–0.7|0.45–0.9|0.3–0.6|
|车漆 carPaint|0.18–0.32|0.35–0.65|0.9–1|0.03–0.09|0–0|0–0.2|0–0|1.46–1.52|0–0|1.1–1.6|0.5–0.85|0.9–1|
|毛发 hair|0.32–0.52|0–0|0–0.15|0.3–0.6|0.6–1|0.55–0.9|0–0.05|1.5–1.56|0.1–0.3|0.55–0.9|0.2–0.5|0.5–0.85|
|皮肤 skin|0.42–0.65|0–0|0.05–0.25|0.25–0.5|0.15–0.35|0–0.1|0–0.2|1.38–1.42|0.45–0.8|0.4–0.65|0–0.1|0.45–0.7|
|金属 metal|0.08–0.38|0.95–1|0–0.1|0.1–0.3|0–0|0–0.9|0–0|n/a|0–0|1.1–1.7|0–0.3|0.9–1|
|玻璃 glass|0.02–0.08|0–0|0.8–1|0.02–0.08|0–0|0–0|0.92–1|1.48–1.53|0–0|1.3–1.9|0–0.2|0.9–1|

逐材质注意（剂量对了也会翻车的地方）：

- 雪：闪点靠微法线/glint，不是把 baseColor 拉纯白（纯白爆曝，
  凹部留蓝灰）；sss 给背光透亮，sparkle 只在 hero 档开满。
- 车漆：metalness 0.35–0.65 是金属漆片档；素色漆 metalness→0
  不在本表 hero 带内，属另一配方须声明。clearcoat 极致必须配
  clearcoatRoughness≤0.08，否则是塑料壳。橘皮纹靠 normalScale
  微调，别拉 roughness。
- 毛发：anisotropy 高光须切线沿丝缕，方向错了读作钢丝刷；
  sheen 是掠射兜底，两者不是一回事。
- 皮肤：sss 是 wrap 近似；transmission 开到 0.2 上限须自担
  透光伪影（耳/鼻翼透光靠 thickness 另账）。肤色不在本表，
  按角色改 baseColor。
- 金属：抛光极致=低 roughness+环境反射；没有环境图的金属是
  灰塑料，env 区间前提是场景真有 IBL。拉丝件 anisotropy 拉高
  且方向与拉丝纹对齐，镜面件 normalScale 降。
- 玻璃：真透射靠 transmission+thickness+ior，opacity 冒充无
  折射无厚度衰减；磨砂玻璃 roughness 0.35–0.55 是另一配方，
  不在本表 hero 带（support 档 0.08–0.25 只是降档不是磨砂）。

## 2. 招牌材质规则：每例一个极致，其余降档

一例（一个场景/一帧）只许一种材质当招牌（hero 档且招牌参数
推到极致子区间），其余材质全部降到 support 档。理由：六种全
开满等于没有重点——高光到处都是，眼睛不知道看哪，画面读作
噪声而不是惊艳；降档不是做丑，是把 env/sparkle/clearcoat/
sheen 的天花板压下来让招牌独占高光预算（§3 量测）。

招牌参数与极致子区间（hero 带的子集，`signatureAudit` 机械查，
只贴 hero 标签没推到极致判 `hero-not-extreme`）：

|材质|招牌参数|极致子区间|
|---|---|---|
|雪|sparkle|0.6–0.9|
|车漆|clearcoat|0.95–1|
|毛发|anisotropy|0.7–0.9|
|皮肤|sss|0.6–0.8|
|金属|roughness|0.08–0.2|
|玻璃|transmission|0.97–1|

support 档（只列与 hero 不同的键，其余继承 hero；纯核
`doseRanges(material,'support')` 给合并结果）：

- snow：sheen 0.1–0.3、sss 0.15–0.4、env 0.3–0.5、sparkle 0–0.3
- carPaint：roughness 0.3–0.45、metalness 0.1–0.4、clearcoat
  0.4–0.7、clearcoatRoughness 0.1–0.25、env 0.6–0.95、
  sparkle 0.1–0.35
- hair：roughness 0.45–0.65、sheen 0.25–0.5、anisotropy
  0.2–0.5、env 0.35–0.6、sparkle 0–0.2
- skin：roughness 0.55–0.75、clearcoat 0–0.1、sheen 0.05–0.2、
  transmission 0–0.05、sss 0.2–0.45、env 0.3–0.5
- metal：roughness 0.35–0.6、anisotropy 0–0.4、env 0.6–1、
  sparkle 0–0.1
- glass：roughness 0.08–0.25、clearcoat 0.3–0.6、
  clearcoatRoughness 0.08–0.3、transmission 0.55–0.85、
  env 0.7–1.1

判定（`signatureAudit(entries)`，entries 为
`{id,material,tier,params}`）：hero 恰好一个（0 个判 no-hero、
多个判 multiple-heroes）；每个 entry 的剂量须落在自己档位带
内（support 件带 hero 剂量判 dose-out-of-range）；hero 招牌
参数须进极致子区间。未知材质/未知参数/n/a 参数/NaN 一律抛错
或判 fail，不静默放行。`suggestDose(material,tier)` 给区间
中点作起点，中点不保证好看。

例外要声明：主体本身是双材质组合（如玻璃杯里的金属勺同为
主体）时，规则降为「一个极致+一个次极致且次极致 env 不超
hero」，须在规格里写明并用 §3 高光预算复核，不许默认双开。

## 3. 高光预算：最亮 1% 质心落主体框

招牌规则的画面侧量测（纯核 `highlightBudget`）：取全帧亮度
（Rec.709 luma，`luminanceFromRGBA`）最亮 1% 像素（
topFraction 可调、默认 0.01；并列按像素序号定序，结果确定），
判两条：质心落在主体框（归一化 subjectBox）内，且这批像素
至少一半在框内。第二条防假阳性：高光四角对称散布时质心也
能落框心，但那不是招牌独占高光，判 `highlight-scattered`；
质心在框外判 `highlight-off-subject`。

用法：出图后对 exact 交付帧跑（不是对兄弟版本）；FAIL 先查
是不是 support 材质没降档或环境高光抢戏，再动招牌剂量。
注意：本判据只管「最亮的在哪」，不管主体本身亮不亮、构图
好不好；夜景/逆光等主体本就不该最亮的场景须声明豁免并说明
替代判据，不许调 topFraction 凑 PASS。

## 4. check / bypass

- check：`node --test tests/material-calibration.test.mjs`
  （区间自洽/中点自洽/fail-closed/招牌规则四种失败/高光预算
  在框-离框-散布三态）。标定板图（包外 validation）只验
  「六材质同框时招牌独占高光」的示意，不是实渲证据。
- bypass：同一场景把全部材质开 hero 档 vs 一 hero 其余
  support，跑 highlightBudget 对照——预期前者 scattered/
  off-subject、后者 on-subject；对照不成立说明降档幅度不够
  或主体框划错，先修这两样再谈剂量微调。

## 5. 真标定怎么做（未做，登记）

拿同光照（时段/天气/EV 声明）同机位的真实照片作靶：六材质
各至少一例，渲染帧与照片并排，逐参数单变量扫区间端点与中点，
记录哪段读作照片、哪段读作塑料/噪声，区间按实测收窄并把
estimated 改 measured（带照片来源与光照条件）。在此之前本表
只是起始带；真实 GPU 帧时间、独立评审均 UNVERIFIED。
