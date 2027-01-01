# 单测覆盖与 PARTIAL 标注清单（缺口C 清单，2026-12-29 重导）

本文件是 catalog/asset-index.md 的标注清单：无直引单测的生成件逐件登记在此，
asset-index 头部指针指到本文件；drift-check check 5/10 机械保证每个 adapters
.js 都在 asset-index 清单内（本文件不另设清单条目，避免重复计数），覆盖数如下。
- 2026-12-29 沿用 eval-runner、four-arm-eval、visual-repair-loop、diagnosis-executor 和 scene-gpu-account 测试，增加产物失配、非盲评、穿入与回退、长时资源计数负对照。硬件复验见 spec/evidence-ledger.md「示例回归」。
- 2026-12-28 联动回归沿用 assembly-frames、morphology、ground-contact、material-router、motion-system 等测试。风场示例经 model.js 传递调用，未新增生成件。纯核验证和浏览器实渲分开报告。
- 2026-12-29 机械重导（PR #2 第三轮针对性修复批）：分母 281 件、直引覆盖 281 件、无直引 0 件（281/281；本轮无新增生成件，新增 tests/example-runtime-integration 与 tests/visual-repair-loop 两份测试，测试文件 220→222、工具 11→12）。
- 2026-12-29 机械重导（PR #2 第二轮运行时接入批）：分母 281 件、直引覆盖 281 件、无直引 0 件（281/281；新增 structure-runtime/material-light-runtime/distribution-runtime/diagnosis-executor/eval-runner 五运行时均带直引单测，scene-gpu-account 负对照扩至 20 例）。
- 2026-12-28 机械重导（01–14+20/25/26 深化批）：分母 276 件、直引覆盖 276 件、无直引 0 件（276/276；新增 generation-quality/visual-diagnosis-loop/eval-freeze/four-arm-eval/scene-gpu-account 五纯核均带直引单测）。
- 2026-12-28 机械重导（单端弯曲跨题回归）：分母 271 件、直引覆盖 271 件、无直引 0 件（271/271；沿用 motion-system 与 organic-generators 单测）。
- 2026-12-27 机械重导（self-form 纯核后）：分母 271 件、直引覆盖 271 件、无直引 0 件（271/271；新增 self-form 带直引单测）。
- 2026-12-27 机械重导（borrowed-model-intake 纯核后）：分母 270 件、直引覆盖 270 件、无直引 0 件（270/270；新增 borrowed-model-intake 带直引单测）。
- 2026-12-27 机械重导（photo-material 纯核后）：分母 269 件、直引覆盖 269 件、无直引 0 件（269/269；新增 photo-material 带直引单测）。
- 2026-12-27 机械重导（vfx-contract 纯核后）：分母 268 件、直引覆盖 268 件、无直引 0 件（268/268；新增 vfx-contract 带直引单测）。
- 2026-12-27 机械重导（fantasy-castle-kit 纯核后）：分母 267 件、直引覆盖 267 件、无直引 0 件（267/267；新增 fantasy-castle-kit 带直引单测）。
- 2026-12-27 机械重导（x-theory-sweep 纯核后）：分母 266 件、直引覆盖 266 件、无直引 0 件（266/266；新增 x-theory-sweep 带直引单测）。
- 2026-12-27 机械重导（plane-to-pbr 纯核后）：分母 265 件、直引覆盖 265 件、无直引 0 件（265/265；新增 plane-to-pbr 带直引单测）。
- 2026-12-27 机械重导（cory-pbr 纯核后）：分母 264 件、直引覆盖 264 件、无直引 0 件（264/264；新增 cory-pbr 带直引单测）。
- 2026-12-27 机械重导（working-history 纯核后）：分母 263 件、直引覆盖 263 件、无直引 0 件（263/263；新增 working-history 带直引单测）。
- 2026-12-27 机械重导（heuristic-learning 纯核后）：分母 262 件、直引覆盖 262 件、无直引 0 件（262/262；新增 heuristic-learning 带直引单测）。
- 2026-12-26 机械重导（PBR/glTF 五纯核后）：分母 261 件、直引覆盖 261 件、无直引 0 件（261/261；新增 gltf-core/gltf-material-extensions/gltf-extensions/pbr-materials-44/pbr-lobes-mapping 带直引单测）。
按下方口径机械重导，不靠手数。快照会过期：增删生成件或单测后必须重导并
更新本文件日期与计数，旧计数不得继续引用。

## 1. 覆盖口径（机械重导）

- 分母：adapters/threejs/ 下全部 .js 生成件（systems/detail/forms/helpers/
  materials 含 presets），不含 archive/ 退役件、不含 tools/ 与 tests/ 本身。
- 已覆盖：至少一份 tests/*.mjs 以相对路径 import（静态 `from` 或动态
  `import()`）直引该 .js。只被其他生成件 import（传递导入）、只在测试文本里
  出现名字、或有同名测试文件，均**不算**直引覆盖。
- 同名≠同实现（两层意思，都已实证）：
  1. 名字相同/相近不等于测了该件。例：tests/camellia-kernels.test.mjs 含
     子串 "camel" 但不测 forms/camel；tests/water-lighting、water-optics
     测 systems/water-system，不测 materials/presets/water；
     tests/shadow.test.mjs 直引 systems/shadow-system，systems/contact-patch
     在该文件里只经转发被传递导入（2026-12-20 第二批已另补直引单测，
     见 §2；此例只说明口径，不再表示 contact-patch 无直引）；tests/material-router.test.mjs 不直引
     materials/nature、built、organic（三者经 material-router 传递导入）；
     tests/quality-governor.test.mjs 不直引 detail/perf-budget（经
     quality-governor 传递导入）。
  2. 同名量跨件不同义：yaw 两族、深度三域、墨线双口径见
     spec/astra-gallery-mechanisms.md §15 第 6 项；未覆盖件的同名量仍须
     逐件核代码，不得由该条外推。
- 直引覆盖只证明「有单测入口」，不证明断言强度、实渲或独立评审；后三者
  按 §3 的 PARTIAL 三格口径另行标注。

重导命令（包根目录执行，输出分母/已覆盖/无直引数与无直引清单）：

```sh
node -e "
const fs=require('fs'),path=require('path');
const walk=d=>fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(d,e.name)):[path.join(d,e.name)]);
const ad=walk('adapters').filter(f=>f.endsWith('.js'));
const cov=new Set();
for(const t of walk('tests').filter(f=>f.endsWith('.mjs')))
  for(const m of fs.readFileSync(t,'utf8').matchAll(/(?:from\s*|import\s*\(?\s*)['\"](\.[^'\"]+)['\"]/g))
    cov.add(path.normalize(path.join(path.dirname(t),m[1])));
const unc=ad.filter(a=>!cov.has(a));
console.log('adapters='+ad.length,'direct-covered='+(ad.length-unc.length),'uncovered='+unc.length);
unc.forEach(a=>console.log(a));
"
```

## 2. 计数与补测（2026-12-20 起，2026-12-28 最新重导）

- 2026-12-26 机械重导（filament-openpbr 纯核后）：分母 254 件、直引覆盖 254 件、无直引 0 件（254/254；新增 filament-openpbr 带直引单测）。
- 2026-12-26 机械重导（七路并行合并后）：分母 253 件、直引覆盖 253 件、无直引 0 件（253/253；texture-difference 带直引单测；新增 shape/material/light/cases/absorb/base/eval 七件 parallel 纯核均带直引单测）。
- 2026-12-26 机械重导（matsynth 纯核后）：分母 245 件、直引覆盖 245 件、无直引 0 件（245/245；新增 matsynth 带直引单测）。
- 2026-12-26 机械重导（cozywater 纯核后）：分母 244 件、直引覆盖 244 件、无直引 0 件（244/244；新增 cozywater 带直引单测）。
- 2026-12-26 机械重导（browser-code-evidence 纯核后）：分母 243 件、直引覆盖 243 件、无直引 0 件（243/243；新增 stylized-water 带直引单测）。
- 2026-12-26 机械重导（vols-gs 纯核后）：分母 241 件、直引覆盖 241 件、无直引 0 件（241/241；新增 vols-gs 带直引单测）。
- 2026-12-25 机械重导（一周复查整合后）：分母 240 件、直引覆盖 240 件、无直引 0 件（240/240；新增 skill-eval 带直引单测，pattern-texture 补专用直引单测锁定已知缺陷现状）。
- 2026-12-25 机械重导（residen3d 纯核后）：
  分母 239 件、直引覆盖 239 件、无直引 0 件（239/239；新增
  residen3d 带直引单测）。
- 2026-12-25 机械重导（三站纯核后）：
  分母 238 件、直引覆盖 238 件、无直引 0 件（238/238；新增
  clearwater-fish/night-pool/filament-lab 带直引单测）。
- 2026-12-25 机械重导（frost-shatter 纯核后）：
  分母 235 件、直引覆盖 235 件、无直引 0 件（235/235；新增
  frost-shatter 带直引单测）。
- 2026-12-25 机械重导（astra-studio 纯核后）：
  分母 234 件、直引覆盖 234 件、无直引 0 件（234/234；新增
  astra-studio 带直引单测）。
- 2026-12-25 机械重导（world-director 纯核后）：
  分母 233 件、直引覆盖 233 件、无直引 0 件（233/233；新增
  world-director 带直引单测）。
- 2026-12-25 机械重导（silhouette-anchor 纯核后，含并行 material-calibration）：
  分母 230 件、直引覆盖 230 件、无直引 0 件（230/230；新增
  silhouette-anchor 带直引单测）。
- 2026-12-24 机械重导（review 补测四批 coverage-batch-a/b/c/d 后）：
  分母 220 件、直引覆盖 220 件、无直引 0 件（220/220；原无直引
  40 件全部补直引单测，下表为补测前历史清单，已全部清零）。
  探针发现 pattern-texture fbm 归一标定 bug（koi 黑占 71% 与设计
  相反）已登记未改实现，待视觉标定拍板。

- 2026-12-24 机械重导（foods 纯核后）：
  分母 218 件、直引覆盖 178 件、无直引 40 件（178/218；新增
  foods 带直引单测，无直引清单不变）。
- 2026-12-24 机械重导（flexora/battleworld/lakeside-fireworks 纯核后）：
  分母 217 件、直引覆盖 177 件、无直引 40 件（177/217；新增
  三件带直引单测，无直引清单不变）。
- 2026-12-24 机械重导（tiny-planet 纯核后）：
  分母 214 件、直引覆盖 174 件、无直引 40 件（174/214；新增
  tiny-planet 带直引单测，无直引清单不变）。
- 2026-12-24 机械重导（atlas5-polish 纯核后）：
  分母 213 件、直引覆盖 173 件、无直引 40 件（173/213；新增
  atlas5-polish 带直引单测，无直引清单不变）。
- 2026-12-24 机械重导（opus56-atlas 纯核后）：
  分母 212 件、直引覆盖 172 件、无直引 40 件（172/212；新增
  opus56-atlas 带直引单测，无直引清单不变）。
- 2026-12-24 机械重导（astra63-atlas 纯核后）：
  分母 211 件、直引覆盖 171 件、无直引 40 件（171/211；新增
  astra63-atlas 带直引单测，无直引清单不变）。
- 2026-12-24 机械重导（op-nova 纯核后）：
  分母 210 件、直引覆盖 170 件、无直引 40 件（170/210；新增
  op-nova 带直引单测，无直引清单不变）。
- 2026-12-24 机械重导（any-hair 纯核后）：
  分母 209 件、直引覆盖 169 件、无直引 40 件（169/209；新增
  any-hair 带直引单测，无直引清单不变）。
- 2026-12-24 机械重导（prism-forge 纯核后）：
  分母 208 件、直引覆盖 168 件、无直引 40 件（168/208；新增
  prism-forge 带直引单测，无直引清单不变）。
- 2026-12-24 机械重导（vrrt 纯核后）：
  分母 207 件、直引覆盖 167 件、无直引 40 件（167/207；新增
  vrrt 带直引单测，无直引清单不变）。
- 2026-12-24 机械重导（animating-worlds 纯核后）：
  分母 206 件、直引覆盖 166 件、无直引 40 件（166/206；新增
  animating-worlds 带直引单测，无直引清单不变）。
- 2026-12-24 机械重导（pixel-phase 纯核后）：
  分母 205 件、直引覆盖 165 件、无直引 40 件（165/205；新增
  pixel-phase 带直引单测，无直引清单不变）。
- 2026-12-24 机械重导（sculpt-forge 纯核后）：
  分母 204 件、直引覆盖 164 件、无直引 40 件（164/204；新增
  sculpt-forge 带直引单测，无直引清单不变）。
- 2026-12-24 机械重导（world-taste+neon-river 两纯核后）：
  分母 203 件、直引覆盖 163 件、无直引 40 件（163/203；新增
  world-taste/neon-river 带直引单测，无直引清单不变）。
- 2026-12-24 机械重导（cel-fx 纯核后）：
  分母 201 件、直引覆盖 161 件、无直引 40 件（161/201；新增
  cel-fx 带直引单测，无直引清单不变）。
- 2026-12-23 机械重导（tactile-patch 纯核后）：
  分母 200 件、直引覆盖 160 件、无直引 40 件（160/200；新增
  tactile-patch 带直引单测，无直引清单不变）。
- 2026-12-23 机械重导（丝与影+Motion Factory 两纯核后）：
  分母 199 件、直引覆盖 159 件、无直引 40 件（159/199；新增
  fabric-contact/motion-factory 带直引单测，无直引清单不变）。
- 2026-12-23 机械重导（六链接五纯核后）：
  分母 197 件、直引覆盖 157 件、无直引 40 件（157/197；新增
  nested-transmission/kite-rider/gem-shaping/theme-pack/snow-trail
  带直引单测，无直引清单不变）。
- 2026-12-23 机械重导（五链接四纯核后）：
  分母 192 件、直引覆盖 152 件、无直引 40 件（152/192；新增
  insect-escort/mengto-increment/fragile-excavation/tsubunova-increment
  带直引单测，无直引清单不变）。
- 2026-12-23 机械重导（detail/asset-library 后）：
  分母 187 件、直引覆盖 147 件、无直引 40 件（147/187；新增纯核带
  直引单测，无直引清单不变）。
- 2026-12-23 机械重导（detail/assembly-frames 后）：
  分母 187 件、直引覆盖 147 件、无直引 40 件（147/187；新增 aquarium-kernels 带直引单测）。
  分母 186 件、直引覆盖 146 件、无直引 40 件（146/186；新增纯核带
  直引单测，无直引清单不变）。
- 2026-12-23 机械重导（detail/opus56-skill 后，含 era-genre 补记）：
  分母 185 件、直引覆盖 145 件、无直引 40 件（145/185；新增纯核带
  直引单测，无直引清单不变）。
- 2026-12-23 机械重导（detail/surf-tube 后）：
  分母 183 件、直引覆盖 143 件、无直引 40 件（143/183；新增纯核带
  直引单测，无直引清单不变）。
- 2026-12-23 机械重导（detail/gaussian-splat 后）：
  分母 182 件、直引覆盖 142 件、无直引 40 件（142/182；新增纯核带
  直引单测，无直引清单不变）。
- 2026-12-23 机械重导（detail/watercraft 后）：
  分母 181 件、直引覆盖 141 件、无直引 40 件（141/181；新增纯核带
  直引单测，无直引清单不变）。
- 2026-12-23 机械重导（detail/gem-polish 后）：
  分母 180 件、直引覆盖 140 件、无直引 40 件（140/180；新增纯核带
  直引单测，无直引清单不变）。
- 2026-12-23 机械重导（detail/gamedev-catalog 后）：
  分母 179 件、直引覆盖 139 件、无直引 40 件（139/179；新增纯核带
  直引单测，无直引清单不变）。
- 2026-12-23 机械重导（detail/ray-measure+particle-fluid+stained-glass 后）：
  分母 178 件、直引覆盖 138 件、无直引 40 件（138/178；新增纯核均带
  直引单测，无直引清单不变）。
- 2026-12-22 机械重导（三链接 detail/pixel-world-kernels+poolroom-kernels
  +fire-kernels 后，含此前 vfx-forge 四核与 film-timing 未登账增量）：
  分母 175 件、直引覆盖 135 件、无直引 40 件（135/175；新增纯核均带
  直引单测，无直引清单不变）。
- 2026-12-22 机械重导（Opus5.6 六仓 detail/attract-contract+gesture-recognize
  +voxel-mesh+thread-craft 后）：分母 167 件、直引覆盖 127 件、无直引 40 件
  （127/167；本轮新增四纯核均带直引单测，无直引清单不变）。
- 2026-12-22 机械重导（awesome-opus-5.6 detail/film-score+identity-morph 后）：
  分母 163 件、直引覆盖 123 件、无直引 40 件（123/163；本轮新增两纯核均带直引
  单测，无直引较 OpenPBR 时 +1 为同日 linear-casting 的 systems/aim-casting
  绘制件无直引）。
- 2026-12-22 机械重导（OpenPBR detail/openpbr 后）：分母 159 件、直引覆盖 120 件、
  无直引 39 件（120/159；新增 detail/openpbr 带直引单测，无直引清单不变）。
  此前同日扣细节后 119/158 已过期。
  此前同日 PBR 全覆盖后 117/156 已过期。
- 2026-12-21 机械重导：分母 151 件、直引覆盖 112 件、无直引 39 件
  （112/151；新增 scale-audit/water-style/oklch/material-effects/perceptual-kernels/shot-elements 等
  均带直引单测，无直引清单与下表一致）。

- 重导结果（补测前）：分母 142 件、直引覆盖 95 件、无直引 47 件。
  此前「47/141」的分母已过期（其后新增 detail/production-governor 一件且
  带单测），无直引数仍为 47，分母应为 142。
- 本轮补测 5 件纯核（上限内）：detail/audit-gate、detail/candidate-screen、
  detail/color-order、detail/value-gradient、systems/filament-system
  （纯公式段），单测 tests/pure-kernels-coverage.test.mjs，判据为解析
  真值/恒等式/负对照。补测后：直引覆盖 100 件、无直引 42 件。
- 第二批补测 3 件下一批优先件（2026-12-20 同日）：detail/final-audit、
  detail/motion-beat、systems/contact-patch，单测
  tests/final-audit-motion-contact.test.mjs，判据同上（解析真值/
  恒等式/负对照，探针先验边界）。补测后机械重导：直引覆盖 103 件、
  无直引 39 件（103/142）。探针发现 final-audit 两处与自述病灶冲突的
  静默吞没并已修生成件：shipVerdict 未知状态曾判 SHIP（现列 unknown
  判 PARTIAL，零门无证据同判 PARTIAL）、regression 新增维 NaN 曾判
  OK（现 delta 记 null、added/removed 列名判 PARTIAL，REGRESSED
  优先）；契约内行为不变，单测已锁定。残项未改：motion-beat
  contactAudit 空 planned 真空 SYNCED、loopSeam 空状态真空 SEAMLESS
  （调用方契约，待主线裁决是否加空输入判定），不因已有直引宣称无残项。
- 无直引 39 件中 4 件为传递导入（被已覆盖件 import，但无直测断言）：
  detail/perf-budget、materials/nature、materials/built、materials/organic。
  其余 35 件无任何 import 路径触及。
- 下表分类：纯核=零/少宿主依赖、可低成本补直测（下一批优先）；
  传递=传递导入无直测；宿主=需 THREE/场景/mock 或实渲才测得动；
  数据=参数表为主、宜做表完整性断言。分类不改变标注：39 件一律
  「无直引单测」如实标注，不因传递导入或历史未随包计数升格。

补测前历史清单（2026-12-24 已全部补直引，下表保留作追溯）：

| 件 | 分类 | 备注/下一步 |
|---|---|---|
| detail/building-parts | 纯核 | 构件完整性/窗墙比可解析断言 |
| detail/caustics | 纯核 | causticValue 纯函数段可测；GLSL 注入段需宿主 |
| detail/composition-anchor | 纯核 | 锚点误差/边距判读可测 |
| detail/contact-realism | 纯核 | 间隙/支撑判读可测 |
| detail/density-budget | 纯核 | 分档/分配恒等式可测（density-gate 工具另有单测，不等于本件） |
| detail/feather-layer | 宿主 | 依赖 forms/kit 几何，布局函数段可拆测 |
| detail/instance-gradient | 纯核 | 散布梯度函数段可测，fillInstances 需宿主 |
| detail/jellyfish | 宿主 | 组合范例保留件，不强化；通用机制已提炼三件且有单测 |
| detail/pattern-texture | 宿主 | 依赖 systems/pbr-texture，花纹场函数段可拆测 |
| detail/perf-budget | 传递+纯核 | 经 quality-governor 传递导入；预算表/降级阶梯宜直测 |
| detail/person-pose | 纯核 | 关节限位/重心判读可测 |
| detail/proportion | 纯核 | 头身比/轮廓收分可测 |
| detail/reference-sampling | 纯核 | 依赖 color-order/value-gradient（本轮已补测），采样函数可测 |
| detail/routing-precision | 纯核 | 路由打分/闭包可测 |
| detail/section-terrain | 宿主 | 依赖 systems/pbr-texture，地层色函数段可拆测 |
| detail/smooth-normals | 纯核 | 数组几何输入可测（法线单位长/折痕角） |
| detail/style-unity | 纯核 | 风格距离/混搭判读可测 |
| detail/surface-relief | 纯核 | 分档/频率带可测 |
| detail/timber-kit | 宿主 | 依赖 forms/kit 几何 |
| detail/ui-restraint | 纯核 | 面积/对比度（WCAG 公式）可测 |
| detail/uv-pole | 纯核 | 三平面权重和=1 等恒等式可测 |
| detail/vegetation-audit | 纯核 | 簇密度/色差判读可测 |
| detail/water-body | 纯核 | fresnel/depthColor 解析锚可测（与 water-system 光学核分工，勿混同） |
| forms/camel | 宿主 | 形体件，需几何断言或实渲；与 camellia 无关（同名陷阱） |
| forms/palm | 宿主 | 同上 |
| forms/person | 宿主 | 同上 |
| forms/pine | 宿主 | 同上；测试文本多处出现 pine 子串均非直引 |
| helpers/camera-table | 宿主 | pose 插值可用假 cam 对象低成本测，下一批候选 |
| helpers/emissive-ladder | 宿主 | breathe 纯算术段可测，材质构造需 THREE |
| helpers/envmap-darkband | 宿主 | 降格专用档，优先级低 |
| helpers/gradient-sky | 宿主 | 降格极简档，优先级低 |
| helpers/reflector | 宿主 | 真平面倒影原语，需宿主场景 |
| materials/built | 传递+数据 | 经 material-router 传递导入；宜补表键完整性直测 |
| materials/nature | 传递+数据 | 同上 |
| materials/organic | 传递+数据 | 同上 |
| materials/presets/water | 宿主 | 降格开箱近似；water-* 单测测的是 water-system 不是本件 |
| materials/presets/water-curtain | 宿主 | 材质预设，需宿主 |
| systems/skybox | 宿主 | skyPreset/sunDirection 纯函数段可拆测 |
| systems/vegetation-system | 宿主 | 历史计数未随包（见 asset-index），不算覆盖；散布函数段可拆测 |

## 3. PARTIAL 升格措辞统一口径

PARTIAL 后必须带齐三格，缺格视为标注不完整：

1. 单测格：单测指针（tests/…）或「无直引单测」；
2. 实渲格：未实渲 / 子集已实渲（必须带子集限定，裸写「已实渲标定」
   视为过度宣称）/ 已实渲标定 / held-out 实渲 / held-out 示意 /
   held-out 模拟——后三者须注明包外 validation 路径，示意与模拟
   不得写成实渲；
3. 评审格：未独立评审 / 已盲评（注明轮次与残项）。

真机/听感/GPU 等残项另以 UNVERIFIED/BLOCKED 标注，不并入实渲格。
措辞升格（如「未实渲」→「子集已实渲」）不等于摘 PARTIAL；摘帽须
真独立评审 + 逐件残项至少一项落地（画廊十件口径，见
spec/astra-gallery-mechanisms.md §15 第 5 项证据矩阵）。

### 3.1 子集矩阵（2026-12-20 核对，asset-index 已按此修正）

| 子集 | 件 | 统一措辞 |
|---|---|---|
| 画廊十件 | systems/locomotion-system、systems/nav-system、detail/gameplay-kernels、detail/delivery-kernels | PARTIAL 单测/未实渲/未独立评审（回放证确定性，不证手感/场景行为/可玩平衡/真壳 IO） |
| 画廊十件 | systems/audio-scape | PARTIAL 单测/未实渲（仅信号统计）/未独立评审，听感 UNVERIFIED |
| 画廊十件 | systems/quality-governor | PARTIAL 单测/未实渲/未独立评审，无真机数据（阈值起始带） |
| 画廊十件 | systems/camera-feel | PARTIAL 单测/取景子集（chaseStep+aspectFov）已实渲、运动手感未验/未独立评审 |
| 画廊十件 | detail/leg-locomotion | PARTIAL 单测/步态姿态子集已实渲一题、行走时序未验/未独立评审 |
| 画廊十件 | systems/stylize-system、detail/software-raster | PARTIAL 单测/已实渲标定（软件渲染 held-out，非真 GPU）/未独立评审；software-raster 另注未与 GPU 交叉验证 |
| 回放核 | detail/replay-harness | PARTIAL 单测/只补验证手段（不摘十件 PARTIAL）/未独立评审，真机/听感/GPU UNVERIFIED |
| camellia 四件 | systems/flower-organ、detail/ray-bvh、detail/caustic-grid、detail/thin-sheet | PARTIAL 单测 tests/camellia-kernels.test.mjs/held-out 实渲（包外 validation/camellia-20261219）/未独立评审，真 GPU UNVERIFIED |
| vitrine 五件 | detail/portal-render、detail/planar-reflection、detail/slope-moments、detail/comparison-gate、detail/flight-dynamics | PARTIAL 单测 tests/vitrine-kernels.test.mjs/held-out 示意（包外 validation/vitrine-20261219，CPU 实渲三列为单人自评）/未独立评审，真 GPU UNVERIFIED |
| 主体分离门 | tools/subject-separation-gate.mjs（工具层，非生成件，不进 §2 分母） | 单测 tests/subject-separation-gate.test.mjs/held-out 校准（包外，见 spec/evidence-ledger.md 主体分离门条目）/未独立评审；已接入 tools/verify.mjs L1 聚合（declared 框 --subject > declare subjectBox > registry subjectBox 真判；无框记 UNVERIFIED/PARTIAL 不假 PASS，显式豁免记 WARN） |
| lighting2d | systems/lighting2d | 单测 tests/lighting2d.test.mjs/CPU oracle+held-out 五材质移动光三帧（包外）/未独立盲评；GPU 传输与真机 PARTIAL/BLOCKED，MAGE 审计 BLOCKED |
| production-governor | detail/production-governor | PARTIAL 单测 tests/production-governor.test.mjs/held-out 模拟（包外 validation/khazix-20261220，非实渲非真机生产）/未独立评审，真机生产 UNVERIFIED |

本轮在 asset-index 内修正的过期措辞：camera-feel 路由行「未实渲验证」
→取景子集已实渲；stylize-system 路由行「未实渲验证」→已实渲标定；
nav/quality/audio/delivery/gameplay 路由行补「未独立评审」格；
software-raster 路由行补实渲/评审格；camellia/vitrine「同上单测」
→显式单测指针并补实渲格；lighting2d 路由行补单测/评审格。

### 3.2 原待主线项状态（2026-12-20 第二批补测时逐项核实）

- README.md 单测份数：已落地。第一批后已改 78 份；第二批新增
  tests/final-audit-motion-contact.test.mjs 一份，本批同步改 79 份
  并登记补测三件（drift-check check 10 计数对账）。
- SKILL.md §8 路由表：delivery/software-raster 已拆件落地
  （delivery-kernels PARTIAL 单测/未实渲/未独立评审；software-raster
  单列已实渲标定）；subject-separation-gate 已接入 verify L1 且参考
  文件表行带单测指针，工具层段仍无单测指针/PARTIAL 三格，残项保留；
  gameplay-kernels 行（游戏系统）仍只标 PARTIAL、无证据三格，残项保留。
  SKILL 其余画廊/camellia/vitrine/production/lighting2d 行与 §3.1
  矩阵一致，无需改。
- spec/astra-gallery-mechanisms.md §15 第 5 项首句「十件生成件只有
  单测证据」仍为升格前旧述，与同节后文证据矩阵矛盾，残项保留
  （建议主线修正或加历史标注）；§7 链序「未实渲验证」已核实指
  tonemap 前后 A/B 等残项且原文已写明残项范围，与 stylize 已实渲
  标定不矛盾，保留。
- tools/verify.mjs 接入 subject-separation-gate：已落地（L1 聚合，
  declared 框真判、无框 UNVERIFIED/PARTIAL、坏框 FAIL 不降级绕过、
  显式豁免 WARN 不计 PASS；见 §3.1 主体分离门行）。
