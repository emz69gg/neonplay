import { AvatarBubble } from '../../components/ui';
import { PlayerName } from '../../components/Cosmetics';
import type { Avatar } from '../../lib/types';

export interface Racer {
  key: string;
  name: string;
  avatar?: Avatar | null;
  emoji?: string;
  progress: number; // 0..1
  wpm?: number | null;
  color: string;
  you?: boolean;
  finished?: boolean;
  tag?: string;
}

/** Neon lanes with a glowing car per racer. */
export function Track({ racers }: { racers: Racer[] }) {
  return (
    <div className="space-y-2 rounded-2xl border border-line bg-[#07051a] p-3 sm:p-4">
      {racers.map((r) => (
        <div key={r.key}>
          <div className="mb-1 flex items-center justify-between gap-2 text-xs">
            <span className="flex min-w-0 items-center gap-2 font-semibold text-white">
              {r.avatar ? <AvatarBubble avatar={{ ...r.avatar, pet: undefined, frame: undefined }} size={20} /> : <span className="text-base leading-none">{r.emoji}</span>}
              <PlayerName name={r.name} avatar={r.avatar} />
              {r.you && <span className="text-[10px] font-bold uppercase text-white/50">you</span>}
              {r.tag && <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-white/70">{r.tag}</span>}
            </span>
            <span className="shrink-0 font-mono text-white/70">{r.finished ? '🏁 ' : ''}{r.wpm ? `${r.wpm} WPM` : ''}</span>
          </div>
          <div className="relative h-9 overflow-hidden rounded-xl bg-white/[.04]" style={{ boxShadow: `inset 0 0 0 1px ${r.color}33` }}>
            {/* lane dashes */}
            <div className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2" style={{ backgroundImage: `repeating-linear-gradient(90deg, ${r.color}55 0 14px, transparent 14px 28px)` }} />
            {/* finish line */}
            <div className="absolute inset-y-0 right-1 w-2" style={{ backgroundImage: 'repeating-linear-gradient(0deg,#fff 0 4px,#000 4px 8px)', opacity: 0.6 }} />
            {/* trail */}
            <div className="absolute inset-y-2 left-0 rounded-full transition-[width] duration-200 ease-out" style={{ width: `calc(${(r.progress * 100).toFixed(2)}% * 0.93)`, background: `linear-gradient(90deg, transparent, ${r.color}66)` }} />
            {/* car */}
            <div className="absolute top-1/2 -translate-y-1/2 transition-[left] duration-200 ease-out" style={{ left: `calc(${(r.progress * 93).toFixed(2)}% )` }}>
              <svg width="38" height="20" viewBox="0 0 38 20" style={{ filter: `drop-shadow(0 0 6px ${r.color})` }}>
                <path d="M2 13 L6 6 Q8 4 12 4 L24 4 Q28 4 31 8 L36 11 Q37 15 34 15 L4 15 Q1 15 2 13 Z" fill="#120d24" stroke={r.color} strokeWidth="1.6" />
                <path d="M11 6 L23 6 L27 10 L9 10 Z" fill={r.color} opacity=".55" />
                <circle cx="10" cy="15.5" r="2.6" fill="#0b0716" stroke={r.color} strokeWidth="1" />
                <circle cx="28" cy="15.5" r="2.6" fill="#0b0716" stroke={r.color} strokeWidth="1" />
                <rect x="34" y="10" width="3" height="2" fill="#fef9c3" />
              </svg>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
