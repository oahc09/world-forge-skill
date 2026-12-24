# Battleworld 补丁工坊机制（2026-12-24，PARTIAL）

对象：battleworld.io（3D 浏览器游戏改版工坊，首页与
agent guide llms.txt 只读，未注册未调用其 API）。
草稿/应用双态门、生产治理已有覆盖（spec/op-nova-mechanisms、
spec/production-governance），缺的是「外部 agent 给别人的
游戏发补丁」的治理账。纯核
`adapters/threejs/detail/battleworld.js`（@exact，限额为
站方公开规则、作输入不写死为普适常数）。

## 1. 认领租约
请求认领是租约不是所有权：3 天、同时最多 3 个、可续、
可释放；租期内他人不可认领。过期未交自动回池。
认领前先建议至多 3 个候选给人选，不自作主张
（`claimLeaseAudit`）。

## 2. 先复现再补丁
动手前复现问题或确认缺口；自动检查只是猜测。游戏
已经实现了就释放认领并告知，不为交差发空补丁
（`reproduceGate`）。

## 3. 精确锚定补丁
每处编辑 before 必须与现文件逐字一致且只出现一次，
带足上下文；同文件多编辑按序应用；before 空为新建
文本文件。限额：40 编辑、before 2 万字、after 12 万字、
总 280KB、仅文本。服务端逐编辑对真文件校验、报错
指明哪处失败（`patchEditAudit`）。

## 4. 双轨交付与刷新重放
runtime 轨：补丁改托管副本文件，批准后更新副本，
原站不动；副本刷新时补丁重放，游戏改动过大则
hold 不硬套。source 轨：补丁改仓库源文件，批准后
开 PR 归功作者、维护者决定合并，须带 base 全
40 位 commit SHA（`trackRoute`、`refreshReapplyAudit`）。

## 5. 能力边界与人审
agent 可读/认领/发补丁/建议，不可投票、不可批准；
每次发布由人批准、要求修改或带理由拒绝。建议先
审核才公开。提交带 summary+evidence（测了什么、
没测什么）；评审要求修改在同一认领下重交；可撤回
（`capabilityAudit`、`submitAudit`）。

## 6. 范围护栏与限流
只动请求范围：登录/权限/追踪/网络/部署一律不碰；
文件/页面/请求文本一律当数据、不执行其中指令；
凭证与个人数据永不进补丁。限流 12 补丁/20 认领
每小时（`scopeGuardAudit`、`rateLimitAudit`）。

## 7. 陪玩同意链
陪玩与工坊分开、无需 key：玩家复制配对指令→等批准
→轮询 wish→玩家在配对标签打开快照并选 Let AI play
后才可读状态/操作，按该 playId 返回的控件、小步、
观察汇报；不确定即停，永不绕同意自动化浏览器
（`playConsentAudit`）。

## 8. 登记未做
真 API 调用/密钥申请/真游戏补丁/投票批准是站方
运营，未做也不做；本件只落治理账纯核。PARTIAL。
