'use client';

import type { WorldState } from '@amc/simulation-engine';
import { L } from '@/lib/i18n';

interface FileActivityInspectorProps {
  worldState: WorldState;
}

/** 팀이 손댄 파일 (최근에 건드린 것일수록 진하게) */
export function FileActivityInspector({ worldState }: FileActivityInspectorProps) {
  const files = Array.from(worldState.fileNodes.values())
    .sort((a, b) => b.glowIntensity - a.glowIntensity);
  const max = Math.max(1, ...files.map(f => f.editCount));

  return (
    <section className="amc-card flex flex-col" style={{ height: 380 }}>
      <div className="px-5 pt-4 pb-3 border-b border-slate-100">
        <h3 className="amc-card-title">{L('손댄 파일', 'Touched files')}</h3>
        <p className="text-[12px] text-slate-400">{L('최근에 건드린 파일일수록 위에, 진하게', 'Most recently touched files appear on top and darker')}</p>
      </div>

      {files.length === 0 ? (
        <div className="text-[13px] text-slate-400 text-center py-10">{L('아직 손댄 파일이 없습니다', 'No files touched yet')}</div>
      ) : (
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2.5">
          {files.map((file) => {
            const name = file.path.split(/[/\\]/).pop() ?? file.path;
            const dir = file.path.slice(0, Math.max(0, file.path.length - name.length)).replace(/\\/g, '/');
            return (
              <div key={file.path} title={file.path}>
                <div className="flex items-center gap-2 text-[13px]">
                  <span style={{ opacity: 0.35 + file.glowIntensity * 0.65 }}>📄</span>
                  <span className="font-semibold text-slate-700 truncate">{name}</span>
                  <span className="text-[11px] text-slate-400 truncate flex-1">{dir.slice(-40)}</span>
                  <span className="text-[12px] text-slate-500 flex-shrink-0">{L(`${file.editCount}회`, `${file.editCount}×`)}</span>
                </div>
                <div className="mt-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                  <div className="h-full rounded-full bg-gradient-to-r from-amber-300 to-orange-500"
                    style={{ width: `${(file.editCount / max) * 100}%`, opacity: 0.4 + file.glowIntensity * 0.6 }} />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
