// [local] 오래된 기록 자동 정리.
// 대시보드가 쓰는 것은 최근 기록(지금 작업)과 지난 작업들의 걸린 시간(예상 시간 계산용) 정도라,
// 일정 기간이 지난 이벤트는 지운다. 기본 14일, 환경변수 AMC_KEEP_DAYS로 바꿀 수 있음 (0 이하면 정리 안 함).
import { getDb } from './database.js';

const DEFAULT_KEEP_DAYS = 14;
const EVERY_MS = 6 * 3600_000;

export function keepDays(): number {
  const v = Number(process.env['AMC_KEEP_DAYS']);
  return Number.isFinite(v) && process.env['AMC_KEEP_DAYS'] !== undefined && process.env['AMC_KEEP_DAYS'] !== '' ? v : DEFAULT_KEEP_DAYS;
}

/** keep일보다 오래된 이벤트와 거기 딸린 기록, 이벤트가 하나도 남지 않은 세션·에이전트를 지운다. 지운 이벤트 수를 돌려줌 */
export function pruneOldEvents(days = keepDays()): number {
  if (!(days > 0)) return 0;
  const db = getDb();
  const cutoff = new Date(Date.now() - days * 86400_000).toISOString();
  const run = db.transaction(() => {
    const old = `SELECT event_id FROM events WHERE timestamp < @cutoff`;
    for (const t of ['file_activity', 'token_usage', 'messages']) {
      db.prepare(`DELETE FROM ${t} WHERE event_id IN (${old})`).run({ cutoff });
    }
    const n = db.prepare(`DELETE FROM events WHERE timestamp < @cutoff`).run({ cutoff }).changes;
    db.prepare(`DELETE FROM agents WHERE session_id NOT IN (SELECT DISTINCT session_id FROM events)`).run();
    db.prepare(`DELETE FROM sessions WHERE id NOT IN (SELECT DISTINCT session_id FROM events)`).run();
    return n;
  });
  const n = run();
  if (n > 0) {
    try { db.pragma('wal_checkpoint(TRUNCATE)'); } catch { /* ignore */ }
  }
  return n;
}

/** 시작할 때 한 번, 이후 6시간마다 정리 */
export function startRetention(log: (msg: string) => void): () => void {
  const tick = () => {
    try {
      const n = pruneOldEvents();
      if (n > 0) log(`retention: removed ${n} events older than ${keepDays()} days`);
    } catch (err) {
      log(`retention failed: ${(err as Error).message}`);
    }
  };
  tick();
  const t = setInterval(tick, EVERY_MS);
  t.unref?.();
  return () => clearInterval(t);
}
