// [local] 사무실 방 정의 (이름은 여기서만 고치면 됨)
import type { Member } from './team';
import { L } from './i18n';

export type RoomId = 'command' | 'plan' | 'dev' | 'review' | 'qc' | 'lounge';

export interface Room {
  id: RoomId;
  emoji: string;
  name: string;     // 유머러스한 이름
  real: string;     // 실제 용도
  hex: string;      // 방 대표 색
  empty: string;    // 비었을 때 문구
}

export const ROOMS: Room[] = [
  { id: 'command', emoji: '📢', get name() { return L('잔소리 본부', 'Nag HQ'); }, get real() { return L('일 나눠 주는 곳', 'Where work gets handed out'); }, hex: '#4f46e5', get empty() { return L('지시할 사람이 자리를 비움', 'The boss stepped out'); } },
  { id: 'plan', emoji: '🗂️', get name() { return L('회의만 하는 방', 'Endless Meeting Room'); }, get real() { return L('정책 · 기획 · 설계', 'Policy · planning · design'); }, hex: '#d97706', get empty() { return L('회의 없음 (기적)', 'No meetings (a miracle)'); } },
  { id: 'dev', emoji: '🏭', get name() { return L('야근 공장', 'Overtime Factory'); }, get real() { return L('개발', 'Development'); }, hex: '#2563eb', get empty() { return L('공장 가동 중지', 'Factory shut down'); } },
  { id: 'review', emoji: '🧐', get name() { return L('트집 잡는 방', 'Nitpick Room'); }, get real() { return L('코드 검토', 'Code review'); }, hex: '#7c3aed', get empty() { return L('트집 잡을 코드가 없음', 'No code to nitpick'); } },
  { id: 'qc', emoji: '🪲', get name() { return L('버그 사냥터', 'Bug Hunting Ground'); }, get real() { return L('품질 검증', 'Quality check'); }, hex: '#059669', get empty() { return L('사냥꾼 휴무', 'Hunters off duty'); } },
  { id: 'lounge', emoji: '☕', get name() { return L('땡땡이 라운지', 'Slacker Lounge'); }, get real() { return L('쉬는 중', 'On a break'); }, hex: '#ea580c', get empty() { return L('다들 일하는 중 (수상함)', 'Everyone’s working (suspicious)'); } },
];

export const HOME = { emoji: '🏠', get name() { return L('칼퇴 명단', 'Clocked Out'); }, get real() { return L('일을 마친 팀원', 'Teammates who finished'); } };

/** 일을 마치고 나간 팀원인지 (리더는 항상 남음) */
export function isFinished(m: Member): boolean {
  return m.id !== 'main' && (m.status === 'done' || !!m.ended);
}

/** 팀원이 지금 있어야 할 방. 끝난 사람은 null (칼퇴 명단) */
export function roomOf(m: Member): RoomId | null {
  if (isFinished(m)) return null;
  if (m.status === 'idle') return 'lounge';
  switch (m.role.key) {
    case 'lead': return 'command';
    case 'policy':
    case 'planner':
    case 'architect': return 'plan';
    case 'reviewer': return 'review';
    case 'qc': return 'qc';
    default: return 'dev';
  }
}
