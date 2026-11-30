import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

/* Typing engine: the current word must be typed exactly before moving on;
   wrong letters show red until they are fixed with backspace. */

export interface TyperState {
  pos: number; // start of the current word in the text
  buffer: string;
  keys: number;
  correct: number;
  errors: number;
  startedAt: number | null;
  doneAt: number | null;
}
const fresh = (): TyperState => ({ pos: 0, buffer: '', keys: 0, correct: 0, errors: 0, startedAt: null, doneAt: null });

export function useTyper(text: string, onKeySound?: (ok: boolean) => void) {
  const [st, setSt] = useState<TyperState>(fresh);
  const ref = useRef(st);
  ref.current = st;
  useEffect(() => setSt(fresh()), [text]);

  const target = useMemo(() => {
    const end = text.indexOf(' ', st.pos);
    return end === -1 ? text.slice(st.pos) : text.slice(st.pos, end + 1);
  }, [text, st.pos]);

  const prefix = useMemo(() => {
    let i = 0;
    while (i < st.buffer.length && st.buffer[i] === target[i]) i++;
    return i;
  }, [st.buffer, target]);

  const onInput = useCallback(
    (value: string) => {
      const s = ref.current;
      if (s.doneAt) return;
      const end = text.indexOf(' ', s.pos);
      const tgt = end === -1 ? text.slice(s.pos) : text.slice(s.pos, end + 1);
      let next = value.slice(0, tgt.length + 8);
      let { keys, correct, errors } = s;
      if (next.length > s.buffer.length) {
        // count new keystrokes, each right or wrong at its place
        let okPrefix = 0;
        while (okPrefix < s.buffer.length && s.buffer[okPrefix] === tgt[okPrefix]) okPrefix++;
        for (let i = s.buffer.length; i < next.length; i++) {
          keys++;
          const ok = okPrefix === i && next[i] === tgt[i];
          if (ok) {
            correct++;
            okPrefix++;
          } else errors++;
          onKeySound?.(ok);
        }
      }
      const startedAt = s.startedAt ?? performance.now();
      let pos = s.pos;
      let doneAt: number | null = null;
      if (next === tgt) {
        pos += tgt.length;
        next = '';
        if (pos >= text.length) doneAt = performance.now();
      }
      setSt({ pos, buffer: next, keys, correct, errors, startedAt, doneAt });
    },
    [text, onKeySound],
  );

  const progress = Math.min(text.length, st.pos + prefix);
  const elapsed = st.startedAt ? ((st.doneAt ?? performance.now()) - st.startedAt) / 1000 : 0;
  const wpm = elapsed > 0.5 ? Math.round(progress / 5 / (elapsed / 60)) : 0;
  const accuracy = st.keys ? Math.round((st.correct / st.keys) * 100) : 100;
  return { st, target, prefix, progress, wpm, accuracy, elapsed, done: !!st.doneAt, onInput, reset: () => setSt(fresh()) };
}

export function TypeBox({ text, typer, disabled, placeholder }: { text: string; typer: ReturnType<typeof useTyper>; disabled?: boolean; placeholder?: string }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const { st, prefix } = typer;
  useEffect(() => {
    if (!disabled) inputRef.current?.focus({ preventScroll: true });
  }, [disabled]);
  const wordEnd = (() => {
    const e = text.indexOf(' ', st.pos);
    return e === -1 ? text.length : e;
  })();
  const wrongFrom = st.pos + prefix;
  const wrongTo = st.pos + st.buffer.length;
  const caret = wrongTo;
  return (
    <div className="relative" onClick={() => inputRef.current?.focus()}>
      <div
        className={`select-none rounded-2xl border-2 bg-surface2/70 p-4 font-mono text-[17px] leading-relaxed sm:p-5 sm:text-xl ${disabled ? 'border-line opacity-70' : 'border-neon-purple/50 shadow-[0_0_24px_-8px_rgb(var(--neon-purple)/.6)]'}`}
        aria-hidden
      >
        {text.split('').map((ch, i) => {
          let cls = 'text-muted/70';
          if (i < st.pos + prefix) cls = 'text-fg';
          else if (i >= wrongFrom && i < wrongTo) cls = 'rounded-sm bg-rose-500/40 text-rose-100';
          if (i >= st.pos && i < wordEnd && !(i < st.pos + prefix) && !(i >= wrongFrom && i < wrongTo)) cls += ' underline decoration-neon-cyan/70 decoration-2 underline-offset-4';
          return (
            <span key={i} className={`relative ${cls}`}>
              {i === caret && !typer.done && !disabled && <span className="absolute -left-px top-[10%] h-[80%] w-0.5 animate-pulse bg-neon-cyan" />}
              {ch}
            </span>
          );
        })}
        {wrongTo > text.length && <span className="rounded-sm bg-rose-500/40 text-rose-100">{st.buffer.slice(text.length - st.pos)}</span>}
      </div>
      <input
        ref={inputRef}
        value={st.buffer}
        onChange={(e) => typer.onInput(e.target.value)}
        onPaste={(e) => e.preventDefault()}
        disabled={disabled || typer.done}
        className="absolute inset-0 h-full w-full cursor-text opacity-0"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        aria-label={placeholder ?? 'Type the text here'}
      />
    </div>
  );
}
