// [local] "누가 누구와 이야기했나": 이벤트에서 팀원 사이의 대화(지시·메시지·보고)를 뽑는다.
//  - 지시: 총괄이 Agent 도구로 팀원을 불러 일을 맡김
//  - 메시지: SendMessage 도구 (팀원끼리 직접 주고받은 것 포함)
//  - 보고: 서브에이전트가 일을 마치고 결과를 돌려줌
import type { CanonicalEvent } from '@amc/shared';
import { parseAssign } from './describe';
import { L } from './i18n';

export type TalkKind = 'assign' | 'message' | 'report';
export interface Talk { from: string; to: string; at: number; kind: TalkKind; text: string }

const LEAD_NAMES = new Set(['main', 'team-lead', 'lead', 'orchestrator', 'leader']);
const ts = (e: CanonicalEvent) => new Date(e.timestamp).getTime();
const pl = (e: CanonicalEvent) => (e.payload ?? {}) as Record<string, unknown>;
const clip = (s: string, n = 70) => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n) + '…' : t; };

export function extractTalks(events: CanonicalEvent[], names: Map<string, string>): Talk[] {
  const sorted = [...events].sort((a, b) => ts(a) - ts(b));

  // 이름 → [등록 시각, id] (같은 이름으로 여러 번 불린 경우 시각으로 고름)
  const regs = new Map<string, { at: number; id: string }[]>();
  for (const e of sorted) {
    if (e.event_type !== 'agent_registered' || !e.agent_id) continue;
    const n = names.get(e.agent_id) ?? e.agent_id;
    const list = regs.get(n) ?? []; list.push({ at: ts(e), id: e.agent_id }); regs.set(n, list);
  }
  /** 보낸 시각 기준으로 그 이름의 팀원을 찾음. spawn=true면 그 뒤에 새로 등록된 팀원(지시로 불려 나온 사람) */
  const resolve = (name: string, at: number, spawn = false): string | null => {
    const n = name.trim();
    if (!n) return null;
    if (LEAD_NAMES.has(n.toLowerCase())) return 'main';
    if (names.has(n)) return n;                       // 이미 id
    const list = regs.get(n);
    if (!list?.length) return null;
    if (spawn) { const next = list.find(r => r.at >= at - 2000 && r.at <= at + 120_000); if (next) return next.id; }
    const before = list.filter(r => r.at <= at + 2000);
    return (before[before.length - 1] ?? list[0]).id;
  };

  const talks: Talk[] = [];
  for (const e of sorted) {
    const from = e.agent_id ?? 'main';
    const p = pl(e);
    const at = ts(e);
    if (e.event_type === 'tool_called') {
      const a = (p.arguments ?? {}) as Record<string, unknown>;
      if (p.tool_name === 'SendMessage') {
        const to = resolve(String(a.to ?? a.recipient ?? ''), at);
        if (to && to !== from) talks.push({ from, to, at, kind: 'message', text: clip(String(a.summary ?? a.message ?? '')) });
      } else if (p.tool_name === 'Agent' || p.tool_name === 'Task') {
        const target = String(a.name ?? a.subagent_type ?? '');
        const to = resolve(target, at, true);
        const prompt = String(a.prompt ?? '');
        // 문구는 읽을 때 만든다(언어를 바꿔도 따라가도록)
        if (to && to !== from) talks.push({ from, to, at, kind: 'assign', get text() { return clip(parseAssign(prompt)?.workKo ?? String(a.description ?? L('일 맡김', 'Assigned work'))); } });
      }
    } else if (e.event_type === 'agent_completed' && from !== 'main') {
      const failed = p.success === false;
      talks.push({ from, to: 'main', at, kind: 'report', get text() { return failed ? L('실패로 끝남', 'Ended in failure') : L('결과 보고', 'Reported results'); } });
    }
  }
  return talks;
}
