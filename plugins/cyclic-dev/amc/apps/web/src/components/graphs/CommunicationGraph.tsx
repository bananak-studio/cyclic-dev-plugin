'use client';

import { useMemo, useState } from 'react';
import { agoKo } from '@/lib/describe';
import { isFinished } from '@/lib/rooms';
import { extractTalks, type Talk } from '@/lib/talk';
import { useNow, useTeam, type Member } from '@/lib/team';
import { useSessionStore } from '@/stores/session-store';
import { useUIStore } from '@/stores/ui-store';
import { L, useLang } from '@/lib/i18n';

const W = 600, H = 260, CX = W / 2, CY = H / 2;
const LIVE_MS = 90_000;                       // 이 시간 안의 대화는 선이 움직임
const KIND_KO = (k: Talk['kind']): string =>
  k === 'assign' ? L('지시', 'Assign') : k === 'message' ? L('메시지', 'Message') : L('보고', 'Report');
const KIND_COLOR: Record<Talk['kind'], string> = { assign: '#6366f1', message: '#059669', report: '#94a3b8' };

const busy = (m: Member) => m.id === 'main' || (!isFinished(m) && m.status !== 'idle');

/** 누가 누구와 이야기했나: 일하는 팀원만 점으로 놓고, 대화가 오가면 선으로 이음 */
export function CommunicationGraph(_: { worldState?: unknown }) {
  const events = useSessionStore(s => s.events);
  const { members, names } = useTeam();
  const inspectAgent = useUIStore(s => s.inspectAgent);
  const now = useNow(3000);
  const lang = useLang();
  const [showAll, setShowAll] = useState(false);
  const [hover, setHover] = useState<string | null>(null);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const talks = useMemo(() => extractTalks(events, names), [events, names, lang]);
  const visible = useMemo(() => members.filter(m => showAll || busy(m)), [members, showAll]);
  const hidden = members.length - visible.length;

  // 자리: 총괄은 가운데, 나머지는 둘레에
  const pos = useMemo(() => {
    const map = new Map<string, { x: number; y: number }>();
    const others = visible.filter(m => m.id !== 'main');
    if (visible.some(m => m.id === 'main')) map.set('main', { x: CX, y: CY });
    others.forEach((m, i) => {
      const a = -Math.PI / 2 + (2 * Math.PI * i) / Math.max(others.length, 1);
      const k = others.length > 10 && i % 2 ? 0.62 : 1;   // 사람이 많으면 안쪽·바깥쪽 두 줄로
      map.set(m.id, { x: CX + Math.cos(a) * 250 * k, y: CY + Math.sin(a) * 100 * k });
    });
    return map;
  }, [visible]);

  // 두 사람 사이의 대화를 한 선으로 묶음
  const links = useMemo(() => {
    const by = new Map<string, { a: string; b: string; n: number; last: Talk }>();
    for (const t of talks) {
      if (!pos.has(t.from) || !pos.has(t.to)) continue;
      const [a, b] = [t.from, t.to].sort();
      const k = `${a}|${b}`;
      const l = by.get(k);
      if (!l) by.set(k, { a, b, n: 1, last: t }); else { l.n++; if (t.at >= l.last.at) l.last = t; }
    }
    return Array.from(by.values());
  }, [talks, pos]);

  const recent = useMemo(() => talks.filter(t => pos.has(t.from) && pos.has(t.to)).slice(-6).reverse(), [talks, pos]);
  const byId = new Map(members.map(m => [m.id, m]));
  const label = (id: string) => byId.get(id)?.role.label ?? id;

  return (
    <section className="amc-card overflow-hidden flex flex-col" style={{ minHeight: 380 }}>
      <div className="px-5 pt-4 pb-3 border-b border-slate-100 flex items-start gap-3">
        <div className="min-w-0">
          <h3 className="amc-card-title">{L('누가 누구와 이야기했나', 'Who talked to whom')}</h3>
          <p className="text-[12px] text-slate-400">{L('지시·메시지·보고가 오가면 선이 이어지고, 방금 오간 선은 움직입니다', 'Assignments, messages and reports draw lines; recent ones animate')}</p>
        </div>
        <button onClick={() => setShowAll(v => !v)}
          className={`ml-auto flex-shrink-0 px-2.5 h-7 rounded-lg text-[12px] font-semibold ${showAll ? 'bg-indigo-50 text-indigo-700' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}>
          {showAll ? L('일하는 팀원만', 'Working only') : `${L('쉬는·끝낸 팀원도 보기', 'Show idle & finished')}${hidden ? ` (${hidden})` : ''}`}
        </button>
      </div>

      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-[260px]">
          <defs>
            {(['assign', 'message', 'report'] as const).map(k => (
              <marker key={k} id={`arr-${k}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M0,0 L10,5 L0,10 z" fill={KIND_COLOR[k]} />
              </marker>
            ))}
          </defs>
          {links.map(l => {
            const p1 = pos.get(l.last.from)!, p2 = pos.get(l.last.to)!;
            const live = now - l.last.at < LIVE_MS;
            const dx = p2.x - p1.x, dy = p2.y - p1.y, d = Math.hypot(dx, dy) || 1;
            const r = 26; // 점 테두리에서 끝나게
            const x1 = p1.x + (dx / d) * r, y1 = p1.y + (dy / d) * r, x2 = p2.x - (dx / d) * r, y2 = p2.y - (dy / d) * r;
            const hot = hover && (hover === l.a || hover === l.b);
            const color = KIND_COLOR[l.last.kind];
            return (
              <g key={`${l.a}|${l.b}`} opacity={hover && !hot ? 0.15 : 1}>
                <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={color} strokeLinecap="round"
                  strokeWidth={1.5 + Math.min(l.n, 6) * 0.6} strokeOpacity={live ? 0.95 : 0.45}
                  strokeDasharray={live ? '6 5' : undefined} markerEnd={`url(#arr-${l.last.kind})`}
                  style={live ? { animation: 'talkdash 0.8s linear infinite' } : undefined}>
                  <title>{`${label(l.last.from)} → ${label(l.last.to)} · ${KIND_KO(l.last.kind)} ${L(`${l.n}번`, `×${l.n}`)}\n${l.last.text}`}</title>
                </line>
                {l.n > 1 && (
                  <text x={(x1 + x2) / 2} y={(y1 + y2) / 2 - 4} textAnchor="middle" fontSize="10" fontWeight="700" fill={color}
                    stroke="#fff" strokeWidth="3" paintOrder="stroke">{l.n}</text>
                )}
              </g>
            );
          })}
          {visible.map(m => {
            const p = pos.get(m.id); if (!p) return null;
            const active = !isFinished(m) && (m.status === 'working' || m.status === 'waiting');
            return (
              <g key={m.id} transform={`translate(${p.x},${p.y})`} className="cursor-pointer"
                onMouseEnter={() => setHover(m.id)} onMouseLeave={() => setHover(null)} onClick={() => inspectAgent(m.id)}
                opacity={hover && hover !== m.id && !links.some(l => (l.a === hover && l.b === m.id) || (l.b === hover && l.a === m.id)) ? 0.35 : 1}>
                {active && <circle r="26" fill="none" stroke={m.role.hex} strokeOpacity="0.35" strokeWidth="2">
                  <animate attributeName="r" values="24;30;24" dur="2s" repeatCount="indefinite" />
                  <animate attributeName="stroke-opacity" values="0.4;0;0.4" dur="2s" repeatCount="indefinite" />
                </circle>}
                <circle r="22" fill="#fff" stroke={m.role.hex} strokeWidth="2.5" opacity={isFinished(m) ? 0.5 : 1} />
                <text textAnchor="middle" dominantBaseline="central" fontSize="18">{m.role.emoji}</text>
                <text y="38" textAnchor="middle" fontSize="11" fontWeight="700" fill="#334155" stroke="#fff" strokeWidth="3" paintOrder="stroke">
                  {m.role.label.length > 14 ? m.role.label.slice(0, 13) + '…' : m.role.label}
                </text>
              </g>
            );
          })}
        </svg>
        {visible.filter(m => m.id !== 'main').length === 0 && (
          <div className="absolute inset-x-0 bottom-4 text-center text-[12.5px] text-slate-400">
            {L('지금 일하는 팀원이 없어 이어진 선이 없어요', 'No one is working now, so there are no lines')}{hidden ? L(' · 오른쪽 위에서 쉬는·끝낸 팀원도 볼 수 있어요', ' · Use the top-right button to show idle & finished members') : ''}
          </div>
        )}
      </div>

      {/* 최근 대화 */}
      <div className="border-t border-slate-100 px-5 py-2.5 space-y-1">
        <div className="flex items-center gap-3 text-[11px] text-slate-400 mb-1">
          <span className="font-semibold text-slate-500">{L('최근 대화', 'Recent talk')}</span>
          {(['assign', 'message', 'report'] as const).map(k => (
            <span key={k} className="flex items-center gap-1"><span className="w-3 h-0.5 rounded" style={{ background: KIND_COLOR[k] }} />{KIND_KO(k)}</span>
          ))}
        </div>
        {recent.length === 0 ? (
          <div className="text-[12px] text-slate-400 py-1">{L('아직 오간 대화가 없어요', 'No conversations yet')}</div>
        ) : recent.map((t, i) => (
          <div key={i} className="flex items-baseline gap-2 text-[12.5px] min-w-0">
            <span className="flex-shrink-0 text-[10.5px] font-bold px-1.5 rounded" style={{ color: KIND_COLOR[t.kind], background: KIND_COLOR[t.kind] + '14' }}>{KIND_KO(t.kind)}</span>
            <span className="flex-shrink-0 font-semibold text-slate-700">{label(t.from)} → {label(t.to)}</span>
            <span className="truncate text-slate-500">{t.text}</span>
            <span className="ml-auto flex-shrink-0 text-[11px] text-slate-400">{agoKo(new Date(t.at).toISOString(), now)}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
