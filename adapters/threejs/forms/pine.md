# forms/pine @approx 松树3变体
- 病灶:fresh3雪山松锥复制感、叶垫盘子、油松伞冠扁平。锥体=等半径剪影+零次级形。
- 干:根部flare剖面+放射根入地;纵脊径向调制(油松9脊红褐鳞片/云杉7脊灰褐/幼松6脊弱)+横向鳞片断裂,脊亮沟暗顶点色;枯枝桩。干/枝/小枝/根合并1 mesh(顶点色)。
- 枝:一级枝层距/枝长抖动+迎风不对称,下层垂、上层扬;二级小枝侧出梢上翘(全档2/枝)。
- 叶两层:叶垫降为更小更密的暗色芯层(detail0噪声团块20面,三轴随机压扁,内暗外亮);表面覆针叶簇=6根三棱细刺放射喷实例化,顶点色基暗梢亮×实例色双色,朝外上。针簇/松果不投射阴影(垫层给影形)。
- 变体:spruce云杉11层塔形+螺旋主梢 / pine油松高干,主肢放射至5-7个子簇(顶簇+环簇高低错落+一低垂外簇,簇间留负空间,簇内分叉小枝) / young幼松稀疏针簇突出。松果鳞片环纹锥垂挂枝下/簇下(云杉~15/油松~21/幼松~4,全档)。
- 参数 variant/height/seed/snow(0-1,仅上外层垫积雪)/lean/detail(新增,默认1)。旧调用兼容。
- 面数实测(H=7,seed=4,无雪;draw call 4,低档3,雪+1):

  | 变体 | detail=1 | 0.5 | 0.25 |
  |---|---|---|---|
  | spruce | ~20.7k | ~13.6k | ~4.4k |
  | pine | ~6.6k | ~3.9k | ~2.0k |
  | young | ~8.7k | ~5.3k | ~3.5k |

  雪盖 spruce 全档 +~4.1k。detail 降档:层数/枝数/垫数/针簇刺数(6→5→3)递减,低档无松果、垫放大补体积。
- 用法:`pine(THREE,{variant:'spruce',height:7,seed:4,snow:.5})`;成林 detail:.25(239株云杉≈1.06M面/717 draw call),且只建少数 seed 原型克隆(共享几何/材质)+逐株旋转缩放换色差,勿239株各建几何。
- 边界:针簇为刺喷近似非单针,近景(<2m)见三棱刺;叶垫芯层近看仍是团块。远中景剪影+针簇破边成立。预览 validation/forms-preview/shot.png(未随包，旧版待重拍)。
- R3 精细化(2026-12-15):叶垫芯收小压暗(×.88/×.8)、针簇双环放射(内环上扬/外环垂梢,7刺@detail1)+枝梢垂喷+切向侧簇+小枝中段簇破盘垫;逐垫/逐簇色相明度抖动、三轴差;雪盖概率斑块化(仅 shade>.52 且 snowJ<snow×1.05 的垫,逐垫偏移/尺度/厚度差,非整层白盘,不投影);层半径抖动+随机缺枝留负空间。子对象命名 wood/pads/tufts/cones/snow——场景 LOD 按名勿按下标,更勿把全部 InstancedMesh 几何替换成叶垫 blob(针簇/雪盖会变团块,v6 病灶)。实测 tris/株(H=7,雪.75):spruce d1≈39.5k/d.5≈15.0k/d.38≈8.0k/d.25≈7.0k;pine d1≈12.3k/d.38≈3.5k;young d1≈15.1k/d.38≈5.8k。成林:hero d1、近景 d.65、中远原型池 d.32 克隆。
- v19(2026-12-16):主干 S 弯(中心线倾斜项+S 项,根锚定/中段反弯/梢归倾斜向,新随机走 seed 哈希不扰 RNG 流)+偏冠重心(冠心偏移 0.04H、迎倾侧枝加长),参数 bendAmp 总倍率;导出 applyBacklight(THREE,mat,{sunDir,strength,color,key}) 逆光透叶(世界空间 align^5×薄度 rim,链式注入)。规格 spec/vegetation-and-forms.md §13。
- v21(2026-12-16):云杉柱状形体分层——凹母线+裙摆外张、轮生长短层交替、方位三叶瓣破圆柱剪影、填充垫只填内芯、层下暗影垫作层间影线、枝垫外移+裙边上翘;分层密度税以冠幅 maxR .29H 与高档上层加密补偿,成林档不加密。规格 spec/vegetation-and-forms.md §15。
- v22(2026-12-16):层间间隙+垂枝下缘+针叶方向——云杉层数 11→9 拉大层距、垫压扁展宽(sy×.55/水平×1.18)使垫带厚<层距、填充只留内芯、影线贴层下沿、层顶亮缘针簇三带成层;droop .25/梢上翘 .10(梢落差<半层距)、外梢垫垂枝下+垫下垂针帘扇贝下缘;针簇 dir.y 随枝位 k 由上扬转下垂、外环针更垂不加长;主梢 7 垫+垂簇遮冠顶主干。规格 spec/vegetation-and-forms.md §16。
- v23(2026-12-16):间隙梯度+枝梢下挂——层距指数.76/垫厚.42→.74/填充.34nb→.92nb/影带-.20→-.40层距四量同梯度(下疏上密);枝尖木质细梢+两簇垂帘下挂链,下层长上层短、四分之一短挂出齿。规格 spec/vegetation-and-forms.md §17。
- v25(2026-12-16):导出 applyContourRim(THREE,mat,{sunDir,strength,power,color,key}) 轮廓亮边——实例属性 aRimW(场景层按外缘×太阳侧烘焙,共享几何克隆后写)×片元菲涅尔,逆光门控用太阳侧/冠顶加权勿用 dot(N,sun)(可见轮廓面点积恒负全关);针簇承担描边线、叶垫垫底。规格 spec/vegetation-and-forms.md §19。
- v26(2026-12-16):导出 makeContourShell(THREE,group,{sunDir,strength,power,color,gap,sectors,bands,fade}) 亮边壳层——冠体垫/簇实例柱面包络(85分位半径+两遍平滑+收口环)菲涅尔连续描边,包络收进针尖内防浮空泡泡弧,只给可读距离;导出 applyAerialPerspective(THREE,mat,{sunDir,density,start,hazeColor,sunHazeColor,heightK,key}) 林带空气透视——片元消光+内散射+高度衰减+前向散射窄瓣,替逐树烘焙 lerp(须删烘焙防双计)。规格 spec/vegetation-and-forms.md §20。
- v28(2026-12-16):导出 makeCrownFringe(THREE,group,{seed,density,protrude,notch,checker}) 冠缘剪影破碎——外缘垫扇区三分类(外探齿簇/缺口内收/保留)+棋盘色,须在 makeContourShell 之前调用;齿须小于垫,大齿成扁平块退步。规格 spec/vegetation-and-forms.md §22。

- 尺度纪律（Autonomous8 T5）：标定高度 7m，等比放大出 0.4–2.5x（>17.5m）叶垫成巨型扁碎片；红杉级尺度换按目标尺寸建的干形+冠层，不放大 pine。perf 门 assets[] 尺度 sanity 机械判。
