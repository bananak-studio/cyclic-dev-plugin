// [local] 대시보드 제목.
//  1) apps/web/.env.local 의 NEXT_PUBLIC_TEAM_TITLE (설치 스크립트가 물어보고 적음, 서버 재시작 후 반영)
//  2) 화면에서 제목을 눌러 바꾼 값 (이 브라우저에만 저장, 비우면 1번으로 돌아감)
'use client';

import { useEffect, useState } from 'react';
import { L, useLang } from './i18n';

const ENV_TITLE = process.env.NEXT_PUBLIC_TEAM_TITLE?.trim() || '';
/** 기본 제목 (한국어 기준값. 화면에는 defaultTitle()을 쓸 것) */
export const DEFAULT_TITLE = ENV_TITLE || 'AI Agent 개발 팀';
/** 지금 언어의 기본 제목 */
export function defaultTitle(): string { return ENV_TITLE || L('AI Agent 개발 팀', 'AI Agent Dev Team'); }
const KEY = 'amc-title';

export function useTeamTitle() {
  useLang();
  const [saved, setSaved] = useState<string | null>(null);
  useEffect(() => {
    const v = localStorage.getItem(KEY);
    if (v) setSaved(v);
  }, []);
  const save = (t: string) => {
    const v = t.trim();
    if (!v || v === defaultTitle() || v === DEFAULT_TITLE) { localStorage.removeItem(KEY); setSaved(null); }
    else { localStorage.setItem(KEY, v); setSaved(v); }
  };
  return { title: saved ?? defaultTitle(), save };
}
