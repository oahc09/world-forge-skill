# 模板

## WorldSpec（YAML 骨架）
```yaml
intent: <一句话结果>
archetype: <原型>            # 决定六段启用
entities: [{id, kind, count, scale_m}]
space: {unit: metre, axes: "x右 y上 z出", bounds: []}
time: {mode: renderAt|fixed-step|audio-master|none, duration_s: , fps: }
rules: [<可测规则>]
style_recipe: {material:, light:, movement:, camera:, mood:, scale:, colour:}
invariant: {name:, target:, measure: <怎么量>}
generation_mix: {procedural: [], generated_assets: [], external: [], real_data: []}
# representation 六字段（2026-12-18 整合，定义与落点
# spec/object-analysis.md §6；主体细节在 subjectSpec 对象规格，
# WorldSpec 只登记场景级摘要与指认，不双账维护）
subjectSpec: <对象规格位置，declare 指认>
representation:
  formation: {process: <形成过程>, drivers: [], constraints: []}
  scales: {large: , medium: , small: }   # 逐级表示粒度，步 4
  relationships: [{between: , kind: , observable: <画面证据>}]
  visual_identity: [{id: , desc: , holdsUnder: [eye|low|backlit|close|lateral]}]
  assets: [{part: , source: procedural|external|hybrid,
    license: , mask: , speciesFix: , valueAlign: }]  # 外部资产三账
  verification:
    gates: [silhouette, structure, material, retention]  # 四关 §4
    multicam: [eye, low, backlit, close, lateral]        # 五视图 §6.1
    perf: {tier: , drawMain: , drawShadowUpper: , tri: ,
      cardQuadLayers: , blendLayers: , lodObjects: ,
      frameMs: <方法+真GPU UNVERIFIED 声明>}             # §6.2/perf-tiers
acceptance: [<check 列表>]
budget: {time:, cost:, rounds:}
stop: <达标/无提升/预算>
```

## 溪谷示例（沿用上方六字段）

`formation` 先定河床与水位再布岸石、树根和覆盖物。大、中、小尺度分别关注林窗与河谷走向、岸石与浅滩、湿泥与落叶。下列关系放入 representation.relationships，场景采样映射见 spec/scene-representation.md §3。

```yaml
relationships:
  - {between: [bed, roots, rocks], kind: support, observable: 侧视根石落地}
  - {between: [creek, bankWetness, groundCover], kind: shoreDistance, observable: 关闭湿润层时几何与水位不动}
  - {between: [crowns, groundLight, shafts], kind: sunTransmittance, observable: 林窗和光束方向一致}
```

## StyleRecipe 槽位
身份 id/title/mechanism；检索分面 material/light/movement/camera/mood/scale/colour；构造 form/surface/optics/timing；keep/change/shared；diagnosticFrame；check（机制成立的样子）；bypass（只关该机制的对照）。

## IR 契约
register(id,{height,color,build,views,keys,interact}) 式注册表，或事件表 [{t, actor, action, params}]；语义 key 前缀注册表；schema_version 必填。

## 画面 declare 的 lighting4 示例

将下列字段并入 `declare.json` 顶层。按画面填写实际区域，省略不适用的检查。这个片段只列出 [验证通路](verification-pipeline.md) 可实测的输入，四维记录还应按 [渲染质量 §5.2](render-quality.md) 补全光源、材质、阴影预算和主体细节依据。

```json
{
  "lighting4": {
    "sceneClass": "night",
    "groundRoi": [0.1, 0.68, 0.9, 0.95],
    "expectReflection": true,
    "contacts": [
      { "box": [0.35, 0.28, 0.62, 0.79], "groundY": 0.8, "shadow": true }
    ]
  }
}
```

## 审计清单
- [ ] 诊断帧与 bypass 对照已渲染并亲眼看过
- [ ] 不变量实测值 vs 目标
- [ ] 同种子两次运行哈希一致（同机边界声明）
- [ ] 音画同步误差、循环接缝
- [ ] 多机位五视图（平视/仰视/逆光/近景/横移帧差）已验，单机位不算完成
- [ ] 性能账分主帧/影图/透明三账，帧时方法与真 GPU UNVERIFIED 已声明
- [ ] 未验证项逐条 BLOCKED/UNVERIFIED

## 修正日志
| 轮 | 假设 | 改动（单变量） | 验证 | 结果 | 去留 | 成本 |
