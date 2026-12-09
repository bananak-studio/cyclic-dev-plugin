'use client';

import { useEffect, useMemo, useState } from 'react';
import type { CanonicalEvent } from '@amc/shared';
import { STAGES } from '@/lib/describe';
import { buildHistory, forecast, minKo, taskLines, type History } from '@/lib/forecast';
import { isFinished } from '@/lib/rooms';
import { useNow, useTeam } from '@/lib/team';
import { L, N, useLang } from '@/lib/i18n';
import { useSessionStore } from '@/stores/session-store';

const BRIDGE = process.env.NEXT_PUBLIC_BRIDGE_URL ?? 'http://localhost:4700';
const LABEL = Object.fromEntries(STAGES.map(s => [s.key, s])) as Record<string, (typeof STAGES)[number]>;

/** 지난 작업들의 지시 기록 (5분마다 갱신) */
function useHistoryEvents() {
  const [evs, setEvs] = useState<CanonicalEvent[]>([]);
  useEffect(() => {
    let alive = true;
    const load = () => fetch(`${BRIDGE}/api/events?type=agent_message_sent&limit=5000`)
      .then(r => r.json()).then(j => { if (alive && Array.isArray(j)) setEvs(j); }).catch(() => {});
    load();
    const t = setInterval(load, 5 * 60_000);
    return () => { alive = false; clearInterval(t); };
  }, []);
  return evs;
}

const clock = (t: number) => new Date(t).toLocaleTimeString(L('ko-KR', 'en-US'), { hour: '2-digit', minute: '2-digit' });

/** 일을 시킨 사람 입장: 언제쯤 끝나는지, 내가 붙잡고 있는 시간은 얼마인지 */
export function ForecastCard() {
  const events = useSessionStore(s => s.events);
  const sessionId = useSessionStore(s => s.activeSessionId);
  const { members, progress } = useTeam();
  const hist = useHistoryEvents();
  const now = useNow(15_000);
  const lang = useLang();

  const history: History = useMemo(() => {
    const lines = taskLines(hist);
    const cur = taskLines(events).at(-1);
    return buildHistory(lines, cur && sessionId ? { session: sessionId, task: cur.task } : undefined);
  }, [hist, events, sessionId, lang]);

  const f = useMemo(() => forecast(events, history, now), [events, history, now]);
  if (!f) return null;

  const busy = members.filter(m => m.id !== 'main' && !isFinished(m)).length;
  // 일하는 팀원이 없고, 팀원 활동이 끊긴 지 꽤 됐으면 그 작업은 끝난 것으로 봄 (총괄이 나와 다른 얘기를 하는 중일 수 있음)
  const subSilent = now - f.lastSubAt;
  const finished = busy === 0 && (subSilent > 20 * 60_000 || (!progress.needsHuman && f.silentMs > 3 * 60_000));
  const span = finished ? f.lastSubAt - (now - f.totalElapsed) : f.totalElapsed;
  const wait = finished ? f.taskWaitMs : f.waitMs;
  const waitShare = span > 0 ? Math.round((wait / span) * 100) : 0;
  const maxMs = Math.max(...f.steps.map(s => s.ms), 1);

  return (
    <section className="rounded-2xl bg-white ring-1 ring-slate-200/70 shadow-[0_1px_2px_rgba(15,23,42,0.04)] px-5 py-4">
      <div className="flex flex-wrap items-start gap-x-6 gap-y-3">
        {/* 큰 숫자 */}
        <div className="min-w-[180px]">
          <div className="text-[12px] font-semibold text-slate-400">⏱️ {finished ? L('걸린 시간', 'Time taken') : L('예상 남은 시간', 'Est. time left')}</div>
          {finished ? (
            <div className="text-[26px] font-extrabold text-emerald-600 leading-tight">{minKo(span)}</div>
          ) : (
            <>
              <div className="text-[26px] font-extrabold text-slate-900 leading-tight">{L(`약 ${minKo(f.remaining)}`, `About ${minKo(f.remaining)}`)}</div>
              <div className="text-[12.5px] text-slate-500">{L(`${clock(now + f.remaining)}쯤 끝날 것 같아요`, `Should finish around ${clock(now + f.remaining)}`)}</div>
            </>
          )}
        </div>

        {/* 한 줄 설명들 */}
        <div className="flex-1 min-w-[260px] space-y-1.5 text-[13px] text-slate-600">
          {finished ? (
            lang === 'en'
              ? <div>✅ <b className="text-slate-800">{f.task}</b> looks finished as of {clock(f.lastSubAt)}.</div>
              : <div>✅ <b className="text-slate-800">{f.task}</b> 작업은 {clock(f.lastSubAt)}에 끝난 것으로 보여요.</div>
          ) : (
            <div>
              {lang === 'en'
                ? <>{LABEL[f.stage].emoji} In <b className="text-slate-800">{LABEL[f.stage].label}</b> for {minKo(f.stageElapsed)}</>
                : <>{LABEL[f.stage].emoji} 지금 <b className="text-slate-800">{LABEL[f.stage].label}</b> 단계 {minKo(f.stageElapsed)}째</>}
              {f.overdue && <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 text-[11.5px] font-semibold">{L('평소보다 오래 걸리는 중', 'Taking longer than usual')}</span>}
            </div>
          )}
          <div>
            🙋 {finished ? L('그중 내 승인을 기다린 시간', 'Of that, waiting on my approval') : L('내 승인을 기다린 시간', 'Waiting on my approval')} <b className={wait > 60_000 ? 'text-rose-600' : 'text-slate-800'}>{minKo(wait)}</b>
            <span className="text-slate-400">{L(` (전체 ${minKo(span)} 중 ${waitShare}%)`, ` (${waitShare}% of ${minKo(span)})`)}</span>
            {f.waiting && !finished && <span className="ml-1.5 px-1.5 py-0.5 rounded bg-rose-50 text-rose-600 text-[11.5px] font-semibold animate-pulse">{L('지금 기다리는 중', 'Waiting now')}</span>}
          </div>
          {!finished && f.reworkRate > 0 && (
            <div className="text-slate-500">↩️ {L(`반려가 나오면 약 ${minKo(f.reworkMs)} 더 걸려요 (지난 작업의 ${Math.round(f.reworkRate * 100)}%가 반려됨)`, `A rejection adds about ${minKo(f.reworkMs)} (${Math.round(f.reworkRate * 100)}% of past tasks were rejected)`)}</div>
          )}
          {!finished && !f.waiting && busy > 0 && f.silentMs > 5 * 60_000 && (
            <div className="text-amber-700 font-semibold">⚠️ {L(`${minKo(f.silentMs)}째 아무 활동이 없어요. Claude 화면을 확인해 보세요.`, `No activity for ${minKo(f.silentMs)}. Check the Claude window.`)}</div>
          )}
        </div>
      </div>

      {/* 단계별 시간 막대 */}
      <div className="mt-3.5 flex items-end gap-1.5">
        {(finished ? f.steps.filter(s => s.state !== 'next').map(s => s.state === 'cur' ? { ...s, state: 'done' as const, ms: f.lastSubAt - (now - f.stageElapsed) } : s) : f.steps).map(s => (
          <div key={s.stage} className="flex-1 min-w-0" style={{ flexGrow: Math.max(s.ms / maxMs, 0.35) }}>
            <div className={`h-2 rounded-full ${s.state === 'done' ? 'bg-emerald-400' : s.state === 'cur' ? 'bg-gradient-to-r from-indigo-500 to-violet-500' : 'bg-slate-200'}`} />
            <div className={`mt-1 text-[11.5px] truncate ${s.state === 'cur' ? 'text-indigo-700 font-bold' : 'text-slate-400'}`}>
              {LABEL[s.stage].emoji} {LABEL[s.stage].label} · {s.state === 'done' ? minKo(s.ms) : L(`약 ${minKo(s.ms)}`, `~${minKo(s.ms)}`)}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-2 text-[11px] text-slate-400">
        {f.basis > 0
          ? L(`지난 작업 ${f.basis}건의 기록으로 어림한 값이에요. 작업이 쌓일수록 정확해집니다.`, `Estimated from ${N(f.basis, '건', 'past task')}. Gets more accurate as tasks pile up.`)
          : L('아직 지난 기록이 없어 기본값으로 어림했어요.', 'No history yet, so this uses default estimates.')}
      </div>
    </section>
  );
}
