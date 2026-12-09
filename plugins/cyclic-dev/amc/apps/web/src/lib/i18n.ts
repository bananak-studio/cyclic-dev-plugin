'use client';

// [local] 화면 언어 (한국어 / English). 머리글의 [한/EN] 버튼으로 바꾸며 브라우저(localStorage 'amc-lang')에 기억한다.
// 사용: L('한국어 문구', 'English text') — 지금 언어에 맞는 쪽을 돌려준다.
// 컴포넌트는 useLang()을 한 번 불러 두면 언어가 바뀔 때 다시 그려진다(page.tsx가 최상위에서 부름).

import { useSyncExternalStore } from 'react';

export type Lang = 'ko' | 'en';
const KEY = 'amc-lang';

let current: Lang = 'ko';
if (typeof window !== 'undefined') {
  const saved = window.localStorage.getItem(KEY);
  if (saved === 'en' || saved === 'ko') current = saved;
}
const listeners = new Set<() => void>();

export function getLang(): Lang { return current; }

export function setLang(lang: Lang) {
  if (lang === current) return;
  current = lang;
  try { window.localStorage.setItem(KEY, lang); } catch { /* ignore */ }
  if (typeof document !== 'undefined') document.documentElement.lang = lang;
  listeners.forEach(f => f());
}

export function useLang(): Lang {
  return useSyncExternalStore(
    (f) => { listeners.add(f); return () => { listeners.delete(f); }; },
    () => current,
    () => 'ko',
  );
}

/** 지금 언어의 문구 */
export function L(ko: string, en: string): string { return current === 'en' ? en : ko; }

/** 숫자 + 단위 (한국어는 붙여 쓰고, 영어는 복수형) — 예: N(3, '명', 'member') → "3명" / "3 members" */
export function N(n: number, ko: string, en: string, enPlural = en + 's'): string {
  return current === 'en' ? `${n} ${n === 1 ? en : enPlural}` : `${n}${ko}`;
}
