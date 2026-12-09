// [local] 이벤트 목록에서 "팀원별 지금 상태"와 "워크플로 진행 단계"를 뽑는다.
import { useEffect, useMemo, useState } from 'react';
import type { CanonicalEvent } from '@amc/shared';
import { useSessionStore } from '@/stores/session-store';
import { L, useLang } from './i18n';
import {
  buildNameMap, describeEvent, describeTool, parseAssign, roleOf,
  type Phrase, type RoleInfo, type Stage, type Status,
} from './describe';

export interface Member {
  id: string;
  name: string;
  role: RoleInfo;
  status: Status;
  now: Phrase | null;      // 마지막으로 한 일
  nowAt: string | null;    // 그 시각
  assignment: string | null; // 맡은 일 (총괄이 보낸 지시)
  toolCalls: number;
  files: string[];
  fails: number;
  lastAt: number;
  rounds?: number;         // 같은 역할로 몇 번 불렸는지
  ended?: boolean;         // 서브에이전트가 종료됨(성공·실패 무관)
}

export interface Progress {
  task: string | null;
  reached: Set<Stage>;      // 한 번이라도 시작한 단계
  current: Stage | null;    // 가장 최근에 맡긴 단계
  reworks: number;          // 반려 후 재작업 횟수
  needsHuman: boolean;
}

function pl(ev: CanonicalEvent) { return (ev.payload ?? {}) as Record<string, unknown>; }

export function analyzeTeam(events: CanonicalEvent[]) {
  const names = buildNameMap(events);
  const members = new Map<string, Member>();
  const pendingAssign = new Map<string, string>(); // 역할 이름 → 지시 (등록 전에 오는 경우)

  const get = (id: string): Member => {
    let m = members.get(id);
    if (!m) {
      const name = names.get(id) ?? id;
      m = { id, name, role: roleOf(name), status: 'working', now: null, nowAt: null, assignment: null,
        toolCalls: 0, files: [], fails: 0, lastAt: 0 };
      members.set(id, m);
    }
    return m;
  };

  const progress: Progress = { task: null, reached: new Set(), current: null, reworks: 0, needsHuman: false };
  let lastNoticeIdx = -1;
  let taskStartTs = 0;   // [local] 지금 작업(TASK)의 첫 지시 시각
  let lastMainActIdx = -1;

  events.forEach((ev, idx) => {
    const id = ev.agent_id ?? 'main';
    const p = pl(ev);
    const ts = new Date(ev.timestamp).getTime();

    switch (ev.event_type) {
      case 'agent_registered': {
        const m = get(id);
        m.name = String(p.name ?? m.name);
        m.role = roleOf(m.name);
        m.status = 'working';
        const a = pendingAssign.get(m.name);
        if (a) { m.assignment = a; pendingAssign.delete(m.name); }
        break;
      }
      case 'tool_called': {
        const m = get(id);
        m.toolCalls++;
        // 자동 점검(hook)이나 도구 꺼내기는 "하는 일"로 보여 주지 않음
        const tn = String(p.tool_name ?? '');
        if (tn === 'hook:TeammateIdle') { if (m.status === 'working') m.status = 'idle'; break; }
        m.status = 'working';
        if (!tn.startsWith('hook:') && tn !== 'ToolSearch') {
          m.now = describeTool(p, names);
          m.nowAt = ev.timestamp;
        }
        const args = (p.arguments ?? {}) as Record<string, unknown>;
        const fp = String(args.file_path ?? p.file_path ?? '');
        if (fp && /^(Edit|Write|MultiEdit|NotebookEdit)$/.test(String(p.tool_name))) {
          const f = fp.split(/[/\\]/).pop() ?? fp;
          if (!m.files.includes(f)) m.files.push(f);
        }
        if (id === 'main') lastMainActIdx = idx;
        break;
      }
      case 'tool_result':
        if (p.success === false) get(id).fails++;
        break;
      case 'agent_idle': {
        const m = get(id);
        if (m.status !== 'done' && m.status !== 'blocked') m.status = 'idle';
        break;
      }
      case 'agent_blocked': get(id).status = 'blocked'; break;
      case 'agent_completed': {
        const m = get(id);
        m.status = p.success === false ? 'blocked' : 'done';
        m.ended = true;
        m.now = describeEvent(ev, names);
        m.nowAt = ev.timestamp;
        break;
      }
      case 'agent_message_sent': {
        const content = String(p.content ?? '');
        if (/needs your (permission|attention)|waiting for your input/i.test(content)) {
          lastNoticeIdx = idx;
          break;
        }
        const m = get(id);
        m.now = describeEvent(ev, names);
        m.nowAt = ev.timestamp;
        if (id === 'main') lastMainActIdx = idx;
        const asg = parseAssign(content);
        if (asg) {
          // [local] 작업이 바뀌면 단계·반려 횟수를 새로 셈 (예전에는 세션 안의 모든 작업이 누적됨)
          if (asg.task && asg.task !== progress.task) { progress.reached = new Set(); progress.current = null; progress.reworks = 0; taskStartTs = ts; }
          if (asg.task) progress.task = asg.task;
          if (asg.stage && asg.stage !== 'policy') { progress.reached.add(asg.stage); progress.current = asg.stage; }
          if (asg.rework) progress.reworks++;
          // 받는 팀원의 "맡은 일"
          const target = asg.to || String(p.to_agent_id ?? '');
          const holder = Array.from(members.values()).reverse().find(x => x.name === target);
          if (holder) holder.assignment = asg.workKo;
          else pendingAssign.set(target, asg.workKo);
        }
        break;
      }
    }
    if (ev.agent_id) get(id).lastAt = Math.max(get(id).lastAt, ts);
  });

  // 알림 뒤에 총괄이 아무것도 안 했으면 아직 사용자를 기다리는 중
  progress.needsHuman = lastNoticeIdx >= 0 && lastNoticeIdx > lastMainActIdx;
  if (progress.needsHuman) { const lead = members.get('main'); if (lead && lead.status !== 'done') lead.status = 'waiting'; }

  // 이름 없는 보조 에이전트 중 거의 활동이 없는 것은 숨김.
  // 에이전트마다 카드 하나. 같은 이름으로 여러 번 불렸으면(재작업 등) 이름 뒤에 "(N번째)"를 붙여 구분
  const list: Member[] = [];
  const total = new Map<string, number>();
  for (const m of members.values()) if (!(m.role.key === 'helper' && m.toolCalls < 3)) total.set(m.name, (total.get(m.name) ?? 0) + 1);
  const seen = new Map<string, number>();
  for (const m of members.values()) {           // members는 처음 나타난 순서
    if (m.role.key === 'helper' && m.toolCalls < 3) continue;
    const n = (seen.get(m.name) ?? 0) + 1; seen.set(m.name, n);
    const many = m.role.key !== 'helper' && (total.get(m.name) ?? 1) > 1;
    list.push({ ...m, rounds: n, role: many ? { ...m.role, label: `${m.role.label} ${L(`(${n}번째)`, `(#${n})`)}` } : m.role });
  }
  const order: Record<Status, number> = { waiting: 0, working: 1, blocked: 2, idle: 3, done: 4 };
  list.sort((a, b) => {
    if (a.id === 'main') return -1;
    if (b.id === 'main') return 1;
    return order[a.status] - order[b.status] || b.lastAt - a.lastAt;
  });
  // [local] 세션이 길어지면 팀원 카드가 계속 쌓이므로, 지난 작업에서 일을 마친 팀원은 따로 뺀다.
  //         기준: 지금 작업의 첫 지시 시각과 마지막 활동 2시간 전 중 늦은 쪽
  //         (총괄이 [ASSIGN] 표시를 빠뜨리고 다음 작업으로 넘어가도 쌓이지 않게)
  const lastTs = events.length ? new Date(events[events.length - 1].timestamp).getTime() : 0;
  const cutoff = Math.max(taskStartTs, lastTs - 2 * 3600_000);
  const isPast = (m: Member) => m.id !== 'main' && m.lastAt < cutoff && (m.status === 'done' || m.status === 'idle' || m.status === 'blocked');
  return { members: list.filter(m => !isPast(m)), past: list.filter(isPast), progress, names };
}

// [local] 여러 화면이 각자 useTeam()을 부르므로 같은 이벤트 목록이면 한 번만 계산해 나눠 씀
let cache: { events: CanonicalEvent[] | null; lang: string; result: ReturnType<typeof analyzeTeam> | null } = { events: null, lang: '', result: null };
function analyzeTeamShared(events: CanonicalEvent[], lang: string) {
  if (cache.events !== events || cache.lang !== lang || !cache.result) cache = { events, lang, result: analyzeTeam(events) };
  return cache.result!;
}

export function useTeam() {
  const events = useSessionStore(s => s.events);
  const lang = useLang();
  return useMemo(() => analyzeTeamShared(events, lang), [events, lang]);
}

/** n ms마다 다시 그리게 하는 현재 시각 */
export function useNow(intervalMs = 5000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}
