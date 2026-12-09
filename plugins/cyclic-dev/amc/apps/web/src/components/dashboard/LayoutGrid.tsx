'use client';

// [local] 가운데 카드들을 사용자가 정한 순서·너비로 배치. 편집 모드에서 끌어 옮기기, 위/아래, 너비, 숨기기.
import { useState, type ReactNode } from 'react';
import { L } from '@/lib/i18n';
import {
  moveCard, resetLayout, resolveOrder, setLayoutEditing, setSpan, shiftCard, toggleHidden,
  useLayout, useLayoutEditing, type Span,
} from '@/lib/layout';

export interface CardDef {
  id: string;
  title: () => string;
  span: Span;               // 기본 너비 (2 = 전체 폭)
  show: boolean;            // 지금 화면 보기(사무실/분석/함께)에서 쓰는 카드인지
  render: () => ReactNode;
}

export function LayoutGrid({ cards }: { cards: CardDef[] }) {
  const layout = useLayout();
  const editing = useLayoutEditing();
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);

  const defaults = cards.map(c => c.id);
  const byId = new Map(cards.map(c => [c.id, c]));
  const order = resolveOrder(defaults, layout).filter(id => byId.get(id)!.show);
  const visible = order.filter(id => !layout.hidden.includes(id));
  const shown = editing ? order : visible;

  const drop = (beforeId: string | null) => {
    if (dragId && dragId !== beforeId) moveCard(defaults, dragId, beforeId);
    setDragId(null); setOverId(null);
  };

  return (
    <>
      {editing && (
        <div className="sticky top-0 z-20 flex flex-wrap items-center gap-2 px-4 py-2.5 rounded-2xl bg-indigo-600 text-white shadow-lg">
          <span className="text-[13px] font-semibold">✏️ {L('배치 편집 중', 'Editing layout')}</span>
          <span className="text-[12px] text-indigo-100">
            {L('카드를 끌어서 옮기거나, 카드 위 버튼으로 순서·너비·숨김을 바꾸세요', 'Drag cards to move them, or use the buttons on each card')}
          </span>
          <div className="ml-auto flex gap-2">
            <button onClick={() => { if (confirm(L('배치를 처음 상태로 되돌릴까요?', 'Reset the layout to default?'))) resetLayout(); }}
              className="px-3 h-8 rounded-lg bg-white/15 hover:bg-white/25 text-[12.5px] font-semibold">
              {L('기본 배치로', 'Reset')}
            </button>
            <button onClick={() => setLayoutEditing(false)}
              className="px-3 h-8 rounded-lg bg-white text-indigo-700 hover:bg-indigo-50 text-[12.5px] font-bold">
              {L('완료', 'Done')}
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {shown.map(id => {
          const c = byId.get(id)!;
          const span = layout.span[id] ?? c.span;
          const hidden = layout.hidden.includes(id);
          const vi = visible.indexOf(id);
          const cls = span === 2 ? 'xl:col-span-2' : '';
          if (!editing) return <div key={id} className={`min-w-0 ${cls}`}>{c.render()}</div>;

          return (
            <div key={id} draggable
              onDragStart={(e) => { setDragId(id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', id); }}
              onDragEnd={() => { setDragId(null); setOverId(null); }}
              onDragOver={(e) => { if (dragId) { e.preventDefault(); setOverId(id); } }}
              onDrop={(e) => { e.preventDefault(); drop(id); }}
              className={`min-w-0 rounded-2xl border-2 border-dashed transition ${cls} ${
                overId === id && dragId !== id ? 'border-indigo-500 bg-indigo-50/60' : 'border-indigo-200'} ${dragId === id ? 'opacity-40' : ''}`}>
              <div className="flex items-center gap-1.5 px-3 py-2 cursor-grab active:cursor-grabbing select-none">
                <span className="text-slate-400 text-[15px] leading-none" aria-hidden>⠿</span>
                <span className={`text-[13px] font-bold truncate ${hidden ? 'text-slate-400 line-through' : 'text-slate-700'}`}>{c.title()}</span>
                <div className="ml-auto flex items-center gap-1">
                  <Btn title={L('위로', 'Move up')} disabled={hidden || vi <= 0} onClick={() => shiftCard(defaults, visible, id, -1)}>↑</Btn>
                  <Btn title={L('아래로', 'Move down')} disabled={hidden || vi < 0 || vi >= visible.length - 1} onClick={() => shiftCard(defaults, visible, id, 1)}>↓</Btn>
                  <Btn title={span === 2 ? L('반 폭으로 (넓은 화면에서 두 개씩 나란히)', 'Half width (side by side on wide screens)') : L('전체 폭으로', 'Full width')}
                    disabled={hidden} onClick={() => setSpan(id, span === 2 ? 1 : 2)}>
                    {span === 2 ? L('◧ 반 폭', '◧ Half') : L('▭ 전체 폭', '▭ Full')}
                  </Btn>
                  <Btn title={hidden ? L('다시 보이기', 'Show') : L('숨기기', 'Hide')} onClick={() => toggleHidden(id)}>
                    {hidden ? L('👁 보이기', '👁 Show') : L('🙈 숨기기', '🙈 Hide')}
                  </Btn>
                </div>
              </div>
              {!hidden && (
                <div className="px-2 pb-2 pointer-events-none max-h-[420px] overflow-hidden">{c.render()}</div>
              )}
            </div>
          );
        })}
        {editing && dragId && (
          <div onDragOver={(e) => { e.preventDefault(); setOverId('__end'); }} onDrop={(e) => { e.preventDefault(); drop(null); }}
            className={`xl:col-span-2 h-16 rounded-2xl border-2 border-dashed flex items-center justify-center text-[12.5px] ${
              overId === '__end' ? 'border-indigo-500 text-indigo-600 bg-indigo-50' : 'border-slate-300 text-slate-400'}`}>
            {L('여기에 놓으면 맨 아래로', 'Drop here to move to the end')}
          </div>
        )}
      </div>
    </>
  );
}

function Btn({ children, title, onClick, disabled }: { children: ReactNode; title: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button title={title} disabled={disabled} onClick={(e) => { e.stopPropagation(); onClick(); }}
      onMouseDown={(e) => e.stopPropagation()} draggable={false}
      className="px-2 h-7 rounded-lg bg-white ring-1 ring-slate-200 text-[12px] font-semibold text-slate-600 hover:bg-slate-50 hover:text-indigo-700 disabled:opacity-35 disabled:pointer-events-none">
      {children}
    </button>
  );
}
