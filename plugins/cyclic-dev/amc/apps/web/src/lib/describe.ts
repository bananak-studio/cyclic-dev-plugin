// [local] 이벤트를 사람이 읽는 한국어 문장으로 바꾸는 곳.
// 화면의 모든 한국어 표현(역할 이름, 상태, 활동 문장)은 여기 한 곳에서 만든다.
import type { CanonicalEvent } from '@amc/shared';

export type Tone = 'info' | 'work' | 'talk' | 'good' | 'warn' | 'bad' | 'muted';

export interface RoleInfo {
  key: string;      // planner, developer ...
  label: string;    // 기획, 개발 A ...
  emoji: string;
  hex: string;      // 대표 색
  soft: string;     // tailwind: 연한 배경 + 글자색
}

const ROLES: { match: RegExp; key: string; label: string; emoji: string; hex: string; soft: string }[] = [
  { match: /^(main|orchestrator|team-?lead|lead)$/i, key: 'lead', label: '일 나눠 주는 사람', emoji: '🧭', hex: '#4f46e5', soft: 'bg-indigo-50 text-indigo-700' },
  { match: /^policy/i, key: 'policy', label: '정책 노예', emoji: '⚖️', hex: '#0d9488', soft: 'bg-teal-50 text-teal-700' },
  { match: /^planner/i, key: 'planner', label: '기획 노예', emoji: '📋', hex: '#d97706', soft: 'bg-amber-50 text-amber-700' },
  { match: /^architect/i, key: 'architect', label: '설계 노예', emoji: '📐', hex: '#0284c7', soft: 'bg-sky-50 text-sky-700' },
  { match: /^(developer|dev)/i, key: 'developer', label: '개발 노예', emoji: '💻', hex: '#2563eb', soft: 'bg-blue-50 text-blue-700' },
  { match: /^reviewer/i, key: 'reviewer', label: '검토만 하는 애', emoji: '🔍', hex: '#7c3aed', soft: 'bg-violet-50 text-violet-700' },
  { match: /^(qc|qa)/i, key: 'qc', label: '디버거만 하는 애', emoji: '🧪', hex: '#059669', soft: 'bg-emerald-50 text-emerald-700' },
  { match: /^specialist/i, key: 'specialist', label: '진짜 전문가', emoji: '🎯', hex: '#db2777', soft: 'bg-pink-50 text-pink-700' },
  { match: /^user$/i, key: 'user', label: '사용자', emoji: '🙂', hex: '#475569', soft: 'bg-slate-100 text-slate-700' },
];

const HELPER: RoleInfo = { key: 'helper', label: '보조 에이전트', emoji: '🤖', hex: '#64748b', soft: 'bg-slate-100 text-slate-600' };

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
  working: { label: '작업 중', dot: 'bg-blue-500', chip: 'bg-blue-50 text-blue-700 ring-blue-200' },
  waiting: { label: '승인 대기', dot: 'bg-amber-500', chip: 'bg-amber-50 text-amber-800 ring-amber-200' },
  idle: { label: '쉬는 중', dot: 'bg-slate-400', chip: 'bg-slate-100 text-slate-600 ring-slate-200' },
  done: { label: '완료', dot: 'bg-emerald-500', chip: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
  blocked: { label: '문제 발생', dot: 'bg-rose-500', chip: 'bg-rose-50 text-rose-700 ring-rose-200' },
};

/** simulation-engine의 visualState 문자열을 한국어로 */
export function visualStateKo(s: string): string {
  switch (s) {
    case 'working': return '작업 중';
    case 'thinking': return '생각 중';
    case 'blocked': return '막힘';
    case 'communicating': return '대화 중';
    case 'idle': return '쉬는 중';
    default: return s;
  }
}

export function zoneKo(z: string): string {
  switch (z) {
    case 'coding': return '야근 공장';
    case 'testing': return '버그 사냥터';
    case 'planning': return '회의만 하는 방';
    case 'review': return '트집 잡는 방';
    case 'idle': return '땡땡이 라운지';
    default: return z;
  }
}

// ---------------------------------------------------------------- 작업 지시([ASSIGN]) 해석

export type Stage = 'policy' | 'plan' | 'design' | 'dev' | 'review' | 'qc';

export const STAGES: { key: Stage; label: string; emoji: string }[] = [
  { key: 'plan', label: '계획', emoji: '📋' },
  { key: 'design', label: '설계', emoji: '📐' },
  { key: 'dev', label: '개발', emoji: '💻' },
  { key: 'review', label: '코드 검토', emoji: '🔍' },
  { key: 'qc', label: '품질 검증', emoji: '🧪' },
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
  if (w === 'PLAN') return { stage: 'plan', workKo: '계획 세우기', rework: false };
  if (w === 'DESIGN') return { stage: 'design', workKo: '설계하기', rework: false };
  if (w === 'POLICY') return { stage: 'policy', workKo: '규칙·기준 정하기', rework: false };
  if (w === 'REVIEW') return { stage: 'review', workKo: '코드 검토', rework: false };
  if (w === 'RE-REVIEW') return { stage: 'review', workKo: '고친 코드 다시 검토', rework: true };
  if (w === 'QC') return { stage: 'qc', workKo: '품질 검증', rework: false };
  if (w === 'RE-QC') return { stage: 'qc', workKo: '고친 뒤 다시 검증', rework: true };
  if (/^REJ-/.test(w)) return { stage: 'dev', workKo: `반려된 문제 고치기 (${work})`, rework: true };
  if (/^T-\d+/.test(w)) return { stage: 'dev', workKo: `구현하기 (${work})`, rework: false };
  // WORK 코드가 없으면 받는 역할로 짐작
  const r = roleOf(to).key;
  const byRole: Record<string, Stage> = { planner: 'plan', architect: 'design', developer: 'dev', reviewer: 'review', qc: 'qc', policy: 'policy' };
  return { stage: byRole[r] ?? null, workKo: work || '작업', rework: false };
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
    case 'Read': return { icon: '📖', text: file ? `${file} 읽어 보기` : '파일 읽어 보기', tone: 'work' };
    case 'Write': return { icon: '📝', text: file ? `${file} 새로 작성` : '파일 작성', tone: 'work' };
    case 'Edit':
    case 'MultiEdit':
    case 'NotebookEdit': return { icon: '✏️', text: file ? `${file} 고치기` : '파일 고치기', tone: 'work' };
    case 'Bash':
    case 'PowerShell': {
      if (desc) return { icon: '⚡', text: clip(desc, 60), tone: 'work' };
      const cmd = typeof a.command === 'string' ? a.command : '';
      if (/\b(test|vitest|jest|pytest|npm (run )?test)\b/i.test(cmd)) return { icon: '🧪', text: '테스트 돌리기', tone: 'work' };
      if (/\bgit\b/.test(cmd)) return { icon: '🌿', text: 'git 작업', tone: 'work' };
      return { icon: '⚡', text: cmd ? `명령 실행: ${clip(cmd, 40)}` : '명령 실행', tone: 'work' };
    }
    case 'Grep': return { icon: '🔎', text: a.pattern ? `‘${clip(String(a.pattern), 24)}’ 찾아보기` : '코드에서 찾아보기', tone: 'work' };
    case 'Glob': return { icon: '🗂️', text: a.pattern ? `파일 목록 찾기 (${clip(String(a.pattern), 24)})` : '파일 목록 찾기', tone: 'work' };
    case 'Agent':
    case 'Task': {
      const target = String(a.subagent_type ?? a.name ?? '');
      const who = target ? roleOf(target).label : '팀원';
      return { icon: '📨', text: `${who}에게 일 맡기기${desc ? ` · ${clip(desc, 40)}` : ''}`, tone: 'talk' };
    }
    case 'SendMessage': {
      const to = String(a.to ?? a.recipient ?? '');
      const who = to ? roleOf(names?.get(to) ?? to).label : '팀원';
      return { icon: '💬', text: `${who}에게 메시지 보내기`, tone: 'talk' };
    }
    case 'TaskStop': return { icon: '⏹️', text: '진행 중인 일 멈추기', tone: 'warn' };
    case 'SubagentHandback': return { icon: '📥', text: '팀원 결과 넘겨받기', tone: 'talk' };
    case 'ToolSearch': return { icon: '🧰', text: '필요한 도구 꺼내기', tone: 'muted' };
    case 'WebFetch': return { icon: '🌐', text: '웹 페이지 확인', tone: 'work' };
    case 'WebSearch': return { icon: '🌐', text: '웹 검색', tone: 'work' };
    case 'Skill': return { icon: '📚', text: `작업 절차 불러오기${a.skill ? ` (${a.skill})` : ''}`, tone: 'work' };
    case 'TodoWrite': return { icon: '✅', text: '할 일 목록 정리', tone: 'work' };
    case 'Workflow': return { icon: '🔁', text: '자동 작업 흐름 실행', tone: 'work' };
    case 'StructuredOutput': return { icon: '📦', text: '결과 정리해서 제출', tone: 'good' };
    case 'AskUserQuestion': return { icon: '🙋', text: '사용자에게 질문', tone: 'warn' };
    case 'hook:TeammateIdle': return { icon: '⏳', text: '팀원이 쉬는지 확인', tone: 'muted' };
  }
  if (tool.startsWith('mcp__')) {
    const parts = tool.split('__');
    if (/update_plan/.test(tool)) return { icon: '✅', text: '할 일 목록 정리', tone: 'work' };
    return { icon: '🔌', text: `외부 도구 사용 (${parts[parts.length - 1]})`, tone: 'work' };
  }
  if (tool.startsWith('hook:')) return { icon: '⏳', text: '자동 점검', tone: 'muted' };
  return { icon: '🔧', text: tool ? `${tool} 사용` : '도구 사용', tone: 'work' };
}

// ---------------------------------------------------------------- 메시지 → 문장

const NOTICE_KO: [RegExp, string][] = [
  [/needs your permission/i, '사용자 승인을 기다리는 중'],
  [/waiting for your input/i, '사용자 답변을 기다리는 중'],
  [/needs your attention/i, '사용자 확인이 필요함'],
];

export function describeMessage(p: Record<string, unknown>, fromId: string | null | undefined, names: Map<string, string>): Phrase {
  const content = String(p.content ?? '');
  const toRaw = String(p.to_agent_id ?? '');
  for (const [re, ko] of NOTICE_KO) if (re.test(content)) return { icon: '🙋', text: ko, tone: 'warn' };

  const to = toRaw === 'user' ? roleOf('user') : roleOf(names.get(toRaw) ?? toRaw);
  const asg = parseAssign(content);
  if (asg) {
    const target = asg.to ? roleOf(asg.to) : to;
    return {
      icon: asg.rework ? '🔁' : '📨',
      text: `${target.label}에게 ‘${asg.workKo}’ 맡김${asg.task ? ` · ${asg.task}` : ''}`,
      tone: asg.rework ? 'warn' : 'talk',
    };
  }
  if (/\[REJECT\]|반려/.test(content)) return { icon: '↩️', text: `반려: ${clip(content.replace(/\[REJECT\]/, ''), 60)}`, tone: 'bad' };
  if (/\[(DONE|REPORT|RESULT)\]|승인|통과|APPROVE/i.test(content) && content.length < 400) {
    return { icon: '📣', text: `${to.label}에게 보고: ${clip(content, 60)}`, tone: 'good' };
  }
  const tm = content.match(/^(T-\d+)\s+(\S+)\s+단계 수행/);
  if (tm) return { icon: '📨', text: `${roleOf(tm[2]).label}에게 ${tm[1]} 맡김`, tone: 'talk' };
  return { icon: '💬', text: `${to.label}에게: ${clip(content, 60)}`, tone: 'talk' };
}

// ---------------------------------------------------------------- 이벤트 → 문장

export const EVENT_KO: Record<string, string> = {
  session_started: '세션 시작',
  session_ended: '세션 종료',
  agent_registered: '팀원 합류',
  agent_started: '작업 시작',
  agent_idle: '쉬는 중',
  agent_blocked: '막힘',
  agent_completed: '작업 종료',
  tool_called: '도구 사용',
  tool_result: '도구 결과',
  file_opened: '파일 열람',
  file_edited: '파일 수정',
  agent_message_sent: '메시지',
  task_assigned: '일 배정',
  task_completed: '일 완료',
};

export function describeEvent(ev: CanonicalEvent, names: Map<string, string>): Phrase | null {
  const p = (ev.payload ?? {}) as Record<string, unknown>;
  switch (ev.event_type) {
    case 'session_started': {
      const meta = (p.metadata ?? {}) as Record<string, unknown>;
      const src = String(meta.source ?? '');
      const how = src === 'compact' ? '대화를 정리하고 이어서 시작' : src === 'resume' ? '이전 작업을 이어서 시작' : src === 'clear' ? '새 대화로 시작' : '작업 세션 시작';
      return { icon: '🚀', text: how, tone: 'info' };
    }
    case 'session_ended': return { icon: '🏁', text: '작업 세션 종료', tone: 'muted' };
    case 'agent_registered': {
      const r = roleOf(String(p.name ?? ev.agent_id ?? ''));
      return { icon: '🙋', text: `${r.label} 출근`, tone: 'info' };
    }
    case 'agent_completed':
      return p.success === false
        ? { icon: '⚠️', text: '일을 끝내지 못하고 멈춤', tone: 'bad' }
        : { icon: '✅', text: '맡은 일을 마침', tone: 'good' };
    case 'agent_idle': return { icon: '☕', text: '답을 마치고 다음 지시를 기다림', tone: 'muted' };
    case 'agent_blocked': return { icon: '⛔', text: '진행이 막힘', tone: 'bad' };
    case 'tool_called': return describeTool(p, names);
    case 'tool_result':
      if (p.success === false) return { icon: '❌', text: `${describeTool(p, names).text} 실패`, tone: 'bad' };
      return null; // 성공 결과는 문장으로 따로 보여 주지 않음 (호출 문장으로 충분)
    case 'file_edited': return { icon: '✏️', text: `${baseName(p.file_path) || '파일'} 저장됨`, tone: 'work' };
    case 'file_opened': return { icon: '📂', text: `${baseName(p.file_path) || '파일'} 열어 봄`, tone: 'muted' };
    case 'agent_message_sent': return describeMessage(p, ev.agent_id, names);
    case 'task_assigned': return { icon: '📌', text: `일 배정: ${clip(String(p.description ?? ''), 50)}`, tone: 'talk' };
    case 'task_completed': return { icon: '🎉', text: `일 완료: ${clip(String(p.result ?? ''), 50)}`, tone: 'good' };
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
  return d.toLocaleTimeString('ko-KR', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function agoKo(ts: string | number | Date, now: number = Date.now()): string {
  const s = Math.max(0, Math.round((now - new Date(ts).getTime()) / 1000));
  if (s < 10) return '방금';
  if (s < 60) return `${s}초 전`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}분 전`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}시간 전`;
  return `${Math.floor(h / 24)}일 전`;
}
