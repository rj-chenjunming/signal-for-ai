import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appendFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { CodexMonitor } from '../src/main/monitors/codex';
import { NOOP_LOGGER } from '../src/main/logger';
import { compileRules } from '../src/main/monitors/pattern';
import { TaskStore } from '../src/main/store';
import { isTaskVisible } from '../src/shared/visibility';
import type { TaskConfig } from '../src/shared/types';

const environment = vi.hoisted(() => ({ home: '' }));
vi.mock('node:os', async importOriginal => ({
  ...await importOriginal<typeof import('node:os')>(),
  homedir: () => environment.home, platform: () => 'win32',
}));

let now: number;
let sessions: string;
let hook: string;
let rollout: string;
const monitors: CodexMonitor[] = [];
beforeEach(async () => {
  environment.home = await mkdtemp(join(tmpdir(), 'codex-desktop-'));
  sessions = join(environment.home, '.codex', 'sessions');
  hook = join(environment.home, 'hook.jsonl');
  rollout = join(sessions, 'rollout.jsonl');
  await mkdir(sessions, { recursive: true });
  now = Date.parse('2026-12-27T04:00:00Z');
  vi.spyOn(Date, 'now').mockImplementation(() => now);
});
afterEach(async () => {
  for (const m of monitors.splice(0)) await m.stop();
  vi.restoreAllMocks();
  await rm(environment.home, { recursive: true, force: true });
});
const event = (type: string, at: number, error?: string) => JSON.stringify({
  timestamp: new Date(at).toISOString(), type: 'event_msg', payload: { type, turn_id: 'turn', error },
}) + '\n';

async function start(desktop = true, sessionsDir = sessions) {
  const config = { type: 'codex' as const, sessionsDir, approvalEventsFile: hook, intervalMs: 60000 };
  const task: TaskConfig = { id: 'codex', name: 'Codex', enabled: true, monitor: config,
    jump: desktop ? { terminal: { type: 'windowProcess', processNames: ['ChatGPT.exe'] } } : undefined };
  const store = new TaskStore([task]);
  if (desktop) store.apply(task.id, { processPresent: true }, { isSystemEvent: true });
  const statuses: string[] = [];
  const monitor = new CodexMonitor({
    task, rules: compileRules([]), logger: NOOP_LOGGER,
    timeouts: { startTimeoutMs: 1000, staleTimeoutMs: 30000, waitingTimeoutMs: 60000 },
    ackedCompletionAt: () => store.getTask(task.id)?.ackedCompletionAt ?? 0,
    sink: (id, ev) => {
      if (ev.kind === 'status') {
        statuses.push(ev.status);
        store.apply(id, { ...ev, isSignal: true });
      }
    },
  }, config);
  monitors.push(monitor);
  await monitor.start();
  return { monitor, store, statuses, current: () => store.getTask(task.id)! };
}

describe('Work 模式', () => {
  async function files() {
    const base = join(environment.home, 'AppData', 'Local', 'Packages', 'OpenAI.Codex_2p2nqsd0c76g0',
      'LocalCache', 'Local', 'Codex', 'Logs', '2026', '12', '27');
    const sandbox = join(environment.home, '.codex', '.sandbox');
    await mkdir(base, { recursive: true });
    await mkdir(sandbox, { recursive: true });
    return {
      log: join(base, 'codex-desktop-test-17016-t5-i1-000000-0.log'),
      commands: join(sandbox, 'sandbox.2026-12-27.log'),
    };
  }
  const snapshot = (id: string, status: string, at = now) =>
    `${new Date(at).toISOString()} info [electron-message-handler] chatgpt_conversation_refetch_completed asyncStatus=null conversationId=${id} currentNodeApplied=true reason=explicit_update statusAfter=${status} statusBefore=idle\n`;
  const command = (phase: string, at = now) => {
    const time = new Date(at);
    const stamp = new Date(at - time.getTimezoneOffset() * 60000).toISOString().slice(0, -1).replace('T', ' ');
    return `[${stamp} codex.exe] MXC pid=1024 phase=${phase} duration=20\n`;
  };

  it('只用已应用的活跃快照，跨会话分别收回，空闲不冒充成功', async () => {
    const { log } = await files();
    const f = await start();
    const active = snapshot('a', 'active-tpp-turn');
    await writeFile(log, 'noise ' + active + active.replace('Applied=true', 'Applied=false') +
      snapshot('b', 'active-tpp-turn', now - 301000) + snapshot('c', 'active-tpp-turn', now + 60000) + active.trimEnd());
    await f.monitor.pollOnce();
    expect(f.current().status).toBe('idle');
    await appendFile(log, '\n' + snapshot('b', 'active-tpp-turn'));
    await f.monitor.pollOnce();
    expect(f.current().status).toBe('running');
    now += 1000;
    await appendFile(log, snapshot('b', 'idle'));
    await f.monitor.pollOnce();
    expect(f.current().status).toBe('running');
    await appendFile(log, snapshot('a', 'idle'));
    await f.monitor.pollOnce();
    expect(f.current().status).toBe('idle');
    expect(f.statuses).not.toContain('success');
  });

  it('命令执行、返回与时效，停止后不发事件', async () => {
    const { commands } = await files();
    await writeFile(commands, command('prepare_request') + command('wait', now - 320000));
    const f = await start();
    expect(f.current().status).toBe('idle');
    await appendFile(commands, command('wait'));
    await f.monitor.pollOnce();
    expect(f.current().status).toBe('running');
    now += 35000;
    await f.monitor.pollOnce();
    expect(f.current().status).toBe('running');
    await appendFile(commands, command('finished'));
    await f.monitor.pollOnce();
    expect(f.current().status).toBe('running');
    now += 31000;
    await f.monitor.pollOnce();
    expect(f.current().status).toBe('idle');
    const before = f.statuses.length;
    const pending = f.monitor.pollOnce();
    await f.monitor.stop();
    await pending;
    expect(f.statuses).toHaveLength(before);
  });

  it('不依赖已有 rollout 目录；截断、超时、缺失均退灰', async () => {
    const { log } = await files();
    await rm(sessions, { recursive: true });
    await writeFile(log, snapshot('a', 'active-tpp-turn'));
    const f = await start();
    expect(f.current().status).toBe('running');
    await writeFile(log, '');
    await f.monitor.pollOnce();
    expect(f.current().status).toBe('idle');
    await appendFile(log, snapshot('a', 'active-tpp-turn'));
    await f.monitor.pollOnce();
    expect(f.current().status).toBe('running');
    now += 301000;
    await f.monitor.pollOnce();
    expect(f.current().status).toBe('idle');
    await rm(log);
    await f.monitor.pollOnce();
    expect(f.current().status).toBe('idle');
  });

  it('自定义源和 CLI 不采集桌面；命令不能重亮已确认的绿灯', async () => {
    const { commands } = await files();
    await writeFile(commands, command('wait'));
    const custom = join(environment.home, 'custom');
    await mkdir(custom);
    expect((await start(true, custom)).current().status).toBe('idle');
    expect((await start(false)).current().status).toBe('unknown');
    const f = await start();
    expect(f.current().status).toBe('running');
    now += 1000;
    await writeFile(rollout, event('task_started', now - 500) + event('task_complete', now));
    await f.monitor.pollOnce();
    expect(f.current().status).toBe('success');
    f.store.markRead('codex');
    await f.monitor.pollOnce();
    expect(f.current().status).toBe('idle');
    now += 1000;
    await appendFile(commands, command('wait'));
    await f.monitor.pollOnce();
    expect(f.current().status).toBe('running');
    await appendFile(rollout, event('task_started', now) + event('task_complete', now, 'error'));
    await f.monitor.pollOnce();
    expect(f.current().status).toBe('failed');
  });
});

describe('已启动的桌面保留灰灯', () => {
  it('空会话、历史错误和首次分块读取审批文件都可见', async () => {
    await writeFile(hook, ' '.repeat(530000) + '\n');
    const f = await start();
    expect.soft(f.current().status).toBe('idle');
    await f.monitor.pollOnce();
    expect.soft(isTaskVisible(f.current())).toBe(true);
    await writeFile(rollout, event('task_started', now - 10000) + event('task_complete', now - 5000, 'error'));
    await f.monitor.pollOnce();
    expect(f.current()).toMatchObject({ status: 'idle', processPresent: true, unread: false });
    expect(f.statuses).not.toContain('success');
  });
  it('CLI 与真实异常不改', async () => {
    expect((await start(false)).current().status).toBe('unknown');
    const f = await start();
    now += 1000;
    await writeFile(rollout, event('task_started', now));
    await f.monitor.pollOnce();
    expect(f.current().status).toBe('running');
    now += 301000;
    await f.monitor.pollOnce();
    expect(f.current().status).toBe('unknown');
    await appendFile(rollout, event('task_complete', now, 'error'));
    await f.monitor.pollOnce();
    expect(f.current().status).toBe('failed');
  });
});
