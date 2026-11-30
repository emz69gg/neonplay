/* Original sentences written for NeonPlay (no quoted or copyrighted text).
   A race text is 2–4 of them, chosen by a passage number so both racers get the same one. */

const SENTENCES = [
  'The neon sign above the noodle bar flickered twice and then settled into a steady pink glow.',
  'Rain drummed on the metal roof while the city hummed somewhere far below.',
  'She saved her progress, stretched her fingers, and started the final level again.',
  'A tiny robot rolled across the kitchen floor looking for crumbs to collect.',
  'The train arrived exactly on time, which surprised everyone on the platform.',
  'Every great high score begins with a single careful keystroke.',
  'The old arcade machine still worked if you knew exactly where to tap it.',
  'Bright lanterns floated over the river as the festival music grew louder.',
  'He packed a sandwich, a flashlight, and far too many spare batteries.',
  'The map was folded so many times that the roads had nearly worn away.',
  'Our team practiced every evening until the routine felt completely natural.',
  'The sunrise painted the glass towers orange, then gold, then a soft white.',
  'A friendly cat followed us all the way from the bus stop to the front door.',
  'The scientist double checked her notes before pressing the green button.',
  'Typing quickly is useful, but typing accurately is what really wins races.',
  'Snow covered the quiet street, and every footstep made a soft crunch.',
  'The drone hovered for a moment, scanned the crowd, and drifted away.',
  'We found a secret passage behind the bookshelf in the old library.',
  'The coffee machine made a dramatic noise but produced only warm water.',
  'Stars filled the sky once the city lights went dark for the night.',
  'Her bike had a bell that played a cheerful little melody.',
  'The puzzle looked impossible until someone turned it upside down.',
  'A gentle breeze carried the smell of fresh bread down the alley.',
  'The chess club met every Thursday in the room above the bakery.',
  'Thunder rolled over the hills while the lights blinked inside the cabin.',
  'He wrote a list of goals and stuck it right above his desk.',
  'The museum had a whole room dedicated to forgotten video games.',
  'Waves crashed against the pier and sprayed salt across the boardwalk.',
  'The new phone was so thin that she was afraid to drop it.',
  'Our garden finally produced tomatoes after months of patient watering.',
  'The pilot announced that we would land twenty minutes early.',
  'A fox darted across the road and vanished into the tall grass.',
  'The library was silent except for the soft turning of pages.',
  'Every morning the baker arrived before dawn to light the ovens.',
  'The rocket rose slowly at first and then disappeared into the clouds.',
  'Someone left a mysterious note under the classroom door.',
  'The hiking trail climbed steeply before opening onto a wide meadow.',
  'He laughed so hard that he nearly fell off the couch.',
  'The streetlights turned on one by one as evening arrived.',
  'A long queue formed outside the shop on the day of the big release.',
  'Her headphones blocked out the noise of the busy train station.',
  'The robot learned to stack blocks after hundreds of clumsy attempts.',
  'Clouds raced across the sky as the wind picked up speed.',
  'The detective noticed a small detail that everyone else had missed.',
  'Fresh paint made the tiny apartment feel bright and welcoming.',
  'A marching band played in the park every Sunday afternoon.',
  'The keyboard clicked softly as she finished the last paragraph.',
  'Two squirrels argued loudly over a single acorn.',
  'The bridge lit up in shifting colors after sunset.',
  'Our neighbor grows enormous sunflowers along the fence.',
  'The submarine descended slowly into the dark blue water.',
  'He solved the riddle just seconds before the timer ran out.',
  'Warm soup and a good book are perfect on a rainy day.',
  'The mountain village was famous for its honey and cheese.',
  'A shooting star streaked across the sky above the campsite.',
  'The scoreboard flashed as the crowd jumped to its feet.',
  'Her grandmother taught her how to fold paper cranes.',
  'The elevator stopped on every single floor that morning.',
  'Lightning lit up the room for a brief and dazzling moment.',
  'The courier weaved through traffic with a package under his arm.',
  'Bright murals covered every wall along the narrow street.',
  'The orchestra tuned their instruments while the hall filled up.',
  'A curious penguin waddled right up to the camera.',
  'The spaceship computer politely refused to open the pod doors.',
  'We built a fort out of cushions and blankets in the living room.',
  'The farmer checked the sky and decided to harvest early.',
  'Neon reflections shimmered across the wet pavement.',
  'He forgot his umbrella and arrived completely soaked.',
  'The coach reminded everyone to breathe and stay calm.',
  'A hidden door opened when she pressed the third brick.',
  'The festival ended with fireworks over the harbor.',
  'Each new level of the game added a strange new rule.',
  'The bakery window was full of colorful cakes and pastries.',
  'Our class planted a tree that will outlive all of us.',
  'The radio crackled before a calm voice began to speak.',
  'A hot air balloon drifted lazily over the valley.',
  'The lighthouse beam swept across the dark and restless sea.',
  'She practiced the piano piece until her fingers ached.',
  'The tram rattled past the old clock tower right on schedule.',
  'Glowing jellyfish pulsed gently in the giant aquarium.',
  'He checked the weather twice before planning the picnic.',
  'The robot vacuum got stuck under the sofa again.',
  'A cheerful street musician played for anyone who stopped.',
  'The canyon walls glowed red in the late afternoon sun.',
  'Our team captain gave a short speech before the final match.',
  'The candle flickered as the door creaked slowly open.',
  'A flock of birds formed a perfect arrow across the sky.',
  'The inventor sketched ideas on every napkin she could find.',
  'Steam rose from the cups as the friends shared their stories.',
  'The hidden treasure turned out to be a box of old letters.',
  'Every pixel on the giant screen seemed to sparkle.',
  'The night market smelled of spices, sugar, and grilled corn.',
  'A sleepy dog stretched out in a patch of warm sunlight.',
  'The race car roared past the stands in a blur of color.',
  'He kept a journal of every place he had ever visited.',
  'The castle stood on a rocky island surrounded by fog.',
  'Quiet focus turned a nervous beginner into a calm champion.',
  'The vending machine dropped two snacks instead of one.',
  'Her laugh echoed across the empty gymnasium.',
  'The satellite sent back a clear photo of the swirling storm.',
  'Freshly fallen leaves crunched under our boots.',
  'The cafe served pancakes shaped like tiny spaceships.',
  'A gust of wind stole the hat right off his head.',
  'The robot waved goodbye and rolled into the sunset.',
  'Our boat bobbed gently as the tide came in.',
  'The teacher drew a giant map of the world on the board.',
  'He practiced his speech in front of the bathroom mirror.',
  'The city skyline looked like a circuit board from above.',
  'A rainbow appeared just as the rain began to stop.',
  'The tiny kitten fell asleep inside an empty shoe box.',
  'The final checkpoint glowed bright cyan at the end of the road.',
  'She organized her bookshelf by the color of each cover.',
  'The drummer counted to four and the whole band began.',
  'A paper plane glided across the classroom and landed perfectly.',
  'The ice rink was crowded with skaters of every age.',
  'He wrapped the gift in newspaper and tied it with string.',
  'The volcano rumbled but stayed asleep for another year.',
  'Bright kites danced high above the sandy beach.',
  'The old map led them to a meadow full of wildflowers.',
  'Her new keyboard made every word feel a little faster.',
  'The submarine sonar pinged softly in the deep silence.',
  'Lanterns lined the path that wound through the garden.',
  'The crowd cheered as the underdog crossed the finish line first.',
  'A clever raccoon figured out how to open the trash can.',
  'The planetarium dome filled with swirling galaxies.',
  'He fixed the bicycle chain with nothing but a paper clip.',
  'Morning fog rolled slowly across the quiet harbor.',
  'The comic store had a whole wall of rare first issues.',
  'Every new day is another chance to beat yesterday.',
  'The astronaut floated gently past the window of the station.',
  'Fresh lemonade tasted perfect after the long bike ride.',
  'The quiz show contestant answered before the host finished.',
  'A secret garden hid behind the tall stone wall.',
  'The holograms flickered to life as the show began.',
  'She trained every day and finally ran the whole marathon.',
  'The violin solo made the entire audience fall silent.',
  'Our tent kept us dry through the noisy summer storm.',
  'The arcade tokens jingled in his pocket as he walked.',
  'A giant whale surfaced right beside the small boat.',
  'The mechanic listened carefully to the strange engine noise.',
  'Glow sticks lit up the crowd at the outdoor concert.',
  'He measured twice and cut once, just as his grandfather taught him.',
  'The cozy cabin smelled of pine needles and wood smoke.',
  'An owl watched silently from the branch of an old oak.',
  'The library card unlocked a whole universe of stories.',
  'Tiny fireflies blinked across the meadow at dusk.',
  'The champion shook hands with every player after the match.',
  'Speed comes with practice, so keep your eyes on the next word.',
  'The final sentence is always the sweetest one to type.',
];

export const PASSAGE_COUNT = 1000;

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The race text for a passage number: 25–40 words, always the same for the same number. */
export function passage(n: number): string {
  const r = rng(n * 7919 + 17);
  const picked: string[] = [];
  let words = 0;
  for (let tries = 0; tries < 40 && words < 25; tries++) {
    const s = SENTENCES[Math.floor(r() * SENTENCES.length)];
    if (picked.includes(s)) continue;
    const w = s.split(' ').length;
    if (words + w > 40) continue;
    picked.push(s);
    words += w;
  }
  return picked.join(' ');
}

export const randomPassage = () => Math.floor(Math.random() * PASSAGE_COUNT);
export const SENTENCE_COUNT = SENTENCES.length;
