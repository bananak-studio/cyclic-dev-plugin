'use client';

// [local] 화면 언어 전환 버튼 (한 / EN). 알림 버튼 옆에 놓인다.
import { setLang, useLang, type Lang } from '@/lib/i18n';

const OPTS: { v: Lang; label: string; title: string }[] = [
  { v: 'ko', label: '한', title: '한국어로 보기' },
  { v: 'en', label: 'EN', title: 'Show in English' },
];

export function LangToggle() {
  const lang = useLang();
  return (
    <div className="flex items-center h-9 p-0.5 rounded-xl bg-slate-100" role="group" aria-label="Language">
      {OPTS.map(o => (
        <button key={o.v} onClick={() => setLang(o.v)} title={o.title} aria-pressed={lang === o.v}
          className={`px-2.5 h-8 text-[12px] font-bold rounded-[10px] transition-colors ${
            lang === o.v ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
