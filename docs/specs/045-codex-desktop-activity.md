# SPEC-045：Codex 桌面灰灯与 Work 模式活动

> 状态：verifying
> 类型：bugfix / feature
> 需求来源：2026-12-27 用户反馈 Codex 已启动却不亮，要求修复前述图标与任务识别问题。
> 负责人：Codex
> 基线提交与环境：cd772d1 + SPEC-044 工作区，Windows 10.0.26300 / Node 24.16 / Electron 34.5.8。
> 需求依据及假设：桌面进程存在但无回合证据时灰灯。明确的执行信号才亮蓝。沿用原有授权和成功语义，不凭猜测亮黄绿。
> 关联/替代条款：补充 SPEC-010/011/017；仅改变桌面无证据的空闲分类并补充 Work 模式，保留未知/失败隐藏、转移保护和确认水位。

## 1. 问题与目标

11:53:41 实例已报告程序存在，实际仍缩至 52×52。配置的两条 JSONL 最新均为 09:45 的旧错误，审批文件需要两轮才读完。只读重放 88 轮仍 unknown。桌面日志可见 active-tpp-turn 和已应用的 idle 快照，刷新稀疏。执行器另有带时间的 MXC 阶段。

## 2. 范围与非目标

仅 Codex 采集器和测试、文档。进程存在由原有宿主闸门确认。Windows 默认用户会话目录的桌面实例可补读本地执行元数据。保护自定义路径和无进程约束的 CLI；不新增服务、依赖或配置，不操作 Codex、审批或登录凭据，不传出日志、命令、正文。无可靠终态的桌面活动只退灰。

## 3. 验收条件

| ID | Given | When | Then |
| --- | --- | --- | --- |
| AC-01 | 已确认存在的桌面 Codex、空目录/旧失败/初次读大 Hook | 启动、追平、退出 | 桌面无活动灰灯可见，退出由闸门隐藏；CLI、真实失败、已观测失联和读取异常语义不变 |
| AC-02 | Windows 桌面默认目录，无更强本地回合证据 | 桌面有效活动快照或本机执行器任务 | 新鲜活动蓝灯；同会话空闲收回该活动，其他会话独立；完成单条命令短暂保留蓝灯，超时退灰；过期、未来、半行、畸形、缺失、截断、重启不造成功；停止无迟到上报 |

边界：桌面记录不是完整事件流。活动最长按 activeWithinMs（默认 5 分钟）保护，命令已返回最多 30 秒。全局执行器无法定位项目。标准 rollout 和审批优先，失败、审批故障不静默。

## 4. 方案与任务切片

1. 以实际临时目录、桌面路由、TaskStore 验证灰灯，修正无活动和首次追平分支。
2. 以脱敏样本驱动只读定长尾部采集，匹配明确来源和时间，随轮询停止，重用原有状态出口。实机只读对照，文档说明限制。

## 5. 测试计划与追踪

| AC | 测试文件/用例或真机步骤 | Red | Green | 回归/平台验收 |
| --- | --- | --- | --- | --- |
| AC-01 | test/codex-desktop-activity.test.ts / 已启动的桌面保留灰灯、CLI 与真实异常不改 | R1 | G1 | 存在性单测通过，实机待重启 |
| AC-02 | 同文件 Work 模式组、真实日志只读验证 | R2 | G2 | 授权、并发、停止单测通过，实机待重启 |

## 6. 执行记录

- 根目录，原 SPEC-044 及 .zcode/ 保留。改前验证见 SPEC-044，原监控器在本机重放为 unknown，GUI 只显示总灯。无 TDD 例外。
- 计划依次执行 typecheck、全量、build、smoke、渲染及目标夹具。Windows 手验含启动灰灯、执行蓝灯、完成确认、授权、退出隐藏。

- R1：cd772d1 + SPEC-044 + 本规格及新测试，无监控源码修改。根目录 npm.cmd test -- test/codex-desktop-activity.test.ts，退出 1，1/2 失败（空会话、历史错误和首次分块读取审批文件都可见），实际 unknown 且行不可见，预期 idle 可见。测试 tsc 0。

- G1：R1 + Codex 进程闸门下的灰灯回退。目标回归命令 npm.cmd test -- test/codex-desktop-activity.test.ts test/codex-monitor.test.ts test/codex-approval.test.ts test/process-presence-monitor.test.ts test/process-presence-store.test.ts test/visibility.test.ts，78/78，退出 0。无独立重构。

- R2：G1 + 同文件 Work 模式组。根目录 npm.cmd test -- test/codex-desktop-activity.test.ts 退出 1，4/6 失败。四例分别为「只用已应用的活跃快照，跨会话分别收回，空闲不冒充成功」「命令执行、返回与时效，停止后不发事件」「不依赖已有 rollout 目录；截断、超时、缺失均退灰」「自定义源和 CLI 不采集桌面；命令不能重亮已确认的绿灯」。应为 running，实际 idle 或 unknown。

- G2：R2 + codex-work.ts、codex.ts，目标回归 82/82，退出 0。node node_modules/typescript/bin/tsc -p tsconfig.json 退出 0。用本机配置只读新建 CodexMonitor，88 次手动 poll 从第一轮 idle 到第二轮 running（执行器），旧错误追平后仍 running。没有向现有应用伪造任何事件。

- 项目根执行最终回归，TEMP/TMP 使用真实目录大小写（同 SPEC-044）。npm.cmd run typecheck 0 → npm.cmd test -- --maxWorkers=2 --minWorkers=1 退出 1（988/992，4 失败、0 跳过，logs/spec045-final.log）→ npm.cmd run build 0 → npm.cmd run smoke 0（5/5 组）。仍为 [SPEC-044](044-desktop-glass.md) 已与 cd772d1 对照的进程脚本、进程存在 IO 和端口发现两项；未新增失败，未获豁免。
- npm.cmd run check:ui 和 npm.cmd run check:goals 默认 Electron 启动均退出 -2147483645。用 SPEC-044 记载的临时本地夹具命令重验，UI 43/43、目标窗口 IPC 集成均退出 0，不修改正式启动参数。工作区只读执行 dist/main/monitors/codex-work.js 中 readWorkActivity(home, t, 300000, 0) 回放实际日志，12:02:21 报 Work 活动，12:03:16 报执行器近期活动。没有将 refetch 请求成功、idle、命令返回或通用活动推断为任务成功。
- 上限为每文件尾 64 KiB，每天最多 8 个桌面文件及一个执行器文件；时间窗跨日时同时看前一天。执行器以本地时间、桌面事件以 UTC 解析。无状态缓存或额外定时器，回合文件仍按原预算追平。无需额外重构。
- 桌面原实例面板已核实显示失联。主进程代码需从托盘退出指示灯后重新启动，未强杀进程。真实新实例蓝灯、空闲、授权、完成与退出仍需实机验证。未打包。

## 7. 交付与验收

- [ ] AC 与[流程 DoD](../development/spec-tdd.md)通过
- [x] 回归及平台结果记录
- [x] README 和索引更新
- 无配置迁移，回滚仅撤本规格改动后重新构建。随 SPEC-044、SPEC-045 一起提交到 main，未打包发布。
