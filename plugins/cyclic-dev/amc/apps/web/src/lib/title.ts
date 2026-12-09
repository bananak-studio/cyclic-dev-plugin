// [local] 대시보드 제목.
//  1) apps/web/.env.local 의 NEXT_PUBLIC_TEAM_TITLE (설치 스크립트가 물어보고 적음, 서버 재시작 후 반영)
//  2) 화면에서 제목을 눌러 바꾼 값 (이 브라우저에만 저장, 비우면 1번으로 돌아감)
'use client';

import { useEffect, useState } from 'react';

export const DEFAULT_TITLE = process.env.NEXT_PUBLIC_TEAM_TITLE?.trim() || 'AI Agent 개발 팀';
const KEY = 'amc-title';

export function useTeamTitle() {
  const [title, setTitle] = useState(DEFAULT_TITLE);
  useEffect(() => {
    const saved = localStorage.getItem(KEY);
    if (saved) setTitle(saved);
  }, []);
  const save = (t: string) => {
    const v = t.trim();
    if (!v || v === DEFAULT_TITLE) { localStorage.removeItem(KEY); setTitle(DEFAULT_TITLE); }
    else { localStorage.setItem(KEY, v); setTitle(v); }
  };
  return { title, save };
}
