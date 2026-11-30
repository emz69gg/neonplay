import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { myFriends, type Friend } from './backend';
import { useStore } from '../store/AppStore';

/* Shared friends list (one fetch for the whole app, refreshed every minute while signed in). */
let state: { list: Friend[]; loaded: boolean; error: string | null } = { list: [], loaded: false, error: null };
const subs = new Set<() => void>();
const set = (s: typeof state) => {
  state = s;
  subs.forEach((f) => f());
};
let inflight: Promise<void> | null = null;
export function refreshFriends() {
  if (inflight) return inflight;
  inflight = myFriends()
    .then((list) => set({ list, loaded: true, error: null }))
    .catch((e: Error) => set({ ...state, loaded: true, error: e.message }))
    .finally(() => (inflight = null));
  return inflight;
}

export function useFriends() {
  const { user } = useStore();
  const cloud = user?.provider === 'supabase';
  const snap = useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => state,
  );
  useEffect(() => {
    if (!cloud) {
      set({ list: [], loaded: false, error: null });
      return;
    }
    void refreshFriends();
    const t = window.setInterval(() => void refreshFriends(), 60000);
    return () => window.clearInterval(t);
  }, [cloud, user?.id]);
  const refresh = useCallback(() => refreshFriends(), []);
  const accepted = snap.list.filter((f) => f.status === 'accepted');
  const incoming = snap.list.filter((f) => f.status === 'pending' && !f.outgoing);
  const outgoing = snap.list.filter((f) => f.status === 'pending' && f.outgoing);
  return { cloud, ...snap, accepted, incoming, outgoing, refresh };
}

export function lastSeenText(iso: string | null) {
  if (!iso) return 'a while ago';
  const s = (Date.now() - Date.parse(iso)) / 1000;
  if (s < 120) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}
