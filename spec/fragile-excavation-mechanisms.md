# 脆弱内嵌物挖掘（PARTIAL）

来源：Studio Ziver day-052《冰与玻璃工房》官方介绍页玩法说明只读
（embed 页 JS 空壳）；无开放许可，只学思想原创实现
detail/fragile-excavation，不搬代码/素材/收藏清单价格表。
与 gem-polish 分工：那是磨外皮怕过磨，这是敲碎外壳怕伤内芯。

## 机制
风险梯度是全部乐趣：离玻璃远重击快而安全，越近越收力。
1. strikeOutcome：锤击能量先被剩余冰厚指数衰减，余量超脆弱阈值记
   分级损伤（hairline/cracked/shattered），不是直接碎掉。
2. safeEnergy：由冰厚+脆弱度算推荐最大力度，与衰减互逆可测。
3. detachedChunks：只有与主体断开连接的碎块才掉，未断开不掉。
4. excavationComplete：露出占比+剩余冰量达标即完成，不要求敲满 100%。
5. appraisal：鉴定价=基础价×完好度，损伤单独报；卖/收藏二选一账本。
6. gestureClassify：点按敲/长按重击/拖动旋转/外圈画圆滚动，
   边界带取消不猜；输入记事件流可回放对哈希（接 replay-harness）。
材质对比保可读：冰冷透浅、玻璃饱和亮、背景暖木，目标最跳色。
PARTIAL：未实渲，内部实现（体素/SDF）未见不猜，参数起始带未标定。
