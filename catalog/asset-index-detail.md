# 资产逐件详情（asset-index 详情）

catalog/asset-index.md 只保留路由行：题材词/症状、精确度标签、PARTIAL 与主推/降格/边界。逐件的机制构成、规格指针、单测指针、实渲与评审状态、来源与已知缺陷按主题拆在下面六个分册里，本文件只留口径与按名查找表。选资产先查 asset-index.md 的路由行，定下候选后再按名字在本文件找到所属分册，只打开那一册。

机制以各行所指 spec/ 为准。改某件的机制或状态时，同步改 asset-index.md 的路由行与所属分册的对应行；新增或改名生成件两处同加，并把新名字补进下面的查找表、更新件数。断言数与单测项数是记录当时的数，引用时运行得数，不当现行定数。

PARTIAL 三格：测:X（=tests/X.test.mjs）、实渲等级（未实渲/子集已实渲带限定/已实渲标定/held-out 实渲·示意·模拟带包外路径，示意与模拟不写成实渲）、评审格；真机/听感/GPU 另标 UNVERIFIED/BLOCKED。升格不等于摘 PARTIAL。子集矩阵见 catalog/test-coverage.md §3。

## 按名查找（271 件）

### 材质、表面与同段 detail 纯核（48 件）

分册 `catalog/asset-detail-materials.md`。

`materials/material-router`、`materials/nature`、`materials/built`、`materials/organic`、`materials/extended`、`detail/filament-brdf`、`detail/openpbr`、`systems/pbr-texture`、`systems/filament-system`、`systems/transparent-system`、`systems/material-identity`、`systems/thickness-volume`、`systems/building-material-system`、`systems/tech-detail-system`、`systems/tissue-system`、`detail/pattern-texture`、`detail/uv-pole`、`detail/material-effects`、`detail/smooth-normals`、`detail/surface-relief`、`detail/detail-audit`、`detail/water-body`、`detail/water-style`、`detail/water-heightfield`、`detail/water-lab`、`detail/cloth-lab`、`detail/silhouette-anchor`、`detail/stunning-pipeline`、`detail/world-director`、`detail/astra-studio`、`detail/skill-eval`、`detail/frost-shatter`、`detail/cozywater`、`detail/matsynth`、`detail/stylized-water`、`detail/browser-code-evidence`、`detail/residen3d`、`detail/vols-gs`、`detail/clearwater-fish`、`detail/night-pool`、`detail/filament-lab`、`detail/material-calibration`、`detail/caustics`、`detail/sat-lum`、`helpers/reflector`、`helpers/envmap-darkband`、`materials/presets/water`、`materials/presets/water-curtain`

### 吸收型 detail 纯核（51 件）

分册 `catalog/asset-detail-absorbed-kernels.md`。

`detail/gem-polish`、`detail/watercraft`、`detail/gaussian-splat`、`detail/era-genre`、`detail/opus56-skill`、`detail/asset-library`、`detail/aquarium-kernels`、`detail/assembly-frames`、`detail/insect-escort`、`detail/mengto-increment`、`detail/fragile-excavation`、`detail/tsubunova-increment`、`detail/nested-transmission`、`detail/kite-rider`、`detail/gem-shaping`、`detail/theme-pack`、`detail/snow-trail`、`detail/fabric-contact`、`detail/motion-factory`、`detail/tactile-patch`、`detail/cel-fx`、`detail/sculpt-forge`、`detail/pixel-phase`、`detail/animating-worlds`、`detail/vrrt`、`detail/any-hair`、`detail/op-nova`、`detail/astra63-atlas`、`detail/opus56-atlas`、`detail/tiny-planet`、`detail/flexora`、`detail/battleworld`、`detail/ca-unity`、`detail/lol-vfx`、`detail/procedural-mesh`、`detail/eteru-vfx`、`detail/foods`、`detail/lakeside-fireworks`、`detail/atlas5-polish`、`detail/nano-code2video`、`detail/nanolize`、`detail/loop30-polish`、`detail/loop10-density`、`detail/prism-forge`、`detail/world-taste`、`detail/neon-river`、`detail/surf-tube`、`detail/gamedev-catalog`、`detail/shot-elements`、`detail/perceptual-kernels`、`detail/pipeline-contracts`

### 光照、水与环境（37 件）

分册 `catalog/asset-detail-lighting-water-environment.md`。

`systems/lighting`、`systems/skybox`、`helpers/gradient-sky`、`helpers/emissive-ladder`、`systems/ambient-system`、`systems/gi-system`、`systems/post-system`、`systems/specular-aa`、`systems/taa-system`、`systems/shadow-system`、`systems/contact-patch`、`systems/csm-system`、`systems/ltc-system`、`systems/gtao-system`、`systems/ssr-system`、`systems/ssgi-system`、`systems/lighting2d`、`systems/weather-system`、`systems/volumetric-cloud`、`systems/water-system`、`systems/ocean-system`、`systems/ocean-gpu`、`systems/swash-system`、`systems/swash-detail`、`systems/swash-foam-sea`、`systems/swash-audio`、`detail/caustic-grid`、`detail/planar-reflection`、`systems/vegetation-system`、`systems/canopy`、`systems/grass-system`、`systems/environment-field`、`systems/ground-contact`、`detail/instance-gradient`、`detail/vegetation-audit`、`detail/section-terrain`、`systems/dune-dust`

### 形体与有机结构（35 件）

分册 `catalog/asset-detail-forms-organic.md`。

`forms/pine`、`forms/palm`、`forms/tree`、`forms/person`、`forms/camel`、`forms/tent`、`forms/boat`、`forms/distant-ridge`、`forms/rock`、`forms/stone-piece`、`forms/grass-clump`、`forms/building`、`forms/factory`、`forms/fish`、`forms/conical-mass`、`forms/sdf-form`、`forms/kit`、`systems/organic-surface`、`systems/branch-curve`、`systems/morphology`、`systems/cloth-system`、`systems/der-rod`、`systems/membrane-topology`、`systems/portal-gates`、`systems/flower-organ`、`detail/jellyfish`、`detail/feather-layer`、`detail/timber-kit`、`detail/proportion`、`detail/scale-audit`、`detail/person-pose`、`detail/animal-gait`、`detail/leg-locomotion`、`detail/thin-sheet`、`systems/mechanical-system`

### 粒子、VFX 与运动（42 件）

分册 `catalog/asset-detail-vfx-motion.md`。

`systems/particle-system`、`systems/particle-fx`、`systems/vfx-recipes`、`systems/impact-kit`、`systems/vfx-gameplay`、`systems/slash-fx`、`systems/aim-casting`、`detail/linear-casting`、`detail/fluid-kernels`、`detail/volume-kernels`、`detail/scar-reveal`、`detail/spectral-air`、`detail/film-timing`、`detail/pixel-world-kernels`、`detail/poolroom-kernels`、`detail/ray-measure`、`detail/particle-fluid`、`detail/stained-glass`、`detail/fire-kernels`、`detail/film-score`、`detail/identity-morph`、`detail/attract-contract`、`detail/gesture-recognize`、`detail/voxel-mesh`、`detail/thread-craft`、`systems/vfx-forms`、`systems/vfx-stage`、`systems/asset-detail`、`systems/locomotion-system`、`systems/nav-system`、`systems/audio-scape`、`systems/quality-governor`、`systems/camera-feel`、`helpers/camera-table`、`systems/motion-system`、`systems/exact-loop`、`systems/lod-system`、`systems/scene-merge`、`systems/stylize-system`、`detail/portal-render`、`detail/flight-dynamics`、`detail/gameplay-kernels`

### 诊断、审计、构图与内核（58 件）

分册 `catalog/asset-detail-diagnostics-kernels.md`。

`systems/diagnostic-views`、`systems/surface-quality`、`detail/density-budget`、`detail/composition-anchor`、`detail/composition-balance`、`detail/color-order`、`detail/oklch`、`detail/value-gradient`、`detail/motion-beat`、`detail/style-unity`、`detail/perf-budget`、`detail/audit-gate`、`detail/routing-precision`、`detail/candidate-screen`、`detail/reference-sampling`、`detail/contact-realism`、`detail/building-parts`、`detail/ui-restraint`、`detail/final-audit`、`detail/delivery-kernels`、`detail/software-raster`、`detail/replay-harness`、`detail/comparison-gate`、`detail/production-governor`、`detail/ray-bvh`、`detail/slope-moments`、`detail/shape-parallel-subject`、`detail/material-parallel-core`、`detail/texture-difference`、`detail/filament-openpbr`、`detail/filament-mastery3`、`detail/pbr-showcase`、`detail/gltf-core`、`detail/gltf-material-extensions`、`detail/gltf-extensions`、`detail/pbr-materials-44`、`detail/pbr-lobes-mapping`、`detail/heuristic-learning`、`detail/cory-pbr`、`detail/plane-to-pbr`、`detail/x-theory-sweep`、`detail/working-history`、`detail/light-parallel-optics`、`detail/cases-parallel-light-dose`、`detail/absorb-parallel-upstream`、`detail/base-parallel-wiring`、`detail/eval-parallel-gates`、`detail/geometry-kernels`、`detail/sparse-solver`、`detail/pipeline-kernels`、`detail/color-kernels`、`detail/render-kernels`、`detail/engine-kernels`、`systems/vfx-contract`、`detail/borrowed-model-intake`、`detail/fantasy-castle-kit`、`detail/photo-material`、`detail/self-form`

## Detail Files

- `catalog/asset-detail-materials.md` — 材质、表面与同段 detail 纯核逐件详情（48 件）：材质系统、表面与水体样式、反射与水预设，及剪影/导演/技能评估/体积/材质标定等纯核。查这些件的机制、规格与单测指针、已知缺陷时，用 `muse.read` 打开。
- `catalog/asset-detail-absorbed-kernels.md` — 吸收型 detail 纯核逐件详情（51 件）：从外部项目、图谱与案例吸收的纯核，含来源与单测、实渲状态。查某个吸收型纯核时，用 `muse.read` 打开。
- `catalog/asset-detail-lighting-water-environment.md` — 光照、水与环境逐件详情（37 件）：光照阴影后期天空、海洋冲流、植被地面。查光照、水、植被或地面件的主推/降格边界与验证状态时，用 `muse.read` 打开。
- `catalog/asset-detail-forms-organic.md` — 形体与有机结构逐件详情（35 件）：forms 形体件与有机、结构、生物系统。查形体件或有机结构件的构造与验证状态时，用 `muse.read` 打开。
- `catalog/asset-detail-vfx-motion.md` — 粒子、VFX 与运动逐件详情（42 件）：粒子与事件特效、玩法向 VFX、流体火焰纯核、运动导航音频相机。查特效、运动或相机件的机制与 PARTIAL 边界时，用 `muse.read` 打开。
- `catalog/asset-detail-diagnostics-kernels.md` — 诊断、审计、构图与内核逐件详情（58 件）：诊断视图、构图色彩与 PBR/glTF 审计、几何渲染内核、2026-12-27 增量件。查审计、构图、内核或 2026-12-27 增量件的判据与验证状态时，用 `muse.read` 打开。
- `catalog/asset-index.md` — 路由行：题材词/症状、精确度标签、PARTIAL、主推/降格/边界。选资产时先用 `muse.read` 打开。
- `catalog/asset-evidence.md` — 逐件来源/实测数值/盲评分数/validation 路径/历史判定（截至 2026-12-20）。追溯证据强度时用 `muse.read` 打开。
- `catalog/test-coverage.md` — 无直引登记、覆盖重导、PARTIAL 子集矩阵。增删生成件或单测、核覆盖时用 `muse.read` 打开。
- `archive/README.md` — 降格/退役登记、替代件、回滚。用降格件或恢复退役件时用 `muse.read` 打开。
