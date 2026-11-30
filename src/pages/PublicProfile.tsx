import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { bannerStyle, PlayerName } from '../components/Cosmetics';
import GameThumb from '../components/GameThumb';
import { AvatarBubble, EmptyState, XPBar } from '../components/ui';
import { isCloud, publicProfile, removeFriend, respondFriend, sendFriendRequest, type PublicProfile as PP } from '../lib/backend';
import { lastSeenText, useFriends } from '../lib/friends';
import { formatScore, GAME_MAP, isGameId } from '../lib/games';
import { ACHIEVEMENTS } from '../lib/progression';
import { useStore } from '../store/AppStore';

/* Another player's public page: look, level, ratings, best scores, achievements. */
export default function PublicProfile() {
  const { username = '' } = useParams();
  const { user, data: mine, openAuth, toast } = useStore();
  const f = useFriends();
  const [p, setP] = useState<PP | null | undefined>(undefined);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    setP(undefined);
    setErr(null);
    publicProfile(decodeURIComponent(username))
      .then((r) => alive && setP(r))
      .catch((e) => alive && setErr((e as Error).message));
    return () => {
      alive = false;
    };
  }, [username]);
  useEffect(() => {
    if (p) document.title = `${p.username} · NeonPlay`;
  }, [p]);

  if (!isCloud) return <div className="mx-auto max-w-3xl px-4 py-10"><EmptyState icon="🌐" title="Player profiles need the online server" /></div>;
  if (err) return <div className="mx-auto max-w-3xl px-4 py-10"><EmptyState icon="⚠️" title="Couldn’t load this profile" desc={err} /></div>;
  if (p === undefined) return <div className="mx-auto max-w-3xl px-4 py-10 text-center text-muted">Loading profile…</div>;
  if (p === null)
    return (
      <div className="mx-auto max-w-3xl px-4 py-10">
        <EmptyState icon="🔍" title="No such player" desc={`Nobody is called “${decodeURIComponent(username)}”.`} action={<Link to="/leaderboard" className="btn-primary">Browse leaderboards</Link>} />
      </div>
    );

  const isMe = user?.provider === 'supabase' && mine.username === p.username;
  const rel = f.list.find((x) => x.friend === p.id);
  const d = p.data;
  const unlocked = ACHIEVEMENTS.filter((a) => d.achievements[a.id]);
  const best = Object.entries(d.highScores)
    .filter(([id]) => isGameId(id))
    .map(([id, v]) => ({ g: GAME_MAP[id as keyof typeof GAME_MAP], v: v as number, plays: d.plays[id as keyof typeof d.plays] ?? 0 }))
    .sort((a, b) => b.plays - a.plays);

  const friendAction = async (fn: () => Promise<unknown>, msg: string) => {
    setBusy(true);
    try {
      await fn();
      toast({ icon: '👥', title: msg, tone: 'success' });
      await f.refresh();
    } catch (e) {
      toast({ icon: '⚠️', title: 'Something went wrong', desc: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
      <section className="card relative overflow-hidden p-6" style={bannerStyle(p.avatar.bg)}>
        <div className={`pointer-events-none absolute inset-0 ${p.avatar.bg ? 'bg-gradient-to-r from-bg/85 via-bg/55 to-bg/20' : 'bg-gradient-to-br from-neon-purple/15 via-transparent to-neon-blue/15'}`} />
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center">
          <div className="px-3 pt-4"><AvatarBubble avatar={p.avatar} size={96} ring /></div>
          <div className="min-w-0 flex-1">
            <h1 className="font-display text-3xl font-bold"><PlayerName name={p.username} avatar={p.avatar} /></h1>
            <p className="text-sm text-muted">Level {p.level} · active {lastSeenText(p.updatedAt)} · playing since {new Date(d.createdAt).toLocaleDateString()}</p>
            <div className="mt-3 max-w-md"><XPBar xp={p.xp} /></div>
          </div>
          <div className="flex flex-wrap gap-2">
            {isMe ? (
              <Link to="/profile" className="btn-ghost">Edit my profile</Link>
            ) : !f.cloud ? (
              <button className="btn-primary" onClick={() => openAuth('login')}>Log in to add friend</button>
            ) : !rel ? (
              <button className="btn-primary" disabled={busy} onClick={() => friendAction(() => sendFriendRequest(p.username), `Friend request sent to ${p.username}`)}>➕ Add friend</button>
            ) : rel.status === 'accepted' ? (
              <button className="btn-ghost" disabled={busy} onClick={() => confirm(`Remove ${p.username} from your friends?`) && friendAction(() => removeFriend(rel.id), `Removed ${p.username}`)}>✓ Friends</button>
            ) : rel.outgoing ? (
              <button className="btn-ghost" disabled={busy} onClick={() => friendAction(() => removeFriend(rel.id), 'Request cancelled')}>Request sent · cancel</button>
            ) : (
              <button className="btn-primary" disabled={busy} onClick={() => friendAction(() => respondFriend(rel.id, true), `You and ${p.username} are now friends`)}>Accept friend request</button>
            )}
          </div>
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ['🎮', 'Games played', d.totalPlays.toLocaleString()],
          ['🏅', 'Achievements', `${unlocked.length}/${ACHIEVEMENTS.length}`],
          ['♞', 'Chess rating', p.chess.games ? `${p.chess.rating}` : '—'],
          ['🏁', 'Race rating', p.race.games ? `${p.race.rating}` : '—'],
        ].map(([icon, label, v]) => (
          <div key={label} className="card p-4">
            <div className="text-xl">{icon}</div>
            <div className="text-xs text-muted">{label}</div>
            <div className="font-mono text-xl font-bold">{v}</div>
          </div>
        ))}
      </div>

      <section className="card p-5">
        <h2 className="mb-3 font-display text-lg font-bold">Best scores</h2>
        {best.length === 0 ? (
          <p className="text-sm text-muted">No scores yet.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {best.map(({ g, v, plays }) => (
              <Link key={g.id} to={`/game/${g.id}`} className="flex items-center gap-3 rounded-xl bg-surface2 p-2 transition hover:bg-line/60">
                <GameThumb id={g.id} className="h-12 w-20 shrink-0 rounded-lg" />
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold">{g.title}</div>
                  <div className="font-mono text-sm text-neon-purple">{formatScore(g, v)}</div>
                  <div className="text-[11px] text-muted">{plays} plays</div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section className="card p-5">
        <h2 className="mb-3 font-display text-lg font-bold">Achievements ({unlocked.length})</h2>
        {unlocked.length === 0 ? (
          <p className="text-sm text-muted">None yet.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {unlocked.map((a) => (
              <span key={a.id} title={`${a.title} — ${a.desc}`} className="chip !px-3 !py-1.5">
                {a.icon} {a.title}
              </span>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
