'use client';

import { useSessionStore } from '@/stores/session-store';
import { EVENT_KO, timeKo } from '@/lib/describe';
import { useMemo } from 'react';
import { L, useLang } from '@/lib/i18n';

const DOT: Record<string, string> = {
  agent_registered: '#4f46e5',
  agent_blocked: '#e11d48',
  agent_completed: '#10b981',
  tool_called: '#f59e0b',
  file_edited: '#ea580c',
  agent_message_sent: '#0ea5e9',
};

const LEGEND = ['agent_registered', 'agent_message_sent', 'tool_called', 'file_edited', 'agent_completed', 'agent_blocked'];

/** 시간 흐름에 따라 일이 몰린 구간을 점으로 */
export function TimelineBar() {
  const events = useSessionStore((s) => s.events);
  const lang = useLang();
  // [local] 점을 이벤트마다 그리면 5,000개가 매번 다시 그려져 화면이 무거워짐 → 200칸 × 종류별로 묶어 그림
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const dots = useMemo(() => {
    if (events.length < 2) return [];
    const first = new Date(events[0].timestamp).getTime();
    const span = Math.max(new Date(events[events.length - 1].timestamp).getTime() - first, 1);
    const BINS = 200;
    const map = new Map<string, { pct: number; type: string; n: number; at: string }>();
    for (const ev of events) {
      const bin = Math.min(BINS - 1, Math.floor(((new Date(ev.timestamp).getTime() - first) / span) * BINS));
      const key = `${bin}:${ev.event_type}`;
      const d = map.get(key);
      if (d) d.n++;
      else map.set(key, { pct: ((bin + 0.5) / BINS) * 100, type: ev.event_type, n: 1, at: ev.timestamp });
    }
    return Array.from(map.values());
  }, [events, lang]);

  if (events.length < 2) {
    return (
      <section className="amc-card px-5 py-4 text-[13px] text-slate-400 text-center">
        {L('기록이 쌓이면 시간 흐름이 여기에 나타납니다', 'The timeline appears here once activity builds up')}
      </section>
    );
  }

  const firstTs = new Date(events[0].timestamp).getTime();
  const lastTs = new Date(events[events.length - 1].timestamp).getTime();
  const duration = Math.max(lastTs - firstTs, 1);
  const min = Math.round(duration / 60000);

  return (
    <section className="amc-card px-5 py-4">
      <div className="flex items-center gap-3 mb-3 flex-wrap">
        <h3 className="amc-card-title">{L('시간 흐름', 'Timeline')}</h3>
        <span className="text-[12px] text-slate-400">
          {timeKo(firstTs)} ~ {timeKo(lastTs)} · {min > 0
            ? L(`약 ${min}분`, `about ${min} min`)
            : L(`약 ${Math.round(duration / 1000)}초`, `about ${Math.round(duration / 1000)} sec`)}
        </span>
        <div className="flex gap-3 ml-auto flex-wrap">
          {LEGEND.map(k => (
            <span key={k} className="inline-flex items-center gap-1 text-[11.5px] text-slate-500">
              <span className="w-2 h-2 rounded-full" style={{ background: DOT[k] }} />{EVENT_KO[k]}
            </span>
          ))}
        </div>
      </div>
      <div className="relative h-8 bg-slate-50 rounded-xl ring-1 ring-slate-100 overflow-hidden">
        {dots.map((d) => (
          <div
            key={`${d.pct}-${d.type}`}
            className="absolute top-1/2 -translate-y-1/2 w-2 h-2 rounded-full"
            style={{ left: `calc(${d.pct}% - 4px)`, backgroundColor: DOT[d.type] ?? '#cbd5e1', opacity: 0.75 }}
            title={`${EVENT_KO[d.type] ?? d.type} · ${timeKo(d.at)}${d.n > 1 ? L(` 외 ${d.n - 1}건`, ` +${d.n - 1} more`) : ''}`}
          />
        ))}
      </div>
    </section>
  );
}
