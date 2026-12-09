'use client';

import { useEffect, useRef } from 'react';
import { useSessionStore } from '@/stores/session-store';
import { api } from '@/lib/api-client';
import { useUIStore } from '@/stores/ui-store';
import { L, getLang } from '@/lib/i18n';
import { useSessionMeta } from '@/lib/sessionMeta';
import { agoKo } from '@/lib/describe';
import { useNow } from '@/lib/team';

export function SessionList() {
  const sessions = useSessionStore(s => s.sessions);
  const setSessions = useSessionStore(s => s.setSessions);
  const activeSessionId = useSessionStore(s => s.activeSessionId);
  const selectSession = useSessionStore(s => s.selectSession);
  const { sessionsOpen, toggleSessions } = useUIStore();
  const prevCountRef = useRef(0);
  const notifiedRef = useRef<Set<string>>(new Set());
  const sessMeta = useSessionMeta(sessions);
  const now = useNow(10_000);
  const pickedRef = useRef(false);

  // [local] 처음 열 때는 가장 최근에 활동한 세션을 보여 줌 (끝난 것으로 잘못 기록된 세션이 계속 일하는 경우가 있어 ended_at만 믿지 않음)
  useEffect(() => {
    if (pickedRef.current || sessions.length === 0) return;
    const known = sessions.filter(s => sessMeta[s.id]);
    if (known.length < Math.min(sessions.length, 12)) return;
    pickedRef.current = true;
    const best = [...known].sort((a, b) => sessMeta[b.id].lastAt - sessMeta[a.id].lastAt)[0];
    if (best && best.id !== activeSessionId) selectSession(best.id);
  }, [sessMeta, sessions, activeSessionId, selectSession]);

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
    s === 'startup' ? L('새로 시작', 'New start') : s === 'resume' ? L('이어서 시작', 'Resumed') : s === 'compact' ? L('대화 정리 후 이어짐', 'Continued after compacting')
    : s === 'clear' ? L('새 대화', 'New conversation') : s === 'simulation' ? L('연습 시뮬레이션', 'Practice simulation') : s ?? '';

  const whenKo = (iso: string) => {
    const d = new Date(iso);
    const today = new Date();
    const sameDay = d.toDateString() === today.toDateString();
    if (getLang() === 'en') {
      const te = d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
      return sameDay ? `Today ${te}` : `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}, ${te}`;
    }
    const t = d.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
    return sameDay ? `오늘 ${t}` : `${d.getMonth() + 1}월 ${d.getDate()}일 ${t}`;
  };

  // 접힌 상태: 얇은 막대에 펼치기 버튼과 세션 점만
  if (!sessionsOpen) {
    return (
      <div className="flex flex-col items-center h-full py-4 gap-3">
        <button onClick={toggleSessions} title={L('작업 기록 펼치기', 'Expand history')}
          className="w-9 h-9 rounded-xl bg-white ring-1 ring-slate-200 text-slate-500 hover:text-indigo-600 hover:ring-indigo-200 flex items-center justify-center transition">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 6l6 6-6 6"/></svg>
        </button>
        <span className="text-[11px] font-bold text-slate-400 [writing-mode:vertical-rl] tracking-widest">{L('작업 기록', 'History')}</span>
        <div className="flex flex-col gap-2 mt-1">
          {sessions.map(s => (
            <button key={s.id} onClick={() => selectSession(s.id)} title={whenKo(s.started_at)}
              className={`w-3 h-3 rounded-full transition ${activeSessionId === s.id ? 'ring-2 ring-indigo-400 ring-offset-2' : ''} ${
                sessMeta[s.id]?.waiting && now - sessMeta[s.id].lastAt < 2 * 3600_000 ? 'bg-rose-500 animate-pulse' : sessMeta[s.id]?.lastAt && now - sessMeta[s.id].lastAt < 3 * 60_000 ? 'bg-emerald-500' : 'bg-slate-300 hover:bg-slate-400'}`} />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      <div className="px-5 pt-5 pb-3 flex items-start gap-2">
        <div className="flex-1 min-w-0">
          <h2 className="text-[15px] font-bold text-slate-800">{L('작업 기록', 'History')}</h2>
          <p className="text-[12px] text-slate-400 mt-0.5">{L('Claude 세션 단위로 모아 보여 줍니다', 'Grouped by Claude session')}</p>
        </div>
        <button onClick={toggleSessions} title={L('작업 기록 접기', 'Collapse history')}
          className="w-8 h-8 -mr-1 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-white flex items-center justify-center transition flex-shrink-0">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 6l-6 6 6 6"/></svg>
        </button>
      </div>
      <div className="flex-1 overflow-y-auto px-3 pb-4 space-y-1.5">
        {sessions.length === 0 ? (
          <div className="p-4 text-[13px] text-slate-400">{L('아직 기록이 없습니다', 'No history yet')}</div>
        ) : (
          sessions.map((session) => {
            const isActive = activeSessionId === session.id;
            const m = sessMeta[session.id];
            const quietMs = m?.lastAt ? now - m.lastAt : Infinity;
            // 최근 3분 안에 활동이 있으면 진행 중으로 봄 (ended_at이 잘못 남아 있어도)
            const isLive = quietMs < 3 * 60_000 || (!session.ended_at && quietMs < 30 * 60_000);
            const waiting = !!m?.waiting && quietMs < 2 * 3600_000;   // 오래된 요청은 버려진 세션으로 봄
            const meta = parseMetadata(session.metadata);
            const source = meta?.source as string | undefined;
            const cwd = meta?.cwd as string | undefined;
            const projectName = cwd?.split(/[/\\]/).filter(Boolean).pop();
            const isSim = session.id.startsWith('sim-') || source === 'simulation';
            const title = isSim ? L('연습 시뮬레이션', 'Practice simulation') : projectName || sourceKo(source) || session.id.slice(0, 8);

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
                  {waiting && (
                    <span className="ml-auto flex-shrink-0 px-1.5 py-0.5 rounded-md bg-rose-50 text-rose-600 text-[11px] font-bold animate-pulse"
                      title={L('이 세션이 내 승인이나 입력을 기다리고 있어요', 'This session is waiting for your approval or input')}>
                      {L('🙋 확인 필요', '🙋 Needs you')}
                    </span>
                  )}
                </div>
                {m?.task && (
                  <div className="text-[12px] text-slate-600 mt-1 truncate pl-[18px]" title={m.task}>📌 {m.task}</div>
                )}
                <div className="text-[12px] text-slate-400 mt-1 flex items-center gap-1.5 pl-[18px]">
                  <span>{whenKo(session.started_at)}</span>
                  <span>·</span>
                  {isLive ? (
                    <span className="text-emerald-600 font-semibold">{L('진행 중', 'In progress')}</span>
                  ) : (
                    <span>{L('끝남', 'Ended')}</span>
                  )}
                </div>
                {m?.lastAt ? (
                  <div className={`text-[11.5px] mt-0.5 pl-[18px] ${isLive && quietMs > 10 * 60_000 ? 'text-amber-600 font-semibold' : 'text-slate-400'}`}
                    title={L('이 세션의 마지막 활동', 'Last activity in this session')}>
                    {L('마지막 활동', 'Last activity')} {agoKo(m.lastAt, now)}
                  </div>
                ) : null}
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
