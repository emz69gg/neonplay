import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useStore } from '../store/AppStore';
import { GHOSTS, ghostById, ghostTimeline, suggestedGhost, type Ghost } from './typing-race/bots';
import { getRaceBackend, serverNow, type RaceBackend, type RaceGame } from './typing-race/online';
import { passage, randomPassage } from './typing-race/passages';
import { useRaceRating } from './typing-race/rating';
import { Track } from './typing-race/Track';
import { TypeBox, useTyper } from './typing-race/Typer';
import type { GameApi } from '../lib/types';
import type { GameProps } from './shared';

/* Typing Race: ranked 1v1 duels online, friendly invites, and practice against ghost racers. */

const LIMIT_S = 90;
const ACTIVE_KEY = 'neonplay:raceActive';
const REPORTED_KEY = 'neonplay:raceReported';

interface Save {
  ghost: string;
  beaten: string[];
}

const wpmOf = (chars: number, seconds: number) => (seconds > 0.5 ? Math.round(chars / 5 / (seconds / 60)) : 0);
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export default function TypingRace({ api, fresh }: GameProps) {
  const [params] = useSearchParams();
  const startOnline = !!params.get('race') || (() => {
    try {
      return !!localStorage.getItem(ACTIVE_KEY);
    } catch {
      return false;
    }
  })();
  const [mode, setMode] = useState<'bots' | 'online'>(startOnline ? 'online' : 'bots');
  return (
    <div className="mx-auto w-full max-w-3xl space-y-4">
      <div className="grid grid-cols-2 rounded-2xl bg-surface2 p-1 text-sm font-semibold" role="tablist">
        {(
          [
            ['bots', '🤖 Practice vs ghosts'],
            ['online', '🌐 Online duel'],
          ] as const
        ).map(([m, label]) => (
          <button key={m} role="tab" aria-selected={mode === m} onClick={() => setMode(m)} className={`rounded-xl px-3 py-2 transition ${mode === m ? 'bg-surface shadow' : 'text-muted hover:text-fg'}`}>
            {label}
          </button>
        ))}
      </div>
      {mode === 'bots' ? <BotRace api={api} fresh={fresh} /> : <OnlineRace api={api} joinCode={params.get('race')} />}
    </div>
  );
}

/* ---------------- shared bits ---------------- */
function Countdown({ n }: { n: number }) {
  return (
    <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center rounded-2xl bg-bg/60 backdrop-blur-[2px]">
      <span key={n} className="font-display text-7xl font-black text-neon-cyan drop-shadow-[0_0_24px_rgb(var(--neon-cyan))]" style={{ animation: 'popup .5s ease-out' }}>
        {n > 0 ? n : 'GO!'}
      </span>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-xl bg-surface2 px-3 py-2 text-center">
      <div className="text-[10px] font-semibold uppercase tracking-wide text-muted">{label}</div>
      <div className="font-mono text-lg font-bold">{value}</div>
    </div>
  );
}

/* =====================================================================
   Practice vs ghosts
   ===================================================================== */
function BotRace({ api, fresh }: { api: GameApi; fresh: boolean }) {
  const { data, settings } = useStore();
  const saved = fresh ? null : api.load<Save>();
  const [save, setSave] = useState<Save>({ ghost: saved?.ghost ?? 'g60', beaten: saved?.beaten ?? [] });
  const rating = useRaceRating();
  const ghost = ghostById(save.ghost);
  const recommended = rating && rating.games > 0 ? suggestedGhost(rating.rating) : GHOSTS.find((g) => !save.beaten.includes(g.id)) ?? GHOSTS[GHOSTS.length - 1];
  const [pno, setPno] = useState(randomPassage);
  const text = useMemo(() => passage(pno), [pno]);
  const [phase, setPhase] = useState<'ready' | 'countdown' | 'racing' | 'done'>('ready');
  const [count, setCount] = useState(3);
  const [now, setNow] = useState(0);
  const startRef = useRef(0);
  const timeline = useRef<(t: number) => number>(() => 0);
  const [result, setResult] = useState<{ win: boolean; draw: boolean; wpm: number; acc: number; ghostWpm: number; time: number } | null>(null);
  const keySound = useCallback((ok: boolean) => !ok && api.sound('error'), [api]);
  const typer = useTyper(text, keySound);

  useEffect(() => api.save(save), [api, save]);

  const start = () => {
    setPno(randomPassage());
    setResult(null);
    setPhase('countdown');
    setCount(3);
    api.sound('tick');
  };
  // countdown
  useEffect(() => {
    if (phase !== 'countdown') return;
    if (count <= 0) {
      startRef.current = performance.now();
      timeline.current = ghostTimeline(ghost, text);
      setPhase('racing');
      api.sound('level');
      return;
    }
    const t = window.setTimeout(() => {
      setCount((c) => c - 1);
      if (count > 1) api.sound('tick');
    }, 800);
    return () => window.clearTimeout(t);
  }, [phase, count, ghost, text, api]);
  // race clock
  useEffect(() => {
    if (phase !== 'racing') return;
    const t = window.setInterval(() => setNow((performance.now() - startRef.current) / 1000), 100);
    return () => window.clearInterval(t);
  }, [phase]);

  const ghostChars = phase === 'racing' || phase === 'done' ? Math.min(text.length, timeline.current(result ? result.time : now)) : 0;
  const elapsed = phase === 'racing' ? now : result?.time ?? 0;
  const myWpm = phase === 'done' && result ? result.wpm : wpmOf(typer.progress, elapsed);

  // finish conditions
  useEffect(() => {
    if (phase !== 'racing') return;
    const t = typer.done ? (typer.st.doneAt! - startRef.current) / 1000 : now;
    const gDone = timeline.current(t) >= text.length;
    if (!typer.done && !gDone && t < LIMIT_S) return;
    const win = typer.done && (!gDone || timeline.current(t - 0.001) < text.length);
    const draw = !typer.done && !gDone && typer.progress === Math.min(text.length, timeline.current(t));
    const winByProgress = !typer.done && !gDone && typer.progress > timeline.current(t);
    const r = { win: win || winByProgress, draw, wpm: wpmOf(typer.progress, t), acc: typer.accuracy, ghostWpm: wpmOf(Math.min(text.length, timeline.current(t)), t), time: t };
    setResult(r);
    setPhase('done');
    api.sound(r.win ? 'win' : 'lose');
    if (r.win && !save.beaten.includes(ghost.id)) setSave((s) => ({ ...s, beaten: [...s.beaten, ghost.id] }));
    api.finish(r.wpm, { win: r.win, draw: r.draw, activity: 'bot', bot: ghost.id, botWpm: ghost.wpm, wpm: r.wpm, accuracy: r.acc });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now, typer.done, phase]);

  const pick = (g: Ghost) => {
    if (phase === 'racing' || phase === 'countdown') return;
    setSave((s) => ({ ...s, ghost: g.id }));
    setPhase('ready');
    setResult(null);
    typer.reset();
  };

  return (
    <div className="space-y-4">
      <div>
        <div className="mb-1.5 flex items-baseline justify-between text-xs text-muted">
          <span className="font-semibold uppercase tracking-wide">Ghost racers</span>
          <span>{rating && rating.games > 0 ? <>Your race rating: <b className="text-fg">{rating.rating}</b></> : `${save.beaten.length}/${GHOSTS.length} beaten`}</span>
        </div>
        <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6" role="radiogroup" aria-label="Choose a ghost">
          {GHOSTS.map((g) => (
            <button
              key={g.id}
              role="radio"
              aria-checked={save.ghost === g.id}
              disabled={phase === 'racing' || phase === 'countdown'}
              onClick={() => pick(g)}
              className={`relative flex flex-col items-center rounded-xl border px-1 py-1.5 transition ${save.ghost === g.id ? 'border-neon-purple bg-neon-purple/10 shadow' : 'border-line bg-surface2 hover:border-neon-purple/50'}`}
            >
              {save.beaten.includes(g.id) && <span className="absolute right-1 top-0.5 text-[10px] text-emerald-500">✓</span>}
              {recommended.id === g.id && <span className="absolute left-1 top-0.5 text-[9px] font-bold text-neon-cyan">★</span>}
              <span className="text-xl leading-none">{g.emoji}</span>
              <span className="mt-0.5 text-[11px] font-semibold">{g.name}</span>
              <span className="text-[10px] text-muted">{g.wpm} WPM · {g.elo}</span>
            </button>
          ))}
        </div>
      </div>

      <Track
        racers={[
          { key: 'me', name: data.username, avatar: data.avatar, progress: typer.progress / text.length, wpm: phase === 'ready' ? null : myWpm, color: '#22d3ee', you: true, finished: typer.done },
          { key: 'ghost', name: ghost.name, emoji: ghost.emoji, progress: ghostChars / text.length, wpm: phase === 'ready' ? null : wpmOf(ghostChars, elapsed), color: '#f472b6', finished: ghostChars >= text.length, tag: `${ghost.wpm} WPM` },
        ]}
      />

      <div className="grid grid-cols-3 gap-2">
        <Stat label="WPM" value={myWpm} />
        <Stat label="Accuracy" value={`${typer.accuracy}%`} />
        <Stat label="Time" value={phase === 'racing' ? fmt(Math.max(0, LIMIT_S - now)) : phase === 'done' && result ? fmt(result.time) : '1:30'} />
      </div>

      <div className="relative">
        {phase === 'countdown' && <Countdown n={count} />}
        {phase === 'ready' ? (
          <div className="card grid place-items-center gap-3 p-8 text-center">
            <div className="text-4xl">{ghost.emoji}</div>
            <p className="max-w-md text-sm text-muted">
              Race <b className="text-fg">{ghost.name}</b> at about {ghost.wpm} WPM. Type each word exactly — wrong letters turn red until you fix them with backspace. First to the finish wins.
            </p>
            <button className="btn-primary !px-8 !py-3 !text-base" onClick={start}>
              🏁 Start race
            </button>
            {recommended.id !== ghost.id && (
              <button className="text-xs font-semibold text-neon-purple hover:underline" onClick={() => pick(recommended)}>
                {rating && rating.games > 0 ? 'Recommended for your rating' : 'Next challenge'}: {recommended.emoji} {recommended.name} ({recommended.wpm} WPM) →
              </button>
            )}
          </div>
        ) : (
          <TypeBox text={text} typer={typer} disabled={phase !== 'racing'} />
        )}
      </div>

      {phase === 'done' && result && (
        <div className={`card p-5 text-center ${result.win ? 'border-emerald-400/50' : ''}`} role="status">
          <div className="font-display text-2xl font-bold">{result.win ? `🏆 You beat ${ghost.name}!` : result.draw ? '🤝 Dead heat!' : `${ghost.emoji} ${ghost.name} wins`}</div>
          <p className="mt-1 text-sm text-muted">
            You typed <b className="text-fg">{result.wpm} WPM</b> with <b className="text-fg">{result.acc}%</b> accuracy · {ghost.name} {result.ghostWpm} WPM
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <button className="btn-primary" onClick={start}>Race again</button>
            {(() => {
              const next = GHOSTS[GHOSTS.findIndex((g) => g.id === ghost.id) + 1];
              return result.win && next ? (
                <button className="btn-ghost" onClick={() => pick(next)}>
                  Next: {next.emoji} {next.name} →
                </button>
              ) : null;
            })()}
          </div>
          {!settings.muted && <span className="sr-only">Race over</span>}
        </div>
      )}
    </div>
  );
}

/* =====================================================================
   Online duels
   ===================================================================== */
function OnlineRace({ api, joinCode }: { api: GameApi; joinCode: string | null }) {
  const { user, data, openAuth } = useStore();
  const b = useMemo<RaceBackend | null>(() => getRaceBackend(), []);
  const cloud = user?.provider === 'supabase';
  const [me, setMe] = useState<string | null>(null);
  const [race, setRace] = useState<RaceGame | null>(null);
  const raceRef = useRef<RaceGame | null>(null);
  raceRef.current = race;
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [live, setLive] = useState(false);
  const [code, setCode] = useState(joinCode ?? '');
  const [tick, setTick] = useState(0);
  const [wantRematch, setWantRematch] = useState(false);
  const rating = useRaceRating(race?.status === 'finished' ? race.id : 0);
  const text = useMemo(() => (race ? passage(race.passage) : ''), [race?.passage, race]);
  const keySound = useCallback((ok: boolean) => !ok && api.sound('error'), [api]);
  const typer = useTyper(text, keySound);
  const lastSent = useRef({ chars: -1, at: 0, inflight: false });

  const accept = useCallback((g: RaceGame | null) => {
    if (!g) return;
    const cur = raceRef.current;
    // ignore stale rows of the same race
    if (cur && cur.id === g.id && Date.parse(g.updated_at) < Date.parse(cur.updated_at)) return;
    setRace(g);
    try {
      if (g.status === 'waiting' || g.status === 'active') localStorage.setItem(ACTIVE_KEY, g.id);
      else localStorage.removeItem(ACTIVE_KEY);
    } catch {
      /* ignore */
    }
  }, []);

  // who am I + resume a race in progress
  useEffect(() => {
    if (!b || !cloud) return;
    let alive = true;
    b.userId().then((id) => alive && setMe(id));
    let resume: string | null = null;
    try {
      resume = localStorage.getItem(ACTIVE_KEY);
    } catch {
      /* ignore */
    }
    if (resume)
      b.get(resume)
        .then((g) => alive && g && (g.status === 'waiting' || g.status === 'active' ? accept(g) : localStorage.removeItem(ACTIVE_KEY)))
        .catch(() => {});
    return () => {
      alive = false;
    };
  }, [b, cloud, user?.id, accept]);

  // join from an invite link
  useEffect(() => {
    if (!b || !cloud || !joinCode || race) return;
    void act(() => b.join(joinCode, data.username, data.avatar));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [b, cloud, joinCode]);

  const act = async (f: () => Promise<RaceGame>) => {
    setBusy(true);
    setErr(null);
    try {
      const g = await f();
      setWantRematch(false);
      typer.reset();
      lastSent.current = { chars: -1, at: 0, inflight: false };
      accept(g);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const newPassage = () => {
    const n = randomPassage();
    return { n, len: passage(n).length };
  };
  const quick = () => {
    const p = newPassage();
    return act(() => b!.findMatch(data.username, data.avatar, p.n, p.len));
  };
  const invite = () => {
    const p = newPassage();
    return act(() => b!.createPrivate(data.username, data.avatar, p.n, p.len));
  };

  // live updates + polling fallback
  const id = race?.id;
  const status = race?.status;
  useEffect(() => {
    if (!b || !id) return;
    const off = b.subscribe(id, accept, setLive);
    return off;
  }, [b, id, accept]);
  useEffect(() => {
    if (!b || !id || status === 'finished' || status === 'cancelled') return;
    const every = status === 'waiting' ? 2500 : live ? 2500 : 900;
    const t = window.setInterval(() => {
      if (status === 'waiting') b.heartbeat(id).then(accept);
      else b.get(id).then(accept).catch(() => {});
    }, every);
    return () => window.clearInterval(t);
  }, [b, id, status, live, accept]);
  // a finished race may get a rematch invite: keep listening a little while
  useEffect(() => {
    if (!b || !id || status !== 'finished') return;
    const t = window.setInterval(() => b.get(id).then(accept).catch(() => {}), live ? 6000 : 2500);
    return () => window.clearInterval(t);
  }, [b, id, status, live, accept]);

  // clock for countdown / timer
  useEffect(() => {
    if (status !== 'active') return;
    const t = window.setInterval(() => setTick((x) => x + 1), 100);
    return () => window.clearInterval(t);
  }, [status]);

  const mine: 'p1' | 'p2' | null = race && me ? (race.p1 === me ? 'p1' : race.p2 === me ? 'p2' : null) : null;
  const theirs: 'p1' | 'p2' | null = mine === 'p1' ? 'p2' : mine === 'p2' ? 'p1' : null;
  const startMs = race?.start_at ? Date.parse(race.start_at) : 0;
  const sinceStart = race?.status === 'active' && startMs ? (serverNow() - startMs) / 1000 : 0;
  const countdown = race?.status === 'active' && sinceStart < 0 ? Math.ceil(-sinceStart) : 0;
  const racing = race?.status === 'active' && sinceStart >= 0;
  void tick;

  // send progress (one request at a time, a few times a second, plus a keep-alive)
  useEffect(() => {
    if (!b || !race || !racing || !mine) return;
    const t = window.setInterval(() => {
      const L = lastSent.current;
      if (L.inflight) return;
      const chars = typer.progress;
      const changed = chars !== L.chars;
      if (!changed && Date.now() - L.at < 3000) return;
      L.inflight = true;
      b.progress(race.id, chars, typer.st.errors)
        .then((g) => {
          L.chars = chars;
          L.at = Date.now();
          accept(g);
        })
        .catch(() => {})
        .finally(() => (L.inflight = false));
    }, 250);
    return () => window.clearInterval(t);
  }, [b, race, racing, mine, typer.progress, typer.st.errors, accept]);

  // time limit / silent opponent
  useEffect(() => {
    if (!b || !race || race.status !== 'active' || !theirs) return;
    const seen = race[`${theirs}_seen_at`];
    const silent = seen ? serverNow() - Date.parse(seen) > 16000 : false;
    if (sinceStart > LIMIT_S + 0.5 || (sinceStart > 6 && silent)) {
      if (Math.floor(sinceStart * 10) % 10 === 0) b.claim(race.id).then(accept).catch(() => {});
    }
  }, [b, race, sinceStart, theirs, accept]);

  // sounds
  const lastCount = useRef(0);
  useEffect(() => {
    if (countdown && countdown !== lastCount.current) api.sound('tick');
    if (!countdown && lastCount.current) api.sound('level');
    lastCount.current = countdown;
  }, [countdown, api]);

  // report the result once
  useEffect(() => {
    if (!race || race.status !== 'finished' || !mine) return;
    let done: string[] = [];
    try {
      done = JSON.parse(localStorage.getItem(REPORTED_KEY) ?? '[]');
    } catch {
      /* ignore */
    }
    if (done.includes(race.id)) return;
    try {
      localStorage.setItem(REPORTED_KEY, JSON.stringify([...done.slice(-30), race.id]));
    } catch {
      /* ignore */
    }
    const win = race.winner === mine;
    const draw = race.winner === 'draw';
    const myW = wpmFor(race, mine);
    api.sound(win ? 'win' : draw ? 'flip' : 'lose');
    api.finish(myW, { win, draw, activity: race.rated ? 'ranked' : 'friendly', wpm: myW, accuracy: typer.accuracy, reason: race.result_reason });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [race?.status, race?.id, mine]);

  if (!b)
    return (
      <div className="card p-6 text-center">
        <div className="text-3xl">🌐</div>
        <h3 className="mt-2 font-display text-lg font-bold">Online racing needs the server</h3>
        <p className="mt-1 text-sm text-muted">This copy of NeonPlay isn’t connected to Supabase. Practice against the ghosts meanwhile!</p>
      </div>
    );
  if (!cloud)
    return (
      <div className="card p-6 text-center">
        <div className="text-3xl">🏁</div>
        <h3 className="mt-2 font-display text-lg font-bold">Log in to race real players</h3>
        <p className="mt-1 text-sm text-muted">Ranked races change your race rating (Elo). It’s free and needs no email verification.</p>
        <div className="mt-4 flex justify-center gap-2">
          <button className="btn-primary" onClick={() => openAuth('register')}>Sign up</button>
          <button className="btn-ghost" onClick={() => openAuth('login')}>Log in</button>
        </div>
      </div>
    );

  /* ---- lobby ---- */
  if (!race || race.status === 'cancelled') {
    return (
      <div className="card space-y-4 p-5">
        <div>
          <h3 className="font-display text-xl font-bold">🏁 Online typing duel</h3>
          <p className="text-sm text-muted">Same text, two racers, live progress. First to the finish wins.</p>
        </div>
        {rating && (
          <Link to="/leaderboard?board=race" className="flex items-center justify-between rounded-xl bg-surface2 px-3 py-2 text-sm transition hover:bg-line/60">
            <span>
              🏁 Race rating <b className="ml-1 font-mono text-lg text-neon-purple">{rating.rating}</b>
              {rating.games === 0 && <span className="ml-1 text-xs text-muted">(provisional)</span>}
            </span>
            <span className="text-xs text-muted">{rating.games ? `${rating.wins}W ${rating.losses}L · best ${rating.bestWpm} WPM` : 'Win ranked races to climb'} →</span>
          </Link>
        )}
        <button className="btn-primary w-full !py-3" disabled={busy} onClick={quick}>
          {busy ? 'Please wait…' : '⚔️ Find an opponent'} <span className="text-xs font-normal opacity-80">· ranked</span>
        </button>
        <button className="btn-ghost w-full" disabled={busy} onClick={invite}>
          🔗 Invite a friend <span className="text-xs font-normal text-muted">· friendly</span>
        </button>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (code.trim()) void act(() => b.join(code.trim(), data.username, data.avatar));
          }}
        >
          <input className="input flex-1 font-mono uppercase" placeholder="Race code" value={code} maxLength={8} onChange={(e) => setCode(e.target.value)} aria-label="Race code" />
          <button className="btn-ghost" disabled={busy || !code.trim()}>Join</button>
        </form>
        {err && <p className="rounded-lg bg-rose-500/10 px-3 py-2 text-sm text-rose-400" role="alert">{err}</p>}
        <p className="text-xs text-muted">Ranked races pair you with someone close to your rating. Races where nobody types 10 characters don’t count. Leaving during a race counts as a loss.</p>
      </div>
    );
  }

  /* ---- waiting ---- */
  if (race.status === 'waiting') {
    const link = `${window.location.origin}${window.location.pathname}#/game/typerace?race=${race.code}`;
    return (
      <div className="card space-y-4 p-6 text-center">
        <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-neon-purple/30 border-t-neon-purple" />
        {race.is_private ? (
          <>
            <h3 className="font-display text-lg font-bold">Waiting for your friend…</h3>
            <p className="text-sm text-muted">Send them this link, or the code <b className="font-mono text-fg">{race.code}</b></p>
            <div className="flex gap-2">
              <input className="input flex-1 text-xs" readOnly value={link} onFocus={(e) => e.target.select()} aria-label="Invite link" />
              <button className="btn-ghost" onClick={() => navigator.clipboard?.writeText(link)}>Copy</button>
            </div>
          </>
        ) : (
          <>
            <h3 className="font-display text-lg font-bold">Looking for an opponent…</h3>
            <p className="text-sm text-muted">We’ll match you with the closest rating online. Keep this page open.</p>
          </>
        )}
        <button className="btn-ghost" onClick={() => act(() => b.leave(race.id))}>Cancel</button>
      </div>
    );
  }

  /* ---- race / results ---- */
  const opp = theirs!;
  const you = mine!;
  const myProg = Math.max(typer.progress, race[`${you}_progress`]);
  const endS = race.status === 'finished' ? Math.min(LIMIT_S, (Date.parse(race.updated_at) - startMs) / 1000) : Math.max(0, sinceStart);
  const oppWpm = race.status === 'finished' ? wpmFor(race, opp) : wpmOf(race[`${opp}_progress`], endS);
  const myWpm = race.status === 'finished' ? wpmFor(race, you) : wpmOf(myProg, endS);
  const oppName = race[`${opp}_name`] ?? 'Opponent';
  const fmtDelta = (d: number) => (d > 0 ? `+${d}` : d < 0 ? `−${-d}` : '±0');
  const myDelta = race[`${you}_delta`];
  const won = race.winner === you;
  const rematchOffered = race.status === 'finished' && !!race.rematch_id && !wantRematch;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <span>
          {race.rated ? '🏆 Ranked' : '🤝 Friendly'} · race {race.code} · <span className={live ? 'text-emerald-500' : 'text-amber-500'}>{live ? '● live' : '● syncing'}</span>
        </span>
        {race.status === 'active' && racing && (
          <button className="font-semibold text-rose-400 hover:underline" onClick={() => confirm('Leave the race? It counts as a loss.') && act(() => b.leave(race.id))}>
            Leave race
          </button>
        )}
      </div>
      <Track
        racers={[
          { key: 'me', name: data.username, avatar: data.avatar, progress: myProg / race.passage_len, wpm: racing || race.status === 'finished' ? myWpm : null, color: '#22d3ee', you: true, finished: race[`${you}_finish_ms`] !== null, tag: race[`${you}_rating`] ? String(race[`${you}_rating`]) : undefined },
          { key: 'opp', name: oppName, avatar: race[`${opp}_avatar`], progress: race[`${opp}_progress`] / race.passage_len, wpm: racing || race.status === 'finished' ? oppWpm : null, color: '#f472b6', finished: race[`${opp}_finish_ms`] !== null, tag: race[`${opp}_rating`] ? String(race[`${opp}_rating`]) : undefined },
        ]}
      />
      <div className="grid grid-cols-3 gap-2">
        <Stat label="WPM" value={myWpm} />
        <Stat label="Accuracy" value={`${typer.accuracy}%`} />
        <Stat label="Time left" value={race.status === 'active' ? fmt(Math.max(0, LIMIT_S - Math.max(0, sinceStart))) : '—'} />
      </div>
      {race.status === 'active' && (
        <div className="relative">
          {countdown > 0 && <Countdown n={countdown} />}
          <TypeBox text={text} typer={typer} disabled={!racing} />
        </div>
      )}
      {race.status === 'finished' && (
        <div className={`card p-5 text-center ${won ? 'border-emerald-400/50' : ''}`} role="status">
          <div className="font-display text-2xl font-bold">{won ? '🏆 You win!' : race.winner === 'draw' ? '🤝 Draw!' : `${oppName} wins`}</div>
          <p className="mt-1 text-sm text-muted">
            {race.result_reason === 'left' ? (won ? `${oppName} left the race. ` : 'You left the race. ') : race.result_reason === 'abandoned' ? (won ? `${oppName} disconnected. ` : 'You were disconnected. ') : race.result_reason === 'time' ? 'Time ran out — furthest along wins. ' : ''}
            You <b className="text-fg">{myWpm} WPM</b> · {oppName} {oppWpm} WPM
          </p>
          {race.rated && myDelta !== null && (
            <p className="mt-2 text-sm">
              Rating <b className="font-mono">{(race[`${you}_rating`] ?? 1200) + myDelta}</b>{' '}
              <span className={`font-mono font-bold ${myDelta > 0 ? 'text-emerald-500' : myDelta < 0 ? 'text-rose-500' : 'text-muted'}`}>({fmtDelta(myDelta)})</span>
            </p>
          )}
          {race.rated && myDelta === null && <p className="mt-2 text-sm text-muted">Unrated — nobody typed enough for it to count.</p>}
          {rematchOffered && <p className="mt-3 rounded-lg bg-neon-purple/15 px-3 py-2 text-sm font-semibold">🔁 {oppName} wants a rematch!</p>}
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <button
              className="btn-primary"
              disabled={busy}
              onClick={() => {
                const p = newPassage();
                setWantRematch(true);
                void act(() => b.rematch(race.id, data.username, data.avatar, p.n, p.len));
              }}
            >
              {rematchOffered ? 'Accept rematch' : '🔁 Rematch'}
            </button>
            <button className="btn-ghost" disabled={busy} onClick={quick}>⚔️ New opponent</button>
            <button className="btn-ghost" onClick={() => setRace(null)}>Lobby</button>
          </div>
          {err && <p className="mt-3 text-sm text-rose-400">{err}</p>}
        </div>
      )}
    </div>
  );
}

function wpmFor(r: RaceGame, who: 'p1' | 'p2') {
  const fin = r[`${who}_finish_ms`];
  if (fin) return Math.round(r.passage_len / 5 / (fin / 60000));
  const start = r.start_at ? Date.parse(r.start_at) : 0;
  const end = Math.min(LIMIT_S, (Date.parse(r.updated_at) - start) / 1000);
  return wpmOf(r[`${who}_progress`], end);
}
