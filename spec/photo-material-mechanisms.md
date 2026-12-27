# 照片材质入场机制（§171b，PARTIAL）

2026-12-27 突破子任务 B（照片材质线）。背景：新10例 polish20 后约原作
62–72%（同模型自评），剩余墙真模型形体/照片材质。本线补「真贴图/HDRI
怎么入场才不翻车」，纯核 `detail/photo-material`，经验 R101B。只改本地
未 push 未打包；包内 0 图，资产包外按需取。未实渲复跑、真 GPU UNVERIFIED，
PARTIAL 不摘。

一句话：照片材质的差距分三类——微观结构（锈/岩/沙）换真图才有；瓣选
（果冻透射/绒毛 sheen/机加工各向异性）换图救不了；风格层（漫画描边）
换图反而破坏。先判类，再选材；选材过审计，入场过尺度/平铺/去光照三关。

## 1. CC0 源复核（2026-12-27 实探，非转述）

- Poly Haven 公开 API 直连可达：`api.polyhaven.com/assets?t=textures`
  返回 878 贴图（与 2026-12-25 探针数一致，未变）、`?t=hdris` 返回
  1087 HDRI；许可页 HTTP 200。官方许可：全部资产 CC0，商用免署名、
  可再分发；网站抓取条款与资产许可分开，走 API 不爬站。
- 类别分布（878 内）：rock 125、sand 60、fabric 43、metal 25、
  roofing 23、asphalt 20；rust 相关 38、plush 相关 6（curly_teddy/
  polar_fleece/velour 等）。石灰岩直名仅 1（gravel floor），崖面须用
  rock 类 + 程序层理带调制，不能指望现成 limestone 崖贴图。
- 文件结构实探（rust_coarse_01）：Diffuse 分 16k/8k/4k…，jpg/png/exr
  带 size+md5——取图先核 md5 与字节数（cory-pbr §164 切字节不验魔数
  的教训同理），分辨率按纹素密度选，不默认拉最大（16k jpg 单张
  144MB，hero 距离多半浪费）。
- ambientCG 站点与 API 可达（HTTP 200，full_json 有结果），CC0 为其
  官方声明（本轮只探可达与 API 形状，未逐件核许可，作备选源登记）。
- 纪律：计数带日期引用（`cc0SourceAudit` 无 checkedDate 直接 FAIL）；
  资产不进包；逐件入账（源/许可/日期/md5），CC0 免署名不免入账。

## 2. 真贴图入场管线（选材审计）

`textureIntakeAudit` 六查，任一 FAIL 不入场：

1. **尺度**：tileMeters（一张图覆盖真实米数）对 featureMeters（主体
   特征真实尺寸）比值 0.25–4。锈斑/沙粒/瓦片先算真实尺寸再选图，
   尺度错十倍是「贴图感」第一来源（与 R90 橘皮尺度同源）。
2. **平铺**：必须 seamless；repeat>2 须宏观变化层（第二尺度混合/
   顶点色调制），repeat>6 另须随机旋转/偏移（`tilingRepetitionAudit`）
   ——人眼先认周期再认材质。
3. **去光照**：albedo 烘了光影/阴影换光照必穿帮（PlaneToPBR §165
   diffuse=原图是上限不是方案）；AO 烘进 albedo 与运行时 AO 双重压暗。
   Poly Haven diffuse 官方声明为 PBR albedo，但仍逐件查暗角/方向性
   阴影残留。
4. **通道色彩空间**：diffuse sRGB，normal/rough/metal/AO 线性；
   数据图误标 sRGB 是静默错（§159 量过亮 2.34 倍）。
5. **法线约定**：OpenGL +Y 与 DirectX −Y 不一致且未翻 Y 时凹凸反转；
   入账写明约定，导出翻转后重归一。
6. **纹素密度**：`texelDensityAudit` 甜区 1–2 texel/屏幕像素；
   <1 糊、>4 带宽浪费且 mips 平均掉细节。按 hero 机位算，不按全景。

## 3. 三平面、细节法线分层、粗糙耦合

- **三平面投影**：无 UV/形体不规则（崖体、岛体、战车拼装盒）用物体
  空间三平面，权重 w=|N|^k 归一（k≈4，`triplanarWeights` 和恒=1）；
  k 太小三面糊、太大接缝硬；物体空间防游泳。法线用 whiteout/RNM
  重定向（material-parallel 已有），本核只管权重与标量混合。
- **细节法线分层**：大形法线（层理/瓦垄/锈包）+ 微观细节（沙粒/釉面/
  织纹），尺度比 ≥4 才不抢频段（`detailNormalLayerAudit`）；平坦细节
  返回大形法线是不变量；强度随尺度比给建议带 0.35–0.9。
- **粗糙耦合**：rough 不是独立噪声——凹处积灰升、凸边磨损降、湿润
  整体下压（`coupledRoughness`/`roughnessCouplingAudit` 符号审计）。
  锈区与 metal 互斥（锈不导电）；湿路面改 rough 不改 albedo。

## 4. 环境 HDRI 展现审计

在 pbr-showcase 健康带（DR≥15、亮区份额 2–10%，§158/§160）上加三条
（`hdriShowcaseAudit`）：亮区角尺寸 ≥8°（DR 大但亮区是针尖，粗金属
读不出）；预滤波球面平均漂移 ≤5%（守恒，旧 blur 涨 3.1 倍是泄漏）；
evsCap 须声明（Poly Haven HDRI 带 evs_cap 元数据，截断未声明时高光
能量被砍、金属发闷先查这里）。DR>60 且亮区份额 <6% 判近黑淹没，
曝光按主体定。选 HDRI 先过审计再谈色调；条纹/窗形亮区优先于均匀天。

## 5. 逐题材路由与新10例处方

`materialRoute` 十一类：photo（rustedMetal/limestone/sand/asphalt）、
hybrid（roofTile/plush/paintedMetal）、procedural（wheatField/jelly/
machinedMetal/comicStyle）。果冻靠 transmission+厚度+体积吸收、
绒毛靠 sheen+边缘毛壳、机加工金属靠各向异性方向场+条纹 env——
三者换照片图无益或有害，先补瓣与光向。

新10例逐例处方在纯核 `NEW10_PRESCRIPTIONS`（`prescriptionAudit`
钉住十例齐全、verdict 合法）：photo 2 例（废土战车、石灰岩湾）、
hybrid 3 例（昆仑天宫、毛绒章鱼、火箭发动机）、procedural 5 例
（霓虹摩托、龙卷风、果冻城堡、果冻河豚、机械光圈）。复跑时逐例
按处方执行并 check/bypass 对照（换图臂 vs 不换图臂同机位），
收益只认亲眼与盲选，不认处方自述。

## 边界

CC0 计数与可达性为 2026-12-27 单日探针，会过期；ambientCG 未逐件
核许可；三平面/法线混合为 approx 纯核，未实渲；处方预期收益是方向
判断非分数承诺。形体墙不在本线（并行形体线），本线不宣称突破 72%。
