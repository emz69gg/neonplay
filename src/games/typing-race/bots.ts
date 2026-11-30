/* Practice "ghost" racers, each typing at a steady-ish speed with human-like hiccups. */

export interface Ghost {
  id: string;
  name: string;
  emoji: string;
  wpm: number;
  elo: number;
  /** chance per word of a typo pause */
  slip: number;
}
export const GHOSTS: Ghost[] = [
  { id: 'g30', name: 'Snail', emoji: '🐌', wpm: 30, elo: 600, slip: 0.18 },
  { id: 'g45', name: 'Pigeon', emoji: '🐦', wpm: 45, elo: 900, slip: 0.14 },
  { id: 'g60', name: 'Fox', emoji: '🦊', wpm: 60, elo: 1200, slip: 0.1 },
  { id: 'g75', name: 'Cheetah', emoji: '🐆', wpm: 75, elo: 1500, slip: 0.08 },
  { id: 'g90', name: 'Falcon', emoji: '🦅', wpm: 90, elo: 1800, slip: 0.06 },
  { id: 'g110', name: 'Phantom', emoji: '👻', wpm: 110, elo: 2000, slip: 0.04 },
];
export const ghostById = (id: string | undefined) => GHOSTS.find((g) => g.id === id) ?? GHOSTS[2];
export function suggestedGhost(rating: number) {
  return GHOSTS.reduce((b, g) => (Math.abs(g.elo - (rating + 100)) < Math.abs(b.elo - (rating + 100)) ? g : b), GHOSTS[0]);
}

/** A ghost's typing over time: returns chars typed after t seconds (precomputed per race). */
export function ghostTimeline(ghost: Ghost, text: string, seed = Math.random()): (t: number) => number {
  let s = Math.floor(seed * 1e9);
  const r = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  // time at which each char is typed
  const times: number[] = [];
  let t = 0.35 + r() * 0.4; // reaction time
  const words = text.split(' ');
  for (let w = 0; w < words.length; w++) {
    // each word at a slightly different pace
    const pace = (ghost.wpm * 5) / 60 * (0.82 + r() * 0.36);
    if (r() < ghost.slip) t += 0.3 + r() * 0.6; // fixing a typo
    const word = words[w] + (w < words.length - 1 ? ' ' : '');
    for (let i = 0; i < word.length; i++) {
      t += 1 / pace;
      times.push(t);
    }
  }
  return (time: number) => {
    let lo = 0;
    let hi = times.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (times[mid] <= time) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
}
