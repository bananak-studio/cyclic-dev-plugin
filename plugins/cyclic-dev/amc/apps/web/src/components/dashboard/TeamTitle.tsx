'use client';

import { useState } from 'react';
import { L } from '@/lib/i18n';

/** 머리글 제목. 누르면 바로 고칠 수 있음 (Enter 저장, Esc 취소, 비우면 기본 제목) */
export function TeamTitle({ title, onSave }: { title: string; onSave: (t: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(title);

  if (editing) {
    const done = (save: boolean) => { if (save) onSave(draft); setEditing(false); };
    return (
      <input autoFocus value={draft} maxLength={40}
        onChange={e => setDraft(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter') done(true); if (e.key === 'Escape') done(false); }}
        onBlur={() => done(true)}
        placeholder={L('비우면 기본 제목', 'Leave empty for default title')}
        className="w-[min(360px,40vw)] text-[17px] font-extrabold tracking-tight text-slate-900 bg-white rounded-lg px-2 -mx-2 ring-2 ring-indigo-300 outline-none" />
    );
  }
  return (
    <button onClick={() => { setDraft(title); setEditing(true); }} title={L('눌러서 제목 바꾸기', 'Click to rename')}
      className="group flex items-center gap-1.5 min-w-0 text-left">
      <h1 className="text-[18px] font-extrabold tracking-tight text-slate-900 truncate">{title}</h1>
      <span className="text-[13px] text-slate-300 opacity-0 group-hover:opacity-100 transition-opacity">✏️</span>
    </button>
  );
}
