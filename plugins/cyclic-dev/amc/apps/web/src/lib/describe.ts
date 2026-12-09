// [local] 이벤트를 사람이 읽는 한국어 문장으로 바꾸는 곳.
// 화면의 모든 한국어 표현(역할 이름, 상태, 활동 문장)은 여기 한 곳에서 만든다.
import type { CanonicalEvent } from '@amc/shared';
import { L, N, getLang } from './i18n';

export type Tone = 'info' | 'work' | 'talk' | 'good' | 'warn' | 'bad' | 'muted';

export interface RoleInfo {
  key: string;      // planner, developer ...
  label: string;    // 기획, 개발 A ...
  emoji: string;
  hex: string;      // 대표 색
  soft: string;     // tailwind: 연한 배경 + 글자색
}

const ROLES: { match: RegExp; key: string; label: string; emoji: string; hex: string; soft: string }[] = [
  { match: /^(main|orchestrator|team-?lead|lead)$/i, key: 'lead', get label() { return L('일 나눠 주는 사람', 'The Delegator'); }, emoji: '🧭', hex: '#4f46e5', soft: 'bg-indigo-50 text-indigo-700' },
  { match: /^policy/i, key: 'policy', get label() { return L('정책 노예', 'Policy Grunt'); }, emoji: '⚖️', hex: '#0d9488', soft: 'bg-teal-50 text-teal-700' },
  { match: /^planner/i, key: 'planner', get label() { return L('기획 노예', 'Planning Grunt'); }, emoji: '📋', hex: '#d97706', soft: 'bg-amber-50 text-amber-700' },
  { match: /^architect/i, key: 'architect', get label() { return L('설계 노예', 'Design Grunt'); }, emoji: '📐', hex: '#0284c7', soft: 'bg-sky-50 text-sky-700' },
  { match: /^(developer|dev)/i, key: 'developer', get label() { return L('개발 노예', 'Dev Grunt'); }, emoji: '💻', hex: '#2563eb', soft: 'bg-blue-50 text-blue-700' },
  { match: /^reviewer/i, key: 'reviewer', get label() { return L('검토만 하는 애', 'The Reviewer'); }, emoji: '🔍', hex: '#7c3aed', soft: 'bg-violet-50 text-violet-700' },
  { match: /^(qc|qa)/i, key: 'qc', get label() { return L('디버그만 하는 애', 'The Debugger'); }, emoji: '🧪', hex: '#059669', soft: 'bg-emerald-50 text-emerald-700' },
  { match: /^specialist/i, key: 'specialist', get label() { return L('진짜 전문가', 'Actual Expert'); }, emoji: '🎯', hex: '#db2777', soft: 'bg-pink-50 text-pink-700' },
  { match: /^user$/i, key: 'user', get label() { return L('사용자', 'User'); }, emoji: '🙂', hex: '#475569', soft: 'bg-slate-100 text-slate-700' },
];

const HELPER: RoleInfo = { key: 'helper', get label() { return L('보조 에이전트', 'Helper agent'); }, emoji: '🤖', hex: '#64748b', soft: 'bg-slate-100 text-slate-600' };

/** 에이전트 이름(planner, dev-a, reviewer-3, main …)을 역할 정보로 바꾼다. */
export function roleOf(name: string | undefined | null): RoleInfo {
  const n = (name ?? '').trim();
  if (!n) return HELPER;
  for (const r of ROLES) {
    if (r.match.test(n)) {
      // 같은 역할이 여러 명이면 접미사를 붙인다: dev-a → 개발 A, reviewer-3 → 코드 검토 3
      const suffix = n.replace(/^(developer|dev|reviewer|qc|qa|planner|architect|policy|specialist)[-_]?/i, '');
      const extra = r.key !== 'lead' && r.key !== 'user' && suffix && suffix.toLowerCase() !== n.toLowerCase()
        ? ' ' + suffix.toUpperCase()
        : '';
      return { key: r.key, label: r.label + extra, emoji: r.emoji, hex: r.hex, soft: r.soft };
    }
  }
  // 무작위 ID처럼 보이면 보조 에이전트, 아니면 이름 그대로
  if (/^a?[0-9a-f]{12,}$/i.test(n)) return HELPER;
  return { ...HELPER, label: n };
}

/** agent_id → 이름 맵. agent_registered 이벤트에서 모은다. */
export function buildNameMap(events: CanonicalEvent[]): Map<string, string> {
  const m = new Map<string, string>([['main', 'main']]);
  for (const ev of events) {
    if (ev.event_type === 'agent_registered' && ev.agent_id) {
      const p = (ev.payload ?? {}) as Record<string, unknown>;
      if (typeof p.name === 'string' && p.name) m.set(ev.agent_id, p.name);
    }
  }
  return m;
}

export function whoLabel(agentId: string | null | undefined, names: Map<string, string>): RoleInfo {
  if (!agentId) return roleOf('main');
  return roleOf(names.get(agentId) ?? agentId);
}

// ---------------------------------------------------------------- 상태

export type Status = 'working' | 'idle' | 'done' | 'blocked' | 'waiting';

export const STATUS_KO: Record<Status, { label: string; dot: string; chip: string }> = {
  working: { get label() { return L('작업 중', 'Working'); }, dot: 'bg-blue-500', chip: 'bg-blue-50 text-blue-700 ring-blue-200' },
  waiting: { get label() { return L('승인 대기', 'Awaiting approval'); }, dot: 'bg-amber-500', chip: 'bg-amber-50 text-amber-800 ring-amber-200' },
  idle: { get label() { return L('쉬는 중', 'Idle'); }, dot: 'bg-slate-400', chip: 'bg-slate-100 text-slate-600 ring-slate-200' },
  done: { get label() { return L('완료', 'Done'); }, dot: 'bg-emerald-500', chip: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
  blocked: { get label() { return L('문제 발생', 'Problem'); }, dot: 'bg-rose-500', chip: 'bg-rose-50 text-rose-700 ring-rose-200' },
};

/** simulation-engine의 visualState 문자열을 한국어로 */
export function visualStateKo(s: string): string {
  switch (s) {
    case 'working': return L('작업 중', 'Working');
    case 'thinking': return L('생각 중', 'Thinking');
    case 'blocked': return L('막힘', 'Stuck');
    case 'communicating': return L('대화 중', 'Talking');
    case 'idle': return L('쉬는 중', 'Idle');
    default: return s;
  }
}

export function zoneKo(z: string): string {
  switch (z) {
    case 'coding': return L('야근 공장', 'Overtime Factory');
    case 'testing': return L('버그 사냥터', 'Bug Hunting Ground');
    case 'planning': return L('회의만 하는 방', 'Endless Meeting Room');
    case 'review': return L('트집 잡는 방', 'Nitpick Room');
    case 'idle': return L('땡땡이 라운지', 'Slacker Lounge');
    default: return z;
  }
}

// ---------------------------------------------------------------- 작업 지시([ASSIGN]) 해석

export type Stage = 'policy' | 'plan' | 'design' | 'dev' | 'review' | 'qc';

export const STAGES: { key: Stage; label: string; emoji: string }[] = [
  { key: 'plan', get label() { return L('계획', 'Plan'); }, emoji: '📋' },
  { key: 'design', get label() { return L('설계', 'Design'); }, emoji: '📐' },
  { key: 'dev', get label() { return L('개발', 'Build'); }, emoji: '💻' },
  { key: 'review', get label() { return L('코드 검토', 'Code review'); }, emoji: '🔍' },
  { key: 'qc', get label() { return L('품질 검증', 'QC'); }, emoji: '🧪' },
];

export interface Assign {
  task: string;
  work: string;
  to: string;
  stage: Stage | null;
  workKo: string;
  rework: boolean;
}

export function parseAssign(content: string): Assign | null {
  const m = content.match(/\[ASSIGN\]([^\n]*)/);
  if (!m) return null;
  const kv = new Map<string, string>();
  for (const part of m[1].trim().split(/\s+/)) {
    const i = part.indexOf('=');
    if (i > 0) kv.set(part.slice(0, i).toUpperCase(), part.slice(i + 1));
  }
  const work = kv.get('WORK') ?? '';
  const to = kv.get('TO') ?? '';
  const { stage, workKo, rework } = workToKo(work, to);
  return { task: kv.get('TASK') ?? '', work, to, stage, workKo, rework };
}

function workToKo(work: string, to: string): { stage: Stage | null; workKo: string; rework: boolean } {
  const w = work.toUpperCase();
  if (w === 'PLAN') return { stage: 'plan', workKo: L('계획 세우기', 'Make a plan'), rework: false };
  if (w === 'DESIGN') return { stage: 'design', workKo: L('설계하기', 'Design it'), rework: false };
  if (w === 'POLICY') return { stage: 'policy', workKo: L('규칙·기준 정하기', 'Set rules and standards'), rework: false };
  if (w === 'REVIEW') return { stage: 'review', workKo: L('코드 검토', 'Code review'), rework: false };
  if (w === 'RE-REVIEW') return { stage: 'review', workKo: L('고친 코드 다시 검토', 'Re-review the fixes'), rework: true };
  if (w === 'QC') return { stage: 'qc', workKo: L('품질 검증', 'Quality check'), rework: false };
  if (w === 'RE-QC') return { stage: 'qc', workKo: L('고친 뒤 다시 검증', 'Re-check after fixes'), rework: true };
  if (/^REJ-/.test(w)) return { stage: 'dev', workKo: L(`반려된 문제 고치기 (${work})`, `Fix rejected issue (${work})`), rework: true };
  if (w === 'DEV') return { stage: 'dev', workKo: L('구현하기', 'Implement'), rework: false };   // [local] 전달 hook이 자동으로 붙인 표시
  if (/^T-\d+/.test(w)) return { stage: 'dev', workKo: L(`구현하기 (${work})`, `Implement (${work})`), rework: false };
  // WORK 코드가 없으면 받는 역할로 짐작
  const r = roleOf(to).key;
  const byRole: Record<string, Stage> = { planner: 'plan', architect: 'design', developer: 'dev', reviewer: 'review', qc: 'qc', policy: 'policy' };
  return { stage: byRole[r] ?? null, workKo: work || L('작업', 'Task'), rework: false };
}

// ---------------------------------------------------------------- 도구 호출 → 문장

function baseName(p: unknown): string {
  if (typeof p !== 'string' || !p) return '';
  return p.split(/[/\\]/).filter(Boolean).pop() ?? p;
}

function clip(s: string, n: number): string {
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n - 1) + '…' : t;
}

/** 받침 여부에 따라 조사 선택: josa('개발', '이', '가') */
export function josa(word: string, withBatchim: string, without: string): string {
  const ch = word.trim().slice(-1);
  const code = ch.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) return ((code - 0xac00) % 28) ? withBatchim : without;
  if (/[0-9]/.test(ch)) return '013678'.includes(ch) ? withBatchim : without;
  if (/[lmnr]/i.test(ch)) return withBatchim;
  return without;
}

export interface Phrase { icon: string; text: string; tone: Tone }

export function describeTool(payload: Record<string, unknown>, names?: Map<string, string>): Phrase {
  const tool = String(payload.tool_name ?? '');
  const a = (payload.arguments ?? {}) as Record<string, unknown>;
  const file = baseName(a.file_path ?? a.notebook_path ?? payload.file_path ?? a.path);
  const desc = typeof a.description === 'string' ? a.description : '';

  switch (tool) {
    case 'Read': return { icon: '📖', text: file ? L(`${file} 읽어 보기`, `Reading ${file}`) : L('파일 읽어 보기', 'Reading a file'), tone: 'work' };
    case 'Write': return { icon: '📝', text: file ? L(`${file} 새로 작성`, `Writing ${file}`) : L('파일 작성', 'Writing a file'), tone: 'work' };
    case 'Edit':
    case 'MultiEdit':
    case 'NotebookEdit': return { icon: '✏️', text: file ? L(`${file} 고치기`, `Editing ${file}`) : L('파일 고치기', 'Editing a file'), tone: 'work' };
    case 'Bash':
    case 'PowerShell': {
      if (desc) return { icon: '⚡', text: clip(desc, 60), tone: 'work' };
      const cmd = typeof a.command === 'string' ? a.command : '';
      if (/\b(test|vitest|jest|pytest|npm (run )?test)\b/i.test(cmd)) return { icon: '🧪', text: L('테스트 돌리기', 'Running tests'), tone: 'work' };
      if (/\bgit\b/.test(cmd)) return { icon: '🌿', text: L('git 작업', 'Git work'), tone: 'work' };
      return { icon: '⚡', text: cmd ? L(`명령 실행: ${clip(cmd, 40)}`, `Running: ${clip(cmd, 40)}`) : L('명령 실행', 'Running a command'), tone: 'work' };
    }
    case 'Grep': return { icon: '🔎', text: a.pattern ? L(`‘${clip(String(a.pattern), 24)}’ 찾아보기`, `Searching for ‘${clip(String(a.pattern), 24)}’`) : L('코드에서 찾아보기', 'Searching the code'), tone: 'work' };
    case 'Glob': return { icon: '🗂️', text: a.pattern ? L(`파일 목록 찾기 (${clip(String(a.pattern), 24)})`, `Finding files (${clip(String(a.pattern), 24)})`) : L('파일 목록 찾기', 'Finding files'), tone: 'work' };
    case 'Agent':
    case 'Task': {
      const target = String(a.subagent_type ?? a.name ?? '');
      const who = target ? roleOf(target).label : L('팀원', 'a teammate');
      return { icon: '📨', text: L(`${who}에게 일 맡기기`, `Assigning work to ${who}`) + (desc ? ` · ${clip(desc, 40)}` : ''), tone: 'talk' };
    }
    case 'SendMessage': {
      const to = String(a.to ?? a.recipient ?? '');
      const who = to ? roleOf(names?.get(to) ?? to).label : L('팀원', 'a teammate');
      return { icon: '💬', text: L(`${who}에게 메시지 보내기`, `Messaging ${who}`), tone: 'talk' };
    }
    case 'TaskStop': return { icon: '⏹️', text: L('진행 중인 일 멈추기', 'Stopping a running task'), tone: 'warn' };
    case 'SubagentHandback': return { icon: '📥', text: L('팀원 결과 넘겨받기', 'Receiving a teammate’s results'), tone: 'talk' };
    case 'ToolSearch': return { icon: '🧰', text: L('필요한 도구 꺼내기', 'Fetching tools'), tone: 'muted' };
    case 'WebFetch': return { icon: '🌐', text: L('웹 페이지 확인', 'Checking a web page'), tone: 'work' };
    case 'WebSearch': return { icon: '🌐', text: L('웹 검색', 'Web search'), tone: 'work' };
    case 'Skill': return { icon: '📚', text: L('작업 절차 불러오기', 'Loading a procedure') + (a.skill ? ` (${a.skill})` : ''), tone: 'work' };
    case 'TodoWrite': return { icon: '✅', text: L('할 일 목록 정리', 'Updating the to-do list'), tone: 'work' };
    case 'Workflow': return { icon: '🔁', text: L('자동 작업 흐름 실행', 'Running a workflow'), tone: 'work' };
    case 'StructuredOutput': return { icon: '📦', text: L('결과 정리해서 제출', 'Submitting results'), tone: 'good' };
    case 'AskUserQuestion': return { icon: '🙋', text: L('사용자에게 질문', 'Asking the user'), tone: 'warn' };
    case 'hook:TeammateIdle': return { icon: '⏳', text: L('팀원이 쉬는지 확인', 'Checking if a teammate is idle'), tone: 'muted' };
  }
  if (tool.startsWith('mcp__')) {
    const parts = tool.split('__');
    if (/update_plan/.test(tool)) return { icon: '✅', text: L('할 일 목록 정리', 'Updating the to-do list'), tone: 'work' };
    return { icon: '🔌', text: L(`외부 도구 사용 (${parts[parts.length - 1]})`, `External tool (${parts[parts.length - 1]})`), tone: 'work' };
  }
  if (tool.startsWith('hook:')) return { icon: '⏳', text: L('자동 점검', 'Automatic check'), tone: 'muted' };
  return { icon: '🔧', text: tool ? L(`${tool} 사용`, `Using ${tool}`) : L('도구 사용', 'Using a tool'), tone: 'work' };
}

// ---------------------------------------------------------------- 메시지 → 문장

const NOTICE_KO: [RegExp, string, string][] = [
  [/needs your permission/i, '사용자 승인을 기다리는 중', 'Waiting for user approval'],
  [/waiting for your input/i, '사용자 답변을 기다리는 중', 'Waiting for user input'],
  [/needs your attention/i, '사용자 확인이 필요함', 'Needs user attention'],
];

export function describeMessage(p: Record<string, unknown>, fromId: string | null | undefined, names: Map<string, string>): Phrase {
  const content = String(p.content ?? '');
  const toRaw = String(p.to_agent_id ?? '');
  for (const [re, ko, en] of NOTICE_KO) if (re.test(content)) return { icon: '🙋', text: L(ko, en), tone: 'warn' };

  const to = toRaw === 'user' ? roleOf('user') : roleOf(names.get(toRaw) ?? toRaw);
  const asg = parseAssign(content);
  if (asg) {
    const target = asg.to ? roleOf(asg.to) : to;
    return {
      icon: asg.rework ? '🔁' : '📨',
      text: L(`${target.label}에게 ‘${asg.workKo}’ 맡김`, `Assigned ‘${asg.workKo}’ to ${target.label}`) + (asg.task ? ` · ${asg.task}` : ''),
      tone: asg.rework ? 'warn' : 'talk',
    };
  }
  if (/\[REJECT\]|반려/.test(content)) return { icon: '↩️', text: L('반려: ', 'Rejected: ') + clip(content.replace(/\[REJECT\]/, ''), 60), tone: 'bad' };
  if (/\[(DONE|REPORT|RESULT)\]|승인|통과|APPROVE/i.test(content) && content.length < 400) {
    return { icon: '📣', text: L(`${to.label}에게 보고: `, `Report to ${to.label}: `) + clip(content, 60), tone: 'good' };
  }
  const tm = content.match(/^(T-\d+)\s+(\S+)\s+단계 수행/);
  if (tm) return { icon: '📨', text: L(`${roleOf(tm[2]).label}에게 ${tm[1]} 맡김`, `Assigned ${tm[1]} to ${roleOf(tm[2]).label}`), tone: 'talk' };
  return { icon: '💬', text: L(`${to.label}에게: `, `To ${to.label}: `) + clip(content, 60), tone: 'talk' };
}

// ---------------------------------------------------------------- 이벤트 → 문장

const EVENT_TEXT: Record<string, [string, string]> = {
  session_started: ['세션 시작', 'Session started'],
  session_ended: ['세션 종료', 'Session ended'],
  agent_registered: ['팀원 합류', 'Teammate joined'],
  agent_started: ['작업 시작', 'Work started'],
  agent_idle: ['쉬는 중', 'Idle'],
  agent_blocked: ['막힘', 'Stuck'],
  agent_completed: ['작업 종료', 'Work ended'],
  tool_called: ['도구 사용', 'Tool call'],
  tool_result: ['도구 결과', 'Tool result'],
  file_opened: ['파일 열람', 'File opened'],
  file_edited: ['파일 수정', 'File edited'],
  agent_message_sent: ['메시지', 'Message'],
  task_assigned: ['일 배정', 'Task assigned'],
  task_completed: ['일 완료', 'Task completed'],
};

/** 이벤트 종류 이름. 읽을 때마다 지금 언어로 바뀐다(getter). 없는 키는 undefined */
export const EVENT_KO: Record<string, string> = Object.defineProperties(
  {} as Record<string, string>,
  Object.fromEntries(Object.entries(EVENT_TEXT).map(([k, [ko, en]]) =>
    [k, { get: () => L(ko, en), enumerable: true }])),
);

export function describeEvent(ev: CanonicalEvent, names: Map<string, string>): Phrase | null {
  const p = (ev.payload ?? {}) as Record<string, unknown>;
  switch (ev.event_type) {
    case 'session_started': {
      const meta = (p.metadata ?? {}) as Record<string, unknown>;
      const src = String(meta.source ?? '');
      const how = src === 'compact' ? L('대화를 정리하고 이어서 시작', 'Resumed after compacting the chat') : src === 'resume' ? L('이전 작업을 이어서 시작', 'Resumed previous work') : src === 'clear' ? L('새 대화로 시작', 'Started a fresh chat') : L('작업 세션 시작', 'Session started');
      return { icon: '🚀', text: how, tone: 'info' };
    }
    case 'session_ended': return { icon: '🏁', text: L('작업 세션 종료', 'Session ended'), tone: 'muted' };
    case 'agent_registered': {
      const r = roleOf(String(p.name ?? ev.agent_id ?? ''));
      return { icon: '🙋', text: L(`${r.label} 출근`, `${r.label} clocked in`), tone: 'info' };
    }
    case 'agent_completed':
      return p.success === false
        ? { icon: '⚠️', text: L('일을 끝내지 못하고 멈춤', 'Stopped without finishing'), tone: 'bad' }
        : { icon: '✅', text: L('맡은 일을 마침', 'Finished the assigned work'), tone: 'good' };
    case 'agent_idle': return { icon: '☕', text: L('답을 마치고 다음 지시를 기다림', 'Done replying, waiting for next instruction'), tone: 'muted' };
    case 'agent_blocked': return { icon: '⛔', text: L('진행이 막힘', 'Progress is blocked'), tone: 'bad' };
    case 'tool_called': return describeTool(p, names);
    case 'tool_result':
      if (p.success === false) return { icon: '❌', text: L(`${describeTool(p, names).text} 실패`, `${describeTool(p, names).text} failed`), tone: 'bad' };
      return null; // 성공 결과는 문장으로 따로 보여 주지 않음 (호출 문장으로 충분)
    case 'file_edited': return { icon: '✏️', text: L(`${baseName(p.file_path) || '파일'} 저장됨`, `Saved ${baseName(p.file_path) || 'a file'}`), tone: 'work' };
    case 'file_opened': return { icon: '📂', text: L(`${baseName(p.file_path) || '파일'} 열어 봄`, `Opened ${baseName(p.file_path) || 'a file'}`), tone: 'muted' };
    case 'agent_message_sent': return describeMessage(p, ev.agent_id, names);
    case 'task_assigned': return { icon: '📌', text: L('일 배정: ', 'Task assigned: ') + clip(String(p.description ?? ''), 50), tone: 'talk' };
    case 'task_completed': return { icon: '🎉', text: L('일 완료: ', 'Task done: ') + clip(String(p.result ?? ''), 50), tone: 'good' };
    default: return { icon: '•', text: EVENT_KO[ev.event_type] ?? ev.event_type, tone: 'muted' };
  }
}

export const TONE_TEXT: Record<Tone, string> = {
  info: 'text-indigo-700',
  work: 'text-slate-700',
  talk: 'text-sky-700',
  good: 'text-emerald-700',
  warn: 'text-amber-700',
  bad: 'text-rose-700',
  muted: 'text-slate-400',
};

// ---------------------------------------------------------------- 시간

export function timeKo(ts: string | number | Date): string {
  const d = new Date(ts);
  return d.toLocaleTimeString(getLang() === 'en' ? 'en-GB' : 'ko-KR', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function agoKo(ts: string | number | Date, now: number = Date.now()): string {
  const s = Math.max(0, Math.round((now - new Date(ts).getTime()) / 1000));
  if (s < 10) return L('방금', 'just now');
  if (s < 60) return L(`${s}초 전`, `${s} sec ago`);
  const m = Math.floor(s / 60);
  if (m < 60) return L(`${m}분 전`, `${m} min ago`);
  const h = Math.floor(m / 60);
  if (h < 24) return L(`${h}시간 전`, `${h} hr ago`);
  return N(Math.floor(h / 24), '일', 'day') + L(' 전', ' ago');
}
