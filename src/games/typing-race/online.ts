import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '../../lib/backend';
import type { Avatar } from '../../lib/types';

/* Online Typing Race backend (Supabase, see supabase/schema.sql section 4). */

export interface RaceGame {
  id: string;
  code: string;
  is_private: boolean;
  rated: boolean;
  status: 'waiting' | 'active' | 'finished' | 'cancelled';
  created_by: string;
  p1: string | null;
  p2: string | null;
  p1_name: string | null;
  p2_name: string | null;
  p1_avatar: Avatar | null;
  p2_avatar: Avatar | null;
  p1_rating: number | null;
  p2_rating: number | null;
  p1_delta: number | null;
  p2_delta: number | null;
  passage: number;
  passage_len: number;
  start_at: string | null;
  p1_progress: number;
  p2_progress: number;
  p1_errors: number;
  p2_errors: number;
  p1_finish_ms: number | null;
  p2_finish_ms: number | null;
  p1_seen_at: string | null;
  p2_seen_at: string | null;
  winner: 'p1' | 'p2' | 'draw' | null;
  result_reason: string | null;
  rematch_id: string | null;
  updated_at: string;
}

const friendly = (msg: string) =>
  /function .* does not exist|Could not find the function|relation .*race_games.* does not exist|schema cache/i.test(msg)
    ? 'Online racing is not set up on the server yet (run supabase/schema.sql in Supabase).'
    : msg;
const asRace = (data: unknown): RaceGame => {
  const g = (Array.isArray(data) ? data[0] : data) as RaceGame | null;
  if (!g || !g.id) throw new Error('The server did not return a race');
  return g;
};

/** Server clock offset (ms), learned from rows the server just wrote for us. */
let clockOffset = 0;
let offsetSamples = 0;
function learnClock(g: RaceGame, sentAt: number) {
  const now = Date.now();
  const server = Date.parse(g.updated_at);
  if (!Number.isFinite(server)) return;
  const sample = server - (sentAt + now) / 2;
  // ignore stale rows (another write may be older); smooth the rest
  if (Math.abs(now - sentAt) > 3000) return;
  clockOffset = offsetSamples === 0 ? sample : clockOffset * 0.7 + sample * 0.3;
  offsetSamples++;
}
export const serverNow = () => Date.now() + clockOffset;

export interface RaceBackend {
  userId: () => Promise<string | null>;
  findMatch: (name: string, avatar: Avatar, passage: number, len: number) => Promise<RaceGame>;
  createPrivate: (name: string, avatar: Avatar, passage: number, len: number) => Promise<RaceGame>;
  join: (code: string, name: string, avatar: Avatar) => Promise<RaceGame>;
  get: (id: string) => Promise<RaceGame | null>;
  progress: (id: string, chars: number, errors: number) => Promise<RaceGame>;
  claim: (id: string) => Promise<RaceGame>;
  leave: (id: string) => Promise<RaceGame>;
  heartbeat: (id: string) => Promise<RaceGame | null>;
  rematch: (id: string, name: string, avatar: Avatar, passage: number, len: number) => Promise<RaceGame>;
  subscribe: (id: string, onGame: (g: RaceGame) => void, onStatus: (live: boolean) => void) => () => void;
}

export function getRaceBackend(): RaceBackend | null {
  if (!supabase) return null;
  const sb = supabase;
  const rpc = async (fn: string, args: Record<string, unknown>) => {
    const sent = Date.now();
    const { data, error } = await sb.rpc(fn, args);
    if (error) throw new Error(friendly(error.message));
    const g = asRace(data);
    learnClock(g, sent);
    return g;
  };
  return {
    userId: async () => (await sb.auth.getUser()).data.user?.id ?? null,
    findMatch: (name, avatar, passage, len) => rpc('race_find_match', { p_name: name, p_avatar: avatar, p_passage: passage, p_len: len }),
    createPrivate: (name, avatar, passage, len) => rpc('race_new_private', { p_name: name, p_avatar: avatar, p_passage: passage, p_len: len }),
    join: (code, name, avatar) => rpc('race_join', { p_code: code, p_name: name, p_avatar: avatar }),
    get: async (id) => {
      const { data, error } = await sb.from('race_games').select('*').eq('id', id).retry(false).maybeSingle();
      if (error) throw new Error(friendly(error.message));
      return data ? asRace(data) : null;
    },
    progress: (id, chars, errors) => rpc('race_progress', { p_id: id, p_chars: chars, p_errors: errors }),
    claim: (id) => rpc('race_claim', { p_id: id }),
    leave: (id) => rpc('race_leave', { p_id: id }),
    heartbeat: async (id) => {
      try {
        return await rpc('race_heartbeat', { p_id: id });
      } catch {
        return null;
      }
    },
    rematch: (id, name, avatar, passage, len) => rpc('race_rematch', { p_id: id, p_name: name, p_avatar: avatar, p_passage: passage, p_len: len }),
    subscribe: (id, onGame, onStatus) => {
      let channel: RealtimeChannel | null = sb
        .channel(`race:${id}`)
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'race_games', filter: `id=eq.${id}` }, (payload) => {
          try {
            onGame(asRace(payload.new));
          } catch {
            /* ignore malformed payloads */
          }
        })
        .subscribe((status) => onStatus(status === 'SUBSCRIBED'));
      return () => {
        onStatus(false);
        if (channel) void sb.removeChannel(channel);
        channel = null;
      };
    },
  };
}
