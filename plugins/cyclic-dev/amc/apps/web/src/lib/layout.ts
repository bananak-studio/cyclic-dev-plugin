'use client';

// [local] 가운데 카드 배치 (순서 · 너비 · 숨김). 머리글의 [✏️ 배치]로 편집하며 브라우저(localStorage 'amc-layout')에 기억한다.

import { useSyncExternalStore } from 'react';

export type Span = 1 | 2;
export interface LayoutState { order: string[]; hidden: string[]; span: Record<string, Span> }

const KEY = 'amc-layout';
const EMPTY: LayoutState = { order: [], hidden: [], span: {} };

let state: LayoutState = EMPTY;
let editing = false;
if (typeof window !== 'undefined') {
  try {
    const v = JSON.parse(window.localStorage.getItem(KEY) ?? 'null');
    if (v && Array.isArray(v.order)) state = { order: v.order, hidden: Array.isArray(v.hidden) ? v.hidden : [], span: v.span ?? {} };
  } catch { /* ignore */ }
}
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(f => f());
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };

function commit(next: LayoutState) {
  state = next;
  try { window.localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* ignore */ }
  emit();
}

export function useLayout() {
  return useSyncExternalStore(subscribe, () => state, () => EMPTY);
}
export function useLayoutEditing() {
  return useSyncExternalStore(subscribe, () => editing, () => false);
}
export function setLayoutEditing(v: boolean) { editing = v; emit(); }

/** 저장된 순서에 새로 생긴 카드(기본 순서)를 끼워 넣은 전체 순서 */
export function resolveOrder(defaults: string[], s: LayoutState): string[] {
  const known = s.order.filter(id => defaults.includes(id));
  for (const id of defaults) {
    if (known.includes(id)) continue;
    // 기본 순서에서 바로 앞 카드 뒤에 넣음
    const i = defaults.indexOf(id);
    const prev = defaults.slice(0, i).reverse().find(p => known.includes(p));
    known.splice(prev ? known.indexOf(prev) + 1 : 0, 0, id);
  }
  return known;
}

export function moveCard(defaults: string[], id: string, beforeId: string | null) {
  const order = resolveOrder(defaults, state).filter(x => x !== id);
  const at = beforeId ? order.indexOf(beforeId) : -1;
  order.splice(at < 0 ? order.length : at, 0, id);
  commit({ ...state, order });
}

export function shiftCard(defaults: string[], visible: string[], id: string, dir: -1 | 1) {
  // 지금 화면에 보이는 카드 기준으로 한 칸 이동
  const i = visible.indexOf(id), j = i + dir;
  if (i < 0 || j < 0 || j >= visible.length) return;
  const order = resolveOrder(defaults, state);
  const a = order.indexOf(id), b = order.indexOf(visible[j]);
  order[a] = visible[j]; order[b] = id;
  commit({ ...state, order });
}

export function toggleHidden(id: string) {
  const hidden = state.hidden.includes(id) ? state.hidden.filter(x => x !== id) : [...state.hidden, id];
  commit({ ...state, hidden });
}

export function setSpan(id: string, span: Span) { commit({ ...state, span: { ...state.span, [id]: span } }); }

export function resetLayout() { commit(EMPTY); }
