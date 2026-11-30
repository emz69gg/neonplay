import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PlayerName } from '../components/Cosmetics';
import { AvatarBubble, EmptyState } from '../components/ui';
import { isCloud, removeFriend, respondFriend, sendFriendRequest, type Friend } from '../lib/backend';
import { lastSeenText, useFriends } from '../lib/friends';
import { useStore } from '../store/AppStore';

export default function Friends() {
  const { openAuth, toast, data } = useStore();
  const f = useFriends();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    document.title = 'Friends · NeonPlay';
  }, []);

  if (!isCloud)
    return (
      <div className="mx-auto max-w-3xl px-4 py-10">
        <EmptyState icon="🌐" title="Friends need the online server" desc="This copy of NeonPlay isn’t connected to Supabase." />
      </div>
    );
  if (!f.cloud)
    return (
      <div className="mx-auto max-w-3xl px-4 py-10">
        <EmptyState
          icon="👥"
          title="Log in to add friends"
          desc="Add friends by username, compare scores on friend leaderboards and see their profiles."
          action={
            <div className="flex gap-2">
              <button className="btn-primary" onClick={() => openAuth('register')}>Sign up</button>
              <button className="btn-ghost" onClick={() => openAuth('login')}>Log in</button>
            </div>
          }
        />
      </div>
    );

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const n = name.trim();
    if (!n) return;
    setBusy(true);
    setErr(null);
    try {
      const st = await sendFriendRequest(n);
      toast({ icon: st === 'accepted' ? '🤝' : '📨', title: st === 'accepted' ? `You and ${n} are now friends` : `Friend request sent to ${n}`, tone: 'success' });
      setName('');
      await f.refresh();
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const act = async (fn: () => Promise<void>, msg?: string) => {
    try {
      await fn();
      if (msg) toast({ icon: '👥', title: msg, tone: 'success' });
      await f.refresh();
    } catch (e2) {
      toast({ icon: '⚠️', title: 'Something went wrong', desc: (e2 as Error).message, tone: 'error' });
    }
  };

  const Row = ({ fr, children }: { fr: Friend; children?: React.ReactNode }) => (
    <li className="flex items-center gap-3 rounded-xl bg-surface2 px-3 py-2.5">
      <Link to={`/u/${encodeURIComponent(fr.username)}`} className="flex min-w-0 flex-1 items-center gap-3">
        <AvatarBubble avatar={fr.avatar} size={40} />
        <div className="min-w-0">
          <PlayerName name={fr.username} avatar={fr.avatar} className="font-semibold" />
          <div className="text-xs text-muted">
            Lv {fr.level} · {fr.xp.toLocaleString()} XP · active {lastSeenText(fr.lastSeen)}
          </div>
        </div>
      </Link>
      <div className="flex shrink-0 gap-1.5">{children}</div>
    </li>
  );

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6">
      <div>
        <h1 className="font-display text-3xl font-bold">👥 Friends</h1>
        <p className="mt-1 text-muted">Add players by username. Friends show up on the Friends tab of every leaderboard.</p>
      </div>

      <form onSubmit={add} className="card flex flex-col gap-2 p-4 sm:flex-row">
        <input className="input flex-1" placeholder="Username, e.g. NeonFox" value={name} maxLength={16} onChange={(e) => setName(e.target.value)} aria-label="Friend's username" />
        <button className="btn-primary" disabled={busy || !name.trim()}>{busy ? 'Sending…' : 'Send friend request'}</button>
      </form>
      {err && <p className="-mt-3 rounded-lg bg-rose-500/10 px-3 py-2 text-sm text-rose-400" role="alert">{err}</p>}
      {f.error && <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-400">{f.error}</p>}

      {f.incoming.length > 0 && (
        <section className="card p-4">
          <h2 className="mb-3 font-display text-lg font-bold">Requests for you ({f.incoming.length})</h2>
          <ul className="space-y-2">
            {f.incoming.map((fr) => (
              <Row key={fr.id} fr={fr}>
                <button className="btn-primary !px-3 !py-1.5 text-sm" onClick={() => act(() => respondFriend(fr.id, true), `You and ${fr.username} are now friends`)}>Accept</button>
                <button className="btn-ghost !px-3 !py-1.5 text-sm" onClick={() => act(() => respondFriend(fr.id, false))}>Decline</button>
              </Row>
            ))}
          </ul>
        </section>
      )}

      <section className="card p-4">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="font-display text-lg font-bold">Your friends ({f.accepted.length})</h2>
          {f.accepted.length > 0 && <Link to="/leaderboard?scope=friends" className="text-sm font-semibold text-neon-purple hover:underline">Friend leaderboard →</Link>}
        </div>
        {!f.loaded ? (
          <p className="text-sm text-muted">Loading…</p>
        ) : f.accepted.length === 0 ? (
          <p className="text-sm text-muted">No friends yet — send a request above. Your username is <b className="text-fg">{data.username}</b>, share it so others can add you.</p>
        ) : (
          <ul className="space-y-2">
            {f.accepted.map((fr) => (
              <Row key={fr.id} fr={fr}>
                <button
                  className="btn-ghost !px-3 !py-1.5 text-sm"
                  onClick={() => confirm(`Remove ${fr.username} from your friends?`) && act(() => removeFriend(fr.id), `Removed ${fr.username}`)}
                  aria-label={`Remove ${fr.username}`}
                >
                  Remove
                </button>
              </Row>
            ))}
          </ul>
        )}
      </section>

      {f.outgoing.length > 0 && (
        <section className="card p-4">
          <h2 className="mb-3 font-display text-lg font-bold">Waiting for an answer ({f.outgoing.length})</h2>
          <ul className="space-y-2">
            {f.outgoing.map((fr) => (
              <Row key={fr.id} fr={fr}>
                <button className="btn-ghost !px-3 !py-1.5 text-sm" onClick={() => act(() => removeFriend(fr.id))}>Cancel</button>
              </Row>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
