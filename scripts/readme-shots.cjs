/** README 截图生成：真实渲染当前 dist/renderer，不启动监控、不读用户数据。 */
const { app, BrowserWindow, ipcMain, nativeTheme } = require('electron');
const { writeFileSync, mkdirSync } = require('node:fs');
const path = require('node:path');

const { resolveCanvasSize } = require('../dist/main/overlay-layout.js');
const { TaskStore } = require('../dist/main/store.js');

app.disableHardwareAcceleration();
app.on('window-all-closed', () => {});

const out = path.resolve(__dirname, '../deliverables');
mkdirSync(out, { recursive: true });

let fixture;
ipcMain.on('ui-fixture', (event) => { event.returnValue = fixture; });

const now = Date.now();
const TASKS = [
  {
    id: 'dsh-local', name: 'dsh（本地客户端）', toolKind: 'dsh', status: 'running',
    portLabel: '本地客户端', message: '正在完善目标清单的导出与排序', startedAt: now - 127000,
    durationMs: 127000, paused: false, unread: false,
    availableActions: ['focus_terminal', 'open_log', 'open_dir', 'retry', 'mark_read'],
  },
  {
    id: 'workbuddy', name: 'WorkBuddy 主进程', toolKind: 'workbuddy', status: 'waiting',
    portLabel: '等待授权', message: '请求写入项目文件', startedAt: now - 30000,
    durationMs: 30000, paused: false, unread: false,
    availableActions: ['focus_terminal', 'open_log', 'open_dir', 'retry', 'mark_read'],
  },
  {
    id: 'codex', name: 'Codex', toolKind: 'codex', status: 'success',
    portLabel: '已完成', message: '已更新 3 个文件', startedAt: now - 640000,
    durationMs: 640000, paused: false, unread: true,
    availableActions: ['focus_terminal', 'open_log', 'open_dir', 'retry', 'mark_read'],
  },
];

function snapshot() {
  // 从真实 TaskStore 取快照骨架，再替换成 README 用的干净演示数据。
  const store = new TaskStore(
    TASKS.map((task) => ({
      id: task.id,
      name: task.name,
      enabled: true,
      monitor: { type: 'webhook', listen: '127.0.0.1', path: `/hook/${task.id}` },
    })),
  );
  const snap = store.getSnapshot();
  snap.tasks = snap.tasks.map((task, index) => ({
    ...task,
    ...TASKS[index],
    paused: false,
    status: TASKS[index].status,
    toolKind: TASKS[index].toolKind,
    unread: TASKS[index].unread,
  }));
  snap.displayTasks = snap.tasks;
  snap.aggregate = 'running';
  snap.runningCount = 1;
  snap.counts = { idle: 0, starting: 0, running: 1, waiting: 1, success: 1, failed: 0, unknown: 0 };
  snap.stripMode = true;
  snap.goalsSummary = { active: 3, done: 1, progress: 54 };
  return snap;
}

async function render(role, size, data) {
  fixture = data;
  const win = new BrowserWindow({
    ...size, show: false, frame: false, transparent: true, backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'ui-render-preload.cjs'),
      contextIsolation: true, nodeIntegration: false, backgroundThrottling: false,
    },
  });
  await win.loadFile(path.resolve(__dirname, `../dist/renderer/${role}.html`));
  await win.webContents.executeJavaScript(
    'new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))',
  );
  return win;
}

async function shot(role, size, data, file) {
  const win = await render(role, size, data);
  try {
    const image = await win.webContents.capturePage();
    writeFileSync(path.join(out, file), image.toPNG());
    console.log(`${file}: ${image.getSize().width}x${image.getSize().height}`);
  } finally {
    win.destroy();
  }
}

app.whenReady().then(async () => {
  nativeTheme.themeSource = 'dark';
  const snap = snapshot();

  await shot('panel', { width: 420, height: 520 }, { dock: 'none', snapshot: snap }, 'panel-current.png');

  const goals = [
    { title: '优化本地模型推理速度', progress: 72, notes: ['记录首字延迟和生成速度', '对比长短提示词的响应时间'] },
    { title: '完成桌面任务面板改版', progress: 55, notes: ['整理反馈和截图'] },
    { title: '整理本周技术笔记', progress: 35, notes: [] },
    { title: '建立项目基线', progress: 100, notes: [] },
  ].map(({ title, progress, notes }, i) => ({
    id: 'goal-' + i, title, progress, status: progress === 100 ? 'done' : 'active',
    createdAt: now - 86400000, updatedAt: now - i * 3600000,
    ...(progress === 100 ? { completedAt: now - i * 3600000 } : {}),
    entries: notes.map((text, j) => ({
      id: 'entry-' + i + '-' + j, at: now - (i + j) * 3600000, text, kind: 'progress',
    })),
  }));
  await shot('goals', { width: 560, height: 640 }, { goalsView: { goals } }, 'goals-window.png');

  const stripSize = resolveCanvasSize(28, 4, 300, 'none', 400, true);
  await shot('overlay', stripSize, { dock: 'none', snapshot: snap }, 'overlay-current.png');

  const leftSize = resolveCanvasSize(28, 4, 300, 'left', 400, true);
  await shot('overlay', leftSize, { dock: 'left', snapshot: snap }, 'dock-vertical.png');

  const topSize = resolveCanvasSize(28, 4, 300, 'top', 400, true);
  await shot('overlay', topSize, { dock: 'top', snapshot: snap }, 'dock-horizontal.png');

  app.quit();
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
