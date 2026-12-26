# ClothLab 3D 机制提炼（aronhy/clothlab-3d，专有，只读 README）

来源：https://github.com/aronhy/clothlab-3d 。LICENSE 为 All Rights
Reserved 专有软件，只读 README，未运行、未复制代码/资产/数值，只学
思想原创实现。9 服装/10 面料/6 姿态/20 骨等为作者自述，不作定数。
布料本体已有（systems/cloth-system、spec/silk-shade、flexora），本件
只补**垂坠参考工作室账**。原创 detail/cloth-lab，未实渲 PARTIAL。

## 1. XPBD 子步与顺应性分账
距离/弯曲约束用 compliance（柔度）而非迭代次数调软硬：子步数翻倍
不应让布变硬（xpbdAudit 查子步不变性）；自碰撞厚度、风涡、湿布
垂坠（密度↑弯曲↓）分账。慢动作只缩放模拟时钟不改步长稳定性。

## 2. 系带/扣件解开状态机
RibbonTail 类系带是物理驱动的约束释放：扣住→拉力过阈→滑脱→垂落，
释放后约束集必须真的少一条且不可逆回弹（fastenerAudit）；解扣工具
与拽布/裁切三工具互斥，当前工具决定拖拽语义不串扰。

## 3. 版型裁切拓扑账
剪切沿边切开约束图：切口两侧约束删除、顶点复制，撤销恢复原图哈希，
restore 全量回滚（cutAudit）；切 hosiery 独立层不切外层服装，层间
切口互不影响。切后自碰撞仍须防穿透。

## 4. 独立透肤层（denier/Fresnel）
丝袜层独立于服装：denier 决定基础 alpha、Fresnel 掠射增亮、鱼网是
alpha-cutout 不是半透明（sheerLayer 判定）；5 色×5 质感是参数矩阵
不是 25 套资产；解开后在脚踝堆褶是约束释放+重力堆积不是贴图。

## 5. 姿态/体型 morph 与 SDF 碰撞同步
姿态过渡、身高体重三围 morph 时 SDF 碰撞体必须同帧同步，布料不许
穿进新体型（morphSyncAudit 查 morph 量与 collider 版本绑定）；分享
链接编码参数往返无损。ControlNet depth/normal 与 RGB 同相机同帧。

## 6. 多 pass 参考导出对齐账
RGB/透明 PNG/depth/normal/线框五 pass 必须像素对齐：同分辨率、
同相机矩阵、同帧号、metadata 带体型相机参数（exportAudit）；任一
pass 尺寸或帧号不一致判 fail，不许事后缩放凑齐。视频时长/编码声明。

## 7. 本地导入与手势隐私账
OBJ/GLB 导入、手部追踪都在本地：声明零上传，导入网格先审计
（三角数/法线/尺度归一）再入场（localImportAudit）；摄像头权限
拒绝时降级为鼠标不假装追踪中。

## 8. 摄影棚光照预设可比性
4 套棚光预设切换只改光不改布料状态，参考图对比须同姿态同机位
（studioAudit）；6 机位预设命名固定，重置 R 同时清布与切口。

登记未做：真 XPBD 求解器、人体模型/服装资产、MediaPipe、MP4 编码
——宿主工程，PARTIAL 不摘。
