/* =====================================================================
   NEON CITY — the story.

   You are VEX, a new courier for the LUMEN LINE, an underground delivery
   crew that keeps the city's neighbourhoods supplied. HALCYON DYNAMICS owns
   the towers, the power grid and the police ("Halcyon Enforcement").
   Someone inside Halcyon has smashed a secret file into 25 data shards and
   scattered them across the city. Put them back together and you learn what
   "Project Blackout" is — before midnight comes.

   Your handler, NYX, talks to you over the radio.
   ===================================================================== */

export interface StoryStats {
  rides: number;
  deliveries: number;
  shards: number;
  medals: number;
  escapes: number;
  upgrades: number;
}

export interface Chapter {
  title: string;
  brief: string;
  goals: { label: string; done: (s: StoryStats) => boolean }[];
  outro: string;
}

export const INTRO = [
  'NEON CITY, 23:00. The rain never really stops here.',
  'Halcyon Dynamics owns the towers, the grid and the cops. Everyone else just tries to get by.',
  'You are Vex — the newest courier on the Lumen Line. Tonight, a stolen Halcyon file is about to change everything.',
];

export const CHAPTERS: Chapter[] = [
  {
    title: 'New in Town',
    brief: 'Welcome to the Lumen Line, Vex. Grab any ride in the plaza, then pick up a job from one of the yellow 📦 markers. Keep your eyes open — something weird is glowing in the alleys tonight.',
    goals: [
      { label: 'Get behind the wheel', done: (s) => s.rides >= 1 },
      { label: 'Complete a delivery', done: (s) => s.deliveries >= 1 },
      { label: 'Pick up a glowing data shard', done: (s) => s.shards >= 1 },
    ],
    outro: 'That shard you grabbed has a Halcyon seal on it. Somebody inside the company cut a secret file into pieces and hid them around the city. Hold on to it.',
  },
  {
    title: 'Making a Name',
    brief: 'Word travels fast on the Line. Run a few more jobs and show the street racers what you can do — the 🏁 gates are where reputations are made.',
    goals: [
      { label: 'Complete 3 deliveries', done: (s) => s.deliveries >= 3 },
      { label: 'Win a medal in a street sprint', done: (s) => s.medals >= 1 },
    ],
    outro: 'People are talking about you now. Good — and bad. Halcyon Enforcement has started asking about a courier collecting their shards.',
  },
  {
    title: 'Off the Grid',
    brief: 'Every shard you find is another piece of the file they call "Project Blackout". Press Q to scan for signals. If Enforcement comes after you, lose them — never let them box you in.',
    goals: [
      { label: 'Recover 8 data shards', done: (s) => s.shards >= 8 },
      { label: 'Escape a Halcyon Enforcement chase', done: (s) => s.escapes >= 1 },
    ],
    outro: 'The pieces are lining up. Blackout is about the power grid — the free neighbourhood grid the old city built. Halcyon wants it gone.',
  },
  {
    title: 'Tuned for Trouble',
    brief: 'They will be faster next time. Spend your credits at a 🔧 garage, keep the deliveries coming, and dig up more of the file.',
    goals: [
      { label: 'Install a garage upgrade', done: (s) => s.upgrades >= 1 },
      { label: 'Complete 8 deliveries', done: (s) => s.deliveries >= 8 },
      { label: 'Recover 15 data shards', done: (s) => s.shards >= 15 },
    ],
    outro: 'It is all there in the memos: at midnight Halcyon cuts the free grid, blames "the storm", and sells the power back to everyone. One last push, Vex.',
  },
  {
    title: 'Lights Out',
    brief: 'Find every last shard. With the whole file, the Lumen Line can broadcast it on every screen in the city before midnight.',
    goals: [{ label: 'Recover all 25 data shards', done: (s) => s.shards >= 25 }],
    outro: 'Broadcast sent. Every billboard in Neon City is showing Project Blackout right now. The grid stays on. Not bad for a new courier. Not bad at all.',
  },
];

/** One line of the stolen file per shard, in the order you find them. */
export const LORE = [
  'HALCYON INTERNAL — Codename: BLACKOUT. Eyes only.',
  'Memo: the old free grid powers 40% of the city. We sell 0% of it.',
  'Board note: "Free power is a market failure."',
  'Engineering: the grid has one weak point — the substation under the Plaza.',
  'Legal: if the grid fails on its own, we owe nobody anything.',
  'PR draft: "Severe storms knocked out the old network tonight."',
  'Weather desk: storms are forecast for the whole week. Convenient.',
  'Enforcement order: watch the couriers. They move everything in this city.',
  'Finance: switching the city to Halcyon Power earns 9 billion a year.',
  'Engineering: the cut-over takes exactly sixty seconds at midnight.',
  'Enforcement: the Lumen Line keeps the poorer districts running. Disrupt them.',
  'Note found in a drawer: "This is wrong. Somebody has to know." — M.',
  'M.: I split the file into 25 pieces and hid them where couriers go.',
  'M.: the docks crews always look out for each other. Trust them.',
  'Security alert: an employee has copied the BLACKOUT file. Find M.',
  'Engineering: backup generators at the hospitals were "accidentally" sold.',
  'Board note: "No one remembers a blackout after a week."',
  'M.: the park was the first place the free grid ever lit up.',
  'Enforcement: increase patrols on the highway loop. Couriers race there.',
  'PR draft 2: "Halcyon Power to the rescue — first month half price!"',
  'Engineering: the Plaza substation can broadcast to every billboard.',
  'M.: if anyone puts this file back together — broadcast it. Please.',
  'Legal: if this file leaks, BLACKOUT is over. Recover all copies.',
  'Countdown: T-minus 60 minutes to cut-over.',
  'M.: thank you, whoever you are. Keep the lights on.',
];

export interface Comm {
  id: string;
  text: string;
}
/** One-off radio lines for moments that happen outside the chapters. */
export const MOMENTS: Record<string, string> = {
  wanted: 'Halcyon Enforcement is on you! Break line of sight and keep moving — if you stop near them, they will fine you.',
  busted: 'They got you. Halcyon fines hurt, but the Line takes care of its own. Back on the road.',
  garage: 'This is Rook’s garage. Upgrades here stick to every ride you take.',
  race: 'Street sprints are how racers settle scores here. Hit every gate.',
  fragile: 'Fragile cargo pays well. Every bump comes out of your pay, though.',
  scan: 'Scanner pings the nearest shard signal. Follow the cyan marker.',
};
