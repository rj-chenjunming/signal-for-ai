/** SPEC-045: optional Windows Work signals. No transcript, command or raw log is retained. */
import { open, readdir } from 'node:fs/promises';
import { homedir, platform } from 'node:os';
import { join, relative } from 'node:path';

const TAIL_BYTES = 64 * 1024;
const MAX_AGE = 300_000;
const COMMAND_GRACE = 30_000;
const desktopPrefix = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z) info \[electron-message-handler\] chatgpt_conversation_refetch_completed /;
const commandPrefix = /^\[(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d\.\d{3}) codex\.exe\] MXC pid=(\d+) phase=(wait|finished)(?: |$)/;

export function workHome(sessionsDir?: string): string | undefined {
  const home = homedir();
  if (platform() !== 'win32' || (sessionsDir && relative(join(home, '.codex', 'sessions'), sessionsDir))) return;
  return home;
}

async function tail(file: string): Promise<string[]> {
  const handle = await open(file, 'r');
  try {
    // Stat the open handle: Windows directory entries can keep the size at zero until close.
    const { size } = await handle.stat();
    const start = Math.max(0, size - TAIL_BYTES);
    const buffer = Buffer.alloc(size - start);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, start);
    const lines = buffer.toString('utf8', 0, bytesRead).split(/\r?\n/);
    return lines.slice(start > 0 ? 1 : 0, -1);
  } finally {
    await handle.close();
  }
}

function days(now: number, local: boolean): string[] {
  const day = (at: number) => {
    const offset = local ? new Date(at).getTimezoneOffset() * 60000 : 0;
    return new Date(at - offset).toISOString().slice(0, 10);
  };
  return [...new Set([day(now), day(now - MAX_AGE)])];
}

async function desktopLogs(home: string, day: string): Promise<string[]> {
  const dir = join(home, 'AppData', 'Local', 'Packages', 'OpenAI.Codex_2p2nqsd0c76g0',
    'LocalCache', 'Local', 'Codex', 'Logs', ...day.split('-'));
  const files = await readdir(dir, { withFileTypes: true });
  return files.filter(f => f.isFile() && /^codex-desktop-[\w-]+\.log$/.test(f.name))
    .sort((a, b) => b.name.slice(-12).localeCompare(a.name.slice(-12)))
    .slice(0, 8).map(f => join(dir, f.name));
}

interface Activity { at: number; active: boolean }
function latest(map: Map<string, Activity>, key: string, at: number, active: boolean): void {
  if (at >= (map.get(key)?.at ?? 0)) map.set(key, { at, active });
}

/** Neither a returned command nor an idle conversation proves the outcome of a turn. */
export async function readWorkActivity(home: string, now: number, freshness: number, after: number): Promise<string | undefined> {
  const sessions = new Map<string, Activity>();
  const commands = new Map<string, Activity>();
  const recent = (at: number) => at > after && at <= now && now - at <= Math.min(MAX_AGE, freshness);
  const paths = await Promise.all(days(now, false).map(day => desktopLogs(home, day).catch(() => [])));
  const sandbox = days(now, true).map(day => join(home, '.codex', '.sandbox', 'sandbox.' + day + '.log'));
  // Rotation, missing optional files or access failure must not break the main rollout reader.
  const read = (path: string) => tail(path).catch(() => []);
  const [logs, jobs] = await Promise.all([
    Promise.all(paths.flat().map(read)), Promise.all(sandbox.map(read)),
  ]);
  for (const line of logs.flat()) {
    const match = desktopPrefix.exec(line);
    if (!match || !line.includes(' currentNodeApplied=true ')) continue;
    const at = Date.parse(match[1]);
    const id = / conversationId=([\w-]{1,128})(?: |$)/.exec(line)?.[1];
    const state = / statusAfter=(active-tpp-turn|idle)(?: |$)/.exec(line)?.[1];
    if (id && id !== 'null' && state && recent(at)) latest(sessions, id, at, state === 'active-tpp-turn');
  }
  if ([...sessions.values()].some(s => s.active)) return 'Codex Work 模式回合执行中';
  for (const line of jobs.flat()) {
    const match = commandPrefix.exec(line);
    if (!match) continue;
    const at = Date.parse(match[1] + 'T' + match[2]);
    if (recent(at)) latest(commands, match[3], at, match[4] === 'wait');
  }
  for (const { at, active } of commands.values()) {
    if (active || now - at <= COMMAND_GRACE) return 'Codex 本机执行器近期有任务活动';
  }
}
