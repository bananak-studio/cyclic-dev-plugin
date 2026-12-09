'use client';

import { useEffect, useRef } from 'react';
import { useSessionStore } from '@/stores/session-store';
import { api } from '@/lib/api-client';
import { useUIStore } from '@/stores/ui-store';

export function SessionList() {
  const { sessions, setSessions, activeSessionId, selectSession } = useSessionStore();
  const { sessionsOpen, toggleSessions } = useUIStore();
  const prevCountRef = useRef(0);
  const notifiedRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const fetchSessions = () => {
      api.getSessions().then((data) => {
        const prevCount = prevCountRef.current;
        setSessions(data);
        prevCountRef.current = data.length;

        if (!activeSessionId && data.length > 0) {
          const active = data.find((s) => !s.ended_at) ?? data[0];
          selectSession(active.id);
        }

        if (prevCount > 0 && data.length > prevCount) {
          const newest = data[0];
          if (newest && !notifiedRef.current.has(newest.id)) {
            notifiedRef.current.add(newest.id);
            selectSession(newest.id);
          }
        }
      }).catch((err) => console.warn('AMC: session fetch failed', err.message));
    };
    fetchSessions();
    const interval = setInterval(fetchSessions, 1500);
    return () => clearInterval(interval);
  }, [setSessions, activeSessionId, selectSession]);

  function parseMetadata(raw: unknown): Record<string, unknown> | null {
    if (!raw) return null;
    if (typeof raw === 'string') try { return JSON.parse(raw); } catch { return null; }
    if (typeof raw === 'object') return raw as Record<string, unknown>;
    return null;
  }

  const sourceKo = (s: string | undefined) =>
    s === 'startup' ? '새로 시작' : s === 'resume' ? '이어서 시작' : s === 'compact' ? '대화 정리 후 이어짐'
    : s === 'clear' ? '새 대화' : s === 'simulation' ? '연습 시뮬레이션' : s ?? '';

  const whenKo = (iso: string) => {
    const d = new Date(iso);
    const today = new Date();
    const sameDay = d.toDateString() === today.toDateString();
    const t = d.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
    return sameDay ? `오늘 ${t}` : `${d.getMonth() + 1}월 ${d.getDate()}일 ${t}`;
  };

  // 접힌 상태: 얇은 막대에 펼치기 버튼과 세션 점만
  if (!sessionsOpen) {
    return (
      <div className="flex flex-col items-center h-full py-4 gap-3">
        <button onClick={toggleSessions} title="작업 기록 펼치기"
          className="w-9 h-9 rounded-xl bg-white ring-1 ring-slate-200 text-slate-500 hover:text-indigo-600 hover:ring-indigo-200 flex items-center justify-center transition">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 6l6 6-6 6"/></svg>
        </button>
        <span className="text-[11px] font-bold text-slate-400 [writing-mode:vertical-rl] tracking-widest">작업 기록</span>
        <div className="flex flex-col gap-2 mt-1">
          {sessions.map(s => (
            <button key={s.id} onClick={() => selectSession(s.id)} title={whenKo(s.started_at)}
              className={`w-3 h-3 rounded-full transition ${activeSessionId === s.id ? 'ring-2 ring-indigo-400 ring-offset-2' : ''} ${
                !s.ended_at ? 'bg-emerald-500' : 'bg-slate-300 hover:bg-slate-400'}`} />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      <div className="px-5 pt-5 pb-3 flex items-start gap-2">
        <div className="flex-1 min-w-0">
          <h2 className="text-[15px] font-bold text-slate-800">작업 기록</h2>
          <p className="text-[12px] text-slate-400 mt-0.5">Claude 세션 단위로 모아 보여 줍니다</p>
        </div>
        <button onClick={toggleSessions} title="작업 기록 접기"
          className="w-8 h-8 -mr-1 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-white flex items-center justify-center transition flex-shrink-0">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 6l-6 6 6 6"/></svg>
        </button>
      </div>
      <div className="flex-1 overflow-y-auto px-3 pb-4 space-y-1.5">
        {sessions.length === 0 ? (
          <div className="p-4 text-[13px] text-slate-400">아직 기록이 없습니다</div>
        ) : (
          sessions.map((session) => {
            const isActive = activeSessionId === session.id;
            const isLive = !session.ended_at;
            const meta = parseMetadata(session.metadata);
            const source = meta?.source as string | undefined;
            const cwd = meta?.cwd as string | undefined;
            const projectName = cwd?.split(/[/\\]/).filter(Boolean).pop();
            const isSim = session.id.startsWith('sim-') || source === 'simulation';
            const title = isSim ? '연습 시뮬레이션' : projectName || sourceKo(source) || session.id.slice(0, 8);

            return (
              <button
                key={session.id}
                onClick={() => selectSession(session.id)}
                className={`w-full text-left px-3.5 py-3 rounded-xl transition-all ${
                  isActive
                    ? 'bg-white ring-1 ring-indigo-200 shadow-[0_2px_8px_-2px_rgba(79,70,229,0.18)]'
                    : 'hover:bg-white/80'}`}
              >
                <div className="flex items-center gap-2">
                  {isLive ? (
                    <span className="relative flex h-2.5 w-2.5 flex-shrink-0">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                      <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
                    </span>
                  ) : (
                    <span className="w-2.5 h-2.5 rounded-full bg-slate-300 flex-shrink-0" />
                  )}
                  <span className={`text-[14px] truncate ${isActive ? 'font-bold text-indigo-700' : 'font-semibold text-slate-700'}`}>
                    {title}
                  </span>
                </div>
                <div className="text-[12px] text-slate-400 mt-1 flex items-center gap-1.5 pl-[18px]">
                  <span>{whenKo(session.started_at)}</span>
                  <span>·</span>
                  {isLive ? (
                    <span className="text-emerald-600 font-semibold">진행 중</span>
                  ) : (
                    <span>끝남</span>
                  )}
                </div>
                {projectName && source && (
                  <div className="text-[11px] text-slate-400 mt-0.5 truncate pl-[18px]">{sourceKo(source)}</div>
                )}
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
