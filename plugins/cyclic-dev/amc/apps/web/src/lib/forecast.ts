// [local] 지난 작업 기록으로 "지금 작업이 언제쯤 끝날지"와 "내 승인 때문에 멈춘 시간"을 어림한다.
import type { CanonicalEvent } from '@amc/shared';
import { STAGES, parseAssign, type Stage } from './describe';
import { L } from './i18n';

type FlowStage = Exclude<Stage, 'policy'>;
const FLOW: FlowStage[] = STAGES.map(s => s.key as FlowStage);

/** 기록이 없을 때 쓰는 단계별 기본 시간(분) */
const DEFAULT_MIN: Record<FlowStage, number> = { plan: 6, design: 5, dev: 12, review: 5, qc: 6 };

export interface Segment { stage: FlowStage; start: number; end: number | null; rework: boolean }
export interface TaskLine { session: string; task: string; segs: Segment[] }

const ts = (e: CanonicalEvent) => new Date(e.timestamp).getTime();
const pl = (e: CanonicalEvent) => (e.payload ?? {}) as Record<string, unknown>;
const isNotice = (c: string) => /needs your (permission|attention)|waiting for your input/i.test(c);

/** 총괄의 [ASSIGN] 지시를 작업(TASK)별 단계 구간으로 묶음. 같은 단계 지시가 이어지면(병렬 개발 등) 한 구간 */
export function taskLines(events: CanonicalEvent[]): TaskLine[] {
  const sorted = [...events].sort((a, b) => ts(a) - ts(b));
  const lines: TaskLine[] = [];
  const open = new Map<string, TaskLine>();        // session → 진행 중인 마지막 작업
  for (const e of sorted) {
    if (e.event_type !== 'agent_message_sent') continue;
    const a = parseAssign(String(pl(e).content ?? ''));
    if (!a || !a.stage || a.stage === 'policy') continue;
    const t = ts(e), key = e.session_id;
    let line = open.get(key);
    if (!line || line.task !== a.task) {
      if (line) closeLast(line, t);
      line = { session: key, task: a.task || L('작업', 'Task'), segs: [] };
      lines.push(line); open.set(key, line);
    }
    const last = line.segs[line.segs.length - 1];
    if (last && last.stage === a.stage && last.rework === a.rework) continue;
    if (last) last.end = t;
    line.segs.push({ stage: a.stage as FlowStage, start: t, end: null, rework: a.rework });
  }
  return lines;
}
function closeLast(line: TaskLine, t: number) {
  const last = line.segs[line.segs.length - 1];
  if (last && last.end == null) last.end = t;
}

const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b), m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export interface History {
  tasks: number;                                 // 참고한 지난 작업 수
  stageMs: Record<FlowStage, number>;            // 단계별 보통 걸린 시간
  fromHistory: Record<FlowStage, boolean>;       // 기록에서 나온 값인지
  appear: Record<FlowStage, number>;             // 그 단계를 거친 작업 비율(0~1)
  reworkRate: number;                            // 반려가 나온 작업 비율
  reworkMs: number;                              // 반려 한 번에 더 걸린 시간
}

export function buildHistory(lines: TaskLine[], exclude?: { session: string; task: string }): History {
  const done = lines.filter(l => !(exclude && l.session === exclude.session && l.task === exclude.task) && l.segs.length > 0);
  const dur: Record<FlowStage, number[]> = { plan: [], design: [], dev: [], review: [], qc: [] };
  const seen: Record<FlowStage, number> = { plan: 0, design: 0, dev: 0, review: 0, qc: 0 };
  const rw: number[] = []; let rwTasks = 0;
  for (const l of done) {
    const stages = new Set(l.segs.map(s => s.stage));
    stages.forEach(s => seen[s]++);
    let r = 0;
    for (const s of l.segs) {
      if (s.end == null) continue;
      const d = s.end - s.start;
      if (d <= 0 || d > 3 * 3600_000) continue;   // 하룻밤 방치 같은 이상치 제외
      if (s.rework) r += d; else dur[s.stage].push(d);
    }
    if (l.segs.some(s => s.rework)) { rwTasks++; if (r > 0) rw.push(r); }
  }
  const n = done.length;
  const stageMs = {} as Record<FlowStage, number>, fromHistory = {} as Record<FlowStage, boolean>, appear = {} as Record<FlowStage, number>;
  for (const k of FLOW) {
    const m = median(dur[k]);
    stageMs[k] = m ?? DEFAULT_MIN[k] * 60_000;
    fromHistory[k] = m != null;
    appear[k] = n ? seen[k] / n : (k === 'design' ? 0 : 1);
  }
  return { tasks: n, stageMs, fromHistory, appear, reworkRate: n ? rwTasks / n : 0.3, reworkMs: Math.max(median(rw) ?? 0, (stageMs.dev + stageMs.qc) / 2) };
}

export interface Forecast {
  task: string;
  stage: FlowStage;
  stageElapsed: number;     // 지금 단계에서 보낸 시간
  totalElapsed: number;     // 작업 시작부터
  remaining: number;        // 남은 시간(어림)
  overdue: boolean;         // 지금 단계가 보통보다 오래 걸리는 중
  steps: { stage: FlowStage; ms: number; state: 'done' | 'cur' | 'next' }[];
  reworkRate: number;
  reworkMs: number;
  basis: number;            // 참고한 지난 작업 수
  waitMs: number;           // 이번 작업에서 내 승인·답을 기다린 시간
  waiting: boolean;         // 지금 기다리는 중
  silentMs: number;         // 마지막 활동 뒤로 지난 시간
  lastSubAt: number;        // 팀원(총괄 제외)의 마지막 활동 시각
  taskWaitMs: number;       // 작업 구간(시작~팀원 마지막 활동) 안에서 기다린 시간
}

/** 지금 세션의 마지막 작업에 대한 예측 */
export function forecast(events: CanonicalEvent[], hist: History, now: number): Forecast | null {
  const lines = taskLines(events);
  const cur = lines[lines.length - 1];
  if (!cur || !cur.segs.length) return null;
  const last = cur.segs[cur.segs.length - 1];
  const start = cur.segs[0].start;
  const stageElapsed = now - last.start;
  const typical = last.rework ? hist.reworkMs : hist.stageMs[last.stage];
  const leftHere = Math.max(typical - stageElapsed, Math.min(typical * 0.15, 2 * 60_000));
  const idx = FLOW.indexOf(last.stage);
  const reached = new Set(cur.segs.map(s => s.stage));
  const next = FLOW.slice(idx + 1).filter(s => hist.appear[s] >= 0.5 || reached.has(s));
  const steps: Forecast['steps'] = [
    ...FLOW.filter(s => reached.has(s) && FLOW.indexOf(s) < idx).map(s => ({ stage: s, ms: sum(cur.segs.filter(x => x.stage === s && x.end).map(x => x.end! - x.start)), state: 'done' as const })),
    { stage: last.stage, ms: typical, state: 'cur' },
    ...next.map(s => ({ stage: s, ms: hist.stageMs[s], state: 'next' as const })),
  ];

  // 내 승인을 기다린 시간: 알림부터 다음 활동(알림이 아닌 이벤트)까지
  const sorted = [...events].sort((a, b) => ts(a) - ts(b)).filter(e => ts(e) >= start);
  let waitMs = 0, taskWaitMs = 0, waitFrom: number | null = null, lastAct = start, lastSubAt = start;
  // 팀원 활동이 20분 넘게 끊기면 거기서 작업이 끝난 것으로 봄 (같은 세션에서 나중에 한 다른 일은 제외)
  for (const e of sorted) {
    if (!e.agent_id || e.agent_id === 'main') continue;
    if (ts(e) - lastSubAt > 20 * 60_000) break;
    lastSubAt = ts(e);
  }
  for (const e of sorted) {
    const notice = e.event_type === 'agent_message_sent' && isNotice(String(pl(e).content ?? ''));
    if (notice) { if (waitFrom == null) waitFrom = ts(e); continue; }
    if (waitFrom != null) {
      waitMs += Math.min(ts(e) - waitFrom, 3600_000);
      if (waitFrom < lastSubAt) taskWaitMs += Math.min(Math.min(ts(e), lastSubAt) - waitFrom, 3600_000);
      waitFrom = null;
    }
    lastAct = ts(e);
  }
  const waiting = waitFrom != null;
  if (waiting) waitMs += now - waitFrom!;

  return {
    task: cur.task, stage: last.stage, stageElapsed, totalElapsed: now - start,
    remaining: leftHere + sum(next.map(s => hist.stageMs[s])),
    overdue: stageElapsed > typical * 1.3,
    steps, reworkRate: hist.reworkRate, reworkMs: hist.reworkMs, basis: hist.tasks,
    waitMs, waiting, silentMs: now - lastAct, lastSubAt, taskWaitMs,
  };
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

export function minKo(ms: number): string {
  const m = Math.round(ms / 60_000);
  if (m < 1) return L('1분 미만', '< 1 min');
  if (m < 60) return L(`${m}분`, `${m} min`);
  return L(`${Math.floor(m / 60)}시간 ${m % 60 ? `${m % 60}분` : ''}`, `${Math.floor(m / 60)} hr ${m % 60 ? `${m % 60} min` : ''}`).trim();
}
