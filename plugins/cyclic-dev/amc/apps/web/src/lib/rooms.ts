// [local] 사무실 방 정의 (이름은 여기서만 고치면 됨)
import type { Member } from './team';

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
  { id: 'command', emoji: '📢', name: '잔소리 본부', real: '일 나눠 주는 곳', hex: '#4f46e5', empty: '지시할 사람이 자리를 비움' },
  { id: 'plan', emoji: '🗂️', name: '회의만 하는 방', real: '정책 · 기획 · 설계', hex: '#d97706', empty: '회의 없음 (기적)' },
  { id: 'dev', emoji: '🏭', name: '야근 공장', real: '개발', hex: '#2563eb', empty: '공장 가동 중지' },
  { id: 'review', emoji: '🧐', name: '트집 잡는 방', real: '코드 검토', hex: '#7c3aed', empty: '트집 잡을 코드가 없음' },
  { id: 'qc', emoji: '🪲', name: '버그 사냥터', real: '품질 검증', hex: '#059669', empty: '사냥꾼 휴무' },
  { id: 'lounge', emoji: '☕', name: '땡땡이 라운지', real: '쉬는 중', hex: '#ea580c', empty: '다들 일하는 중 (수상함)' },
];

export const HOME = { emoji: '🏠', name: '칼퇴 명단', real: '일을 마친 팀원' };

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
