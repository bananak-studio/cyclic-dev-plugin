import { getDb } from '../database.js';

export interface SessionRow {
  id: string;
  started_at: string;
  ended_at: string | null;
  metadata: string | null;
}

export function createSession(
  id: string,
  startedAt: string,
  metadata?: Record<string, unknown>,
): void {
  const db = getDb();
  const stmt = db.prepare(
    'INSERT OR IGNORE INTO sessions (id, started_at, metadata) VALUES (?, ?, ?)',
  );
  stmt.run(id, startedAt, metadata ? JSON.stringify(metadata) : null);
}

export function getSessionById(id: string): SessionRow | undefined {
  const db = getDb();
  const stmt = db.prepare('SELECT * FROM sessions WHERE id = ?');
  return stmt.get(id) as SessionRow | undefined;
}

export function getAllSessions(): SessionRow[] {
  const db = getDb();
  const stmt = db.prepare('SELECT * FROM sessions ORDER BY started_at DESC');
  return stmt.all() as SessionRow[];
}

/** [local] 끝난 것으로 기록된 세션에 이벤트가 다시 들어오면 진행 중으로 되돌린다 (압축·재개 뒤 같은 세션이 이어지는 경우) */
export function reopenSession(id: string): void {
  const db = getDb();
  db.prepare('UPDATE sessions SET ended_at = NULL WHERE id = ? AND ended_at IS NOT NULL').run(id);
}

export function endSession(id: string, endedAt: string): void {
  const db = getDb();
  const stmt = db.prepare('UPDATE sessions SET ended_at = ? WHERE id = ?');
  stmt.run(endedAt, id);
}

export function updateSessionMetadata(
  id: string,
  metadata: Record<string, unknown>,
): void {
  const db = getDb();
  const stmt = db.prepare('UPDATE sessions SET metadata = ? WHERE id = ?');
  stmt.run(JSON.stringify(metadata), id);
}
