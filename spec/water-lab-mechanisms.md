# Water Shader Lab 机制提炼（dxu/water-shader-lab，MIT，只读 README）

来源：https://github.com/dxu/water-shader-lab（MIT）。只读 README
与仓库结构，未运行、未复制代码/资产；111MiB 扫描资产、Poly Haven
素材不入包。网格 481×481、60 tick×2 步等为作者自述，不作定数。
水光学本体已有（spec/water-rendering、water-detail，detail/water-body、
water-heightfield、water-style），本件只补**分层拆解与双求解器账**。
原创实现 detail/water-lab，未实渲，PARTIAL。

## 1. 分层开关 DAG 与记忆
层有父子：藏父层禁用子开关但记住其设置，恢复时原样回来；未知父/
环是声明错误。判定 layerState：effective 与 remembered 分账，
disabledByParent 可列。反模式：藏父层顺手把子设置清零。

## 2. 拆解巡游 = bypass 教学化
平蓝面起步，每步只加一层（tourAudit 机械查 added==1、removed==0）；
暂停巡游不停模拟（球与水继续动）；手动拨开关即退出巡游不假装还在
导览；Show all 恢复完整体；reduced-motion 下无淡入淡出、相机静止
起步。这一条可推广到任何效果栈的教学/评审演示。

## 3. 模拟/视图分离
层开关只管画面：全藏时模拟照常推进、状态哈希不因拨开关改变、
隐藏期间哈希继续变（simViewAudit 三查）。反模式：关泡沫层顺手
清含气状态、关波浪层冻结高度场。

## 4. 双求解器同源与镜像
GPU 算波、CPU 镜像网格供球/喷雾采样高度免 GPU readback；两边
共用单一参数源（waveSpeed 一处改、两边生效），参数分叉即 fail；
采样点高度差有预算（dualSolverAudit）；无 GPU 时 CPU 回退必须
显式声明（?solver=cpu 式），静默回退判 fail。镜像范围（全池/
接触邻域）须声明。

## 5. 溅水体积账
按下中心、抬起八邻域，净体积变化≈0（splashAudit）；每 tap 漏
体积，池面会越点越低。八邻域模板权重和=中心量。

## 6. 折射采样偏移
偏移∝坡度×深度×(1−η)，零坡零偏移、符号随坡向、钳制防掠射
采出水下缓冲（refractionShift）。关折射层时拍水对照是巡游
给的 bypass 观察法。

## 7. 焦散近似声明
扭曲 Voronoi 细胞边亮纹是聚焦光的近似不是逐波光追，必须标
approx，宣称 exact 判 fail（causticApprox）；亮度随离边距离
指数衰减。已有 causticAreaRatio 能量账与本条互补：一个管
守恒、一个管诚实标注。

## 8. 泡沫含气历史
泡沫跟含气水走：注入+半衰期衰减的状态量（foamStep），不是
高度的瞬时函数；藏层不清状态（§3）。

## 9. 喷雾片→滴
上升水片先是相干片，拉伸过破裂阈且速度够才分离成滴走弹道；
未破裂先出滴读作噪声（sprayPhase 三态）。

## 10. 尺度分离
细涟漪波长必须细于波网格格距，否则混叠进网格（scaleSeparation）；
轮廓靠网格顶点、接触水线（球边弯曲水线）靠细尺度法线。

## 11. 导览机位对照
效果宣称要用两个命名机位可查：俯视 vs 岸线掠射的 Fresnel
权重差有下限（viewContrastAudit），不靠「看着更反光」。

登记未做：镜像相机斜切投影细节、浮点 RT 要求、扫描资产管线、
真 GPU 双求解器实测——宿主工程/真机，PARTIAL 不摘。
