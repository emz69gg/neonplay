import { useEffect, useState } from 'react';
import { raceRatingOf, supabase, type RaceRating } from '../../lib/backend';
import { useStore } from '../../store/AppStore';

/** The signed-in player's Typing Race rating, or null (guest, offline, or not set up). */
export function useRaceRating(refreshKey: unknown = 0): RaceRating | null {
  const { user } = useStore();
  const cloud = user?.provider === 'supabase';
  const [rating, setRating] = useState<RaceRating | null>(null);
  useEffect(() => {
    let alive = true;
    if (!cloud || !supabase) {
      setRating(null);
      return;
    }
    supabase.auth
      .getUser()
      .then(({ data }) => (data.user ? raceRatingOf(data.user.id) : null))
      .then((r) => alive && setRating(r))
      .catch(() => alive && setRating(null));
    return () => {
      alive = false;
    };
  }, [cloud, user?.id, refreshKey]);
  return rating;
}
