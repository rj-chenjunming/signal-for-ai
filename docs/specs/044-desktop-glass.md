# SPEC-044：桌面玻璃灯带、任务面板与目标清单

> 状态：verifying
> 类型：feature（桌面视觉）
> 需求来源：2026-12-27 用户要求拉取最新版，参考截图中的「随记」风格升级应用。
> 负责人：Codex
> 基线提交与环境：cd772d1，Windows 10.0.26300，Node 24.16.0，Electron 34.5.8。
> 需求依据及假设：参考图是宣传页，按透出背景的简洁桌面组件、蓝青与薄荷绿高光、圆角控件推导，保留产品标识与深浅色偏好。
> 关联/替代条款：更新 SPEC-012/024 的外观和窗口底色，保留尺寸、区域和动作，沿用 SPEC-028/038/040。

## 1. 问题与目标

任务与目标窗口有实色矩形底，灯带与内容窗视觉割裂。原 README 三任务示例只完整露出两条。目标是在原画布上透出桌面、提高可扫读密度。

## 2. 范围与非目标

- 窗口底色、原生 HTML/CSS、状态文字呈现、夹具与 README。沿用现有贴边点阵。
- 不增依赖、配置、自动隐藏、跨平台承诺或桌面采集。数据、监控、可见性、跳转、IPC、版本与发布范围不变。

## 3. 验收条件

| ID | Given（前置） | When（动作/事件） | Then（可观测结果） |
| --- | --- | --- | --- |
| AC-01 | 三种窗口，深浅模式 | 打开灯带、面板、目标 | 无实色窗口底，半透明圆角表面有柔光渐变，内容层透出底色，状态色可辨。减少透明度时提供实底 |
| AC-02 | 420×520 三个单行消息任务、560×640 目标 | 打开面板、展开更多及目标 | 面板三条及操作完整可见，更多不覆盖正文，目标标题旁显示实时统计，添加与输入等高。长列表可滚动，暂停/告警/空态及输入推送仍可用 |

边界：不依赖系统模糊，透明桌面不可用时仍有独立底色和文字。灯带保持七态、32 DIP 操作区和既有停靠几何。小窗口允许换行与内部滚动。

## 4. 方案与任务切片

1. 窗口选项测试和渲染夹具先行，然后统一透明底、色板、边缘和内容层。使用 alpha 合成，不承诺系统级模糊。
2. 夹具测信息密度、展开与控件几何，再收紧布局、统一标题及操作，更新截图。

## 5. 测试计划与追踪

| AC | 测试文件/完整用例名或真机步骤 | Red 证据 | Green 证据 | 回归/平台验收 |
| --- | --- | --- | --- | --- |
| AC-01 | test/ui-panel-window.test.ts / desktop windows expose the desktop behind the renderer；scripts/ui-render-check.cjs / checkGlass | R1、R4 | G1、G4 | 夹具通过，待对照明暗壁纸、四种停靠与降低透明度 |
| AC-02 | scripts/ui-render-check.cjs / checkCompactLayout；check:goals | R2、R3 | G2、G3 | 夹具通过，待测鼠标拖动、暂停/恢复、目标编辑、菜单与 Esc、缩放 |

## 6. 执行记录

- 仓库根 main，原有未跟踪 .zcode/ 保留。git pull --ff-only 无法写 FETCH_HEAD，GitHub 连接器核实 main 与本地完整 SHA 一致。无待澄清产品语义，无 TDD 例外。
- 修改前 npm.cmd test -- test/ui-panel-window.test.ts test/panel-feedback.test.ts（2/2）、npm.cmd run build 均 0。npm.cmd run check:ui 在 Electron 启动时退出 -2147483645，--version 同样失败。以下临时命令只跑本地夹具，使用临时 APPDATA、LOCALAPPDATA 和独立 user-data-dir，不改应用或机器安全设置。
- UI = node_modules/electron/dist/electron.exe scripts/ui-render-check.cjs --no-sandbox --disable-gpu --disable-software-rasterizer --disable-gpu-compositing --in-process-gpu --user-data-dir=<TEMP>/ai-signal-044-test/fixture。Goals 同参数换 scripts/goals-window-check.cjs。原版 UI 35 场景、Goals 集成退出均 0。仅证明夹具结果。

- R1：cd772d1 + 规格及 AC-01 测试，未改源码。npm.cmd test -- test/ui-panel-window.test.ts 退出 1（1/2 失败），两个窗口均为 transparent: false 且实色。UI 退出 1，checkGlass 读到 panel/light alpha=1，预期 0.65–0.9。

- G1：R1 + 主进程透明底及共享主题。npm.cmd test -- test/ui-panel-window.test.ts test/panel-feedback.test.ts test/ui-panel.test.ts（8/8）、npm.cmd run build、UI（41 场景）均退出 0。无需额外重构。

- R2：G1 + checkCompactLayout，UI 退出 1。浅色下三行不能同时完整显示、目标统计不在标题栏、按钮与输入不等高。更多菜单分离护栏已通过。

- G2：R2 + 双窗标题、行布局、目标控件和空态。npm.cmd run build、UI（43 场景）、Goals 均退出 0。截图见 logs/spec012-ui。长消息可占两行，允许滚动。

- G2 目视发现三行示例右侧仍有卷轴，列表尾部的间距挤占了空间。在 AC-02 内补充正常三行不出现无效滚动、长列表仍能滚动的回归条件。

- R3：G2 + checkCompactLayout 的 scroll 断言，UI 退出 1（light，实际 true，预期 false，其他断言通过）。

- G3：R3 + 移除末行额外间距，整理灯点高光样式。npm.cmd run build:assets、UI 43/43 均退出 0。README 和截图生成脚本仅用于说明，以重新渲染、目视及链接检查验证。

- AC-01 补充实测：读取 G3 透明 PNG，深色面板与目标左上角 alpha 均 229/255。样式断言不能证明圆角外的像素已透明，增加捕获页角断言。

- R4：G3 + checkGlass 位图首像素断言，UI 退出 1，panel/light 实测 241，预期 0。

- G4：R4 + 根画布透明背景图层，阻止 body 背景延伸到矩形画布。npm.cmd run build:assets、UI 43/43 均退出 0。无必要额外重构。

### 回归与基线对照

- 第一次全量（G3，仓库根）：npm.cmd run typecheck 0 → npm.cmd test -- --maxWorkers=2 --minWorkers=1 退出 1（981 通过、5 失败、0 跳过，logs/spec044-tests.log）→ npm.cmd run build 0 → npm.cmd run smoke 0（5/5 组）。npm.cmd run check:ui、npm.cmd run check:goals 各 -2147483645，node scripts/start-desktop.mjs --check 退出 1（临时目录运行时也无法启动）。临时 UI、Goals、同参 scripts/readme-shots.cjs 均 0。
- 以 git archive 导出 cd772d1 的 src、package.json、tsconfig.json、scripts/start-desktop.mjs、启动指示灯.cmd 和下列四个测试到 logs/spec044-cd772d1-check，以同一份依赖执行 node ../../node_modules/vitest/vitest.mjs run --maxWorkers=2 --minWorkers=1。退出 1，36 通过、同名 5 项失败，日志 logs/spec044-baseline.log，临时副本已清理。
  - test/desktop-start.test.ts:119 只差临时目录组件大小写。按 fs.realpathSync.native(os.tmpdir()) 设置本次进程 TEMP/TMP 后，npm.cmd test -- test/desktop-start.test.ts test/process-enum-script.test.ts 退出 1，启动脚本 10/10 通过，仅下述枚举探针失败。
  - test/process-enum-script.test.ts:133 只有空行，缺 PARSE_OK。独立查询本进程 Win32_Process 报无法从客户端访问 CIM 资源。
  - test/process-presence-io.test.ts:48 初始进程存在状态为 undefined，预期 false。
  - test/dsh-discovery.test.ts:63、193 本机端口枚举及自建标记服务发现均返回 0。
- 以上均未改动相关生产逻辑或跳过用例。失败未获特批。仅本地隐藏夹具用了临时启动参数，未启动带用户配置的应用、未切换运行实例。

- 最终回归（G4，临时目录按实际大小写，未改机器环境）：npm.cmd run typecheck 0 → npm.cmd test -- --maxWorkers=2 --minWorkers=1 退出 1（982/986，0 跳过，logs/spec044-final.log，余下 4 项均为上列进程/端口测试）→ npm.cmd run build 0 → npm.cmd run smoke 0（5/5 组）。npm.cmd run check:ui、npm.cmd run check:goals 均 -2147483645。临时 UI（43/43）、Goals（含真实 IPC、导出、重开、同步）、同参 scripts/readme-shots.cjs 均退出 0。禁用 GPU 的夹具有上下文初始化警告。检查深色三窗、浅色面板和目标空态 PNG，四角 alpha 均为 0，顶部中点 y=32 的 alpha 深色 221、浅色 230。git diff --check 与本次文档链接检查通过。
- Windows 交互桌面待测：默认参数启动 demo，分别在浅色和深色壁纸、不同 DPI、减少透明度下观察窗口和圆角。拖动灯带在左右、顶部和自由形态间切换，确认点选与拖动分离。打开任务和目标，验证失焦、暂停恢复、菜单、编辑排序与重开。未运行外部监控服务和安装包验收，本变更不涉及分发。

## 7. 交付与验收

- [ ] 所有 AC 及 [DoD](../development/spec-tdd.md) 通过
- [x] 类型检查、全量测试、构建后 smoke、平台验证均记录
- [x] 更新规格索引与用户说明
- 回退可还原本规格相关窗口及渲染改动后重建，无数据迁移。随 SPEC-044、SPEC-045 一起提交到 main，未打包发布。
