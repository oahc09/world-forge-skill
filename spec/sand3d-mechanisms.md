# sand3d 机制提炼（PARTIAL）

源：Sandflow-ai/sand3d（Apache-2.0，v1.8.0，main b9d392f）只读
README/docs/api.md 全文，未运行未复制。名字 sand 是品牌，与沙模拟
无关：它是给 LLM 的 Python 程序化建模库，架在 Blender bpy 上。
沙/水/流体它只有静态材质预设与高度场，worldforge swash/fluid
全面领先，不吸收。token 倍数厂商自测、八规则官方明说未经提示词
实测，均不作定数。bpy 依赖带 GPL 义务且违零依赖，不引入；
Blender adapter 仍待裁决，sand3d 只是该裁决的候选形态。

## 真缺口原创落地（detail/assembly-frames）

1. 命名坐标系代数：Frame 原点+正交右手基、framePoint/frameLocal
   往返、bbox 方向名（+X-Y 棱中点/top 面心，未知名抛错不猜）、
   at 只动给的轴保留其余。LLM 不手算坐标是其效率真源。
2. 可执行关节：joint 声明不移动、pose 越限位报错不钳制、
   continuous 归一、follows/ratio 耦合（丝杠 pitch/2π）、
   扫掠审计报违规清单。机械规格自由度表已有，缺可运行求解。
3. 构造坐标标签 u 存活：copy/merge/变形存活（merge 缺失填 NaN
   不填 0 冒充），布尔/field/blend 丢弃且明说。
4. 静态就座：lay 贴面保留高度、snap 超半径不硬吸、fill 液面下
   体积账+clearance 失败回退，明说无流动不冒充流体。
5. 逐动词分辨率契约 step 三档（null 自动/正数/0 最细）+面数预算；
   介质以可观察量声明（absorb 距离/scatter 平均自由程/厚 2V/A）。

## 登记未做

CSG/特征编辑动词面（实现路径与零依赖冲突）、多格式导出有损矩阵
（待 Blender adapter 裁决，表格写法可先作模板）、数据集语料
（CC BY 须署名，上游许可叠加未查）、pattern 代数、Mitchell
best-of-16 表面采样。未实渲，效果 PARTIAL。
