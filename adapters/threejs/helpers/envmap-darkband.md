# envmap-darkband @bound（2026-12-17 P1 降格：棚拍窗条专用档，非主路由）
- 定位:固定 9 窗条+5 暗带+固定太阳盘的 equirect,只在棚拍产品/金属玻璃要窗条反射结构时用;
  无预设、太阳位不可调、只回贴图须调用方自做 PMREM。主推替代件 systems/lighting 的
  makeEnvIBL(5 预设+sunDir 与 key 同源+地平暗带+PMREM 直出+intensity/apply)。
  本件不删出包(可回滚),一般场景环境光默认走 makeEnvIBL。
- 来源题:cand/material-hero
- 独立评审:材质4.0关键件
- 适用条件:canvas equirect:渐变天+9亮窗条+5暗带+太阳盘,PMREM;暗带给金属/玻璃对比
- 已知失败模式:无暗带反射一片白;窗条过密像条码;须与场景光向大致一致
- 片段:envmap-darkband.js(自写提炼,非原文拷贝;THREE由调用方注入)
