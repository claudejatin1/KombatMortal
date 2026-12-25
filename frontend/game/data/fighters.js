// Fighter definitions: stats, frame data, hitboxes and special moves. Pure data - shared by the browser and the server.
// Times are in 60 Hz frames, distances in metres, boxes are [x0, x1, y0, y1] in front of the fighter.
//   su/ac/re  startup, active, recovery      hs/bs  hit stun / block stun      kb  knock-back speed      lift  launch speed
//   hit       high | mid | low | over        react  which hurt animation the victim plays

export const REACT = { NONE: 0, HEAD: 1, HEADSPIN: 2, GUT: 3, LEG: 4, LAUNCH: 5, TRIP: 6, CRUMPLE: 7, FREEZE: 8, SHOCK: 9, SNARE: 10, BLOW: 11, SLAM: 12, BURN: 13 };
const R = REACT;

// Default frame data per slot. Each fighter overrides speed, reach, damage and feel.
const BASE = {
  lp:  { su: 5,  ac: 3, re: 8,  dmg: 26, hs: 16, bs: 11, kb: 1.5, stop: 5, hit: 'high', react: R.HEAD, h: 1.42, reach: 1.05, next: { lp: 'lp2', hp: 'hp', lk: 'lk', hk: 'hk' }, cx: 1 },
  lp2: { su: 5,  ac: 3, re: 10, dmg: 26, hs: 17, bs: 12, kb: 1.6, stop: 5, hit: 'high', react: R.HEAD, h: 1.40, reach: 1.10, next: { lp: 'lp3', hp: 'hp', lk: 'lk', hk: 'hk' }, cx: 1 },
  lp3: { su: 8,  ac: 3, re: 20, dmg: 46, hs: 26, bs: 15, kb: 3.6, stop: 9, hit: 'mid', react: R.HEADSPIN, h: 1.30, reach: 1.20, cx: 1 },
  hp:  { su: 10, ac: 3, re: 17, dmg: 60, hs: 21, bs: 15, kb: 2.6, stop: 9, hit: 'mid', react: R.HEADSPIN, h: 1.35, reach: 1.25, next: { hp: 'hp2' }, cx: 1 },
  hp2: { su: 12, ac: 4, re: 22, dmg: 66, hs: 30, bs: 16, kb: 5.2, stop: 11, hit: 'mid', react: R.BLOW, lift: 2.6, h: 1.20, reach: 1.35, cx: 1 },
  lk:  { su: 7,  ac: 3, re: 11, dmg: 32, hs: 17, bs: 12, kb: 1.9, stop: 6, hit: 'mid', react: R.GUT, h: 1.05, reach: 1.20, next: { lk: 'lk2', hk: 'hk' }, cx: 1 },
  lk2: { su: 9,  ac: 3, re: 17, dmg: 44, hs: 21, bs: 14, kb: 3.0, stop: 8, hit: 'high', react: R.HEADSPIN, h: 1.45, reach: 1.25, next: { hk: 'hk' }, cx: 1 },
  hk:  { su: 13, ac: 4, re: 20, dmg: 74, hs: 28, bs: 17, kb: 4.8, stop: 11, hit: 'high', react: R.BLOW, lift: 2.2, h: 1.40, reach: 1.40, cx: 1 },
  fhp: { su: 21, ac: 3, re: 19, dmg: 70, hs: 27, bs: 16, kb: 1.8, stop: 11, hit: 'over', react: R.CRUMPLE, h: 1.20, reach: 1.30, mvx: [[6, 20, 2.0]] },
  dlp: { su: 5,  ac: 3, re: 9,  dmg: 22, hs: 15, bs: 10, kb: 1.4, stop: 5, hit: 'mid', react: R.GUT, h: 0.85, reach: 1.05, next: { lp: 'dlp', hp: 'dhp', lk: 'dlk', hk: 'dhk' }, cx: 1, low: 1 },
  dhp: { su: 8,  ac: 5, re: 27, dmg: 72, hs: 60, bs: 14, kb: 1.5, stop: 12, hit: 'mid', react: R.LAUNCH, lift: 6.7, h: 1.45, reach: 1.02, tall: 0.85, cx: 1, jc: 1, low: 1 },
  dlk: { su: 6,  ac: 3, re: 11, dmg: 26, hs: 15, bs: 10, kb: 1.5, stop: 5, hit: 'low', react: R.LEG, h: 0.30, reach: 1.15, next: { lk: 'dlk', hk: 'dhk', hp: 'dhp' }, cx: 1, low: 1 },
  dhk: { su: 10, ac: 4, re: 24, dmg: 58, hs: 40, bs: 14, kb: 1.6, stop: 9, hit: 'low', react: R.TRIP, lift: 2.9, h: 0.22, reach: 1.45, low: 1 },
  alp: { su: 5,  ac: 5, re: 8,  dmg: 32, hs: 19, bs: 12, kb: 1.6, stop: 6, hit: 'over', react: R.HEAD, h: 1.05, reach: 0.95, air: 1, next: { lp: 'ahp', hp: 'ahp', lk: 'alk', hk: 'ahk' }, tall: 0.6 },
  alk: { su: 6,  ac: 7, re: 8,  dmg: 36, hs: 19, bs: 12, kb: 2.0, stop: 6, hit: 'over', react: R.HEAD, h: 0.75, reach: 1.10, air: 1, next: { hp: 'ahp', hk: 'ahk' }, tall: 0.6 },
  ahp: { su: 8,  ac: 5, re: 10, dmg: 56, hs: 24, bs: 15, kb: 2.2, stop: 9, hit: 'over', react: R.SLAM, h: 0.85, reach: 1.10, air: 1, tall: 0.8, spike: 1 },
  ahk: { su: 9,  ac: 6, re: 10, dmg: 60, hs: 24, bs: 15, kb: 3.4, stop: 10, hit: 'over', react: R.BLOW, lift: 1.6, h: 0.75, reach: 1.20, air: 1, tall: 0.7 },
  // universal moves
  th:  { su: 5,  ac: 2, re: 22, dmg: 110, grab: 1, reach: 0.98, dur: 66, at: 40, tvx: 3.6, tvy: 3.8, stop: 0 },
  gc:  { su: 6,  ac: 4, re: 20, dmg: 40, hs: 26, bs: 10, kb: 6.0, stop: 10, hit: 'mid', react: R.BLOW, lift: 2.0, h: 1.2, reach: 1.25, inv: [0, 9], cost: 75, name: 'GUARD BREAKER' },
};

// Projectiles / summoned hazards. follow: tracks slowly; at: 'foe' spawns under the opponent; delay: frames before it can hit.
export const PROJ = {
  crescent: { vx: 7.0, y: 1.1, w: .34, h: .75, life: 74, dmg: 76, hs: 26, bs: 16, kb: 3.6, react: R.BLOW, lift: 1.8, stop: 9 },
  kunai:    { vx: 10.5, y: 1.25, w: .30, h: .16, life: 60, dmg: 34, hs: 19, bs: 12, kb: 1.6, react: R.HEAD, stop: 5 },
  snare:    { vx: 4.6, y: 0.18, w: .45, h: .20, life: 70, dmg: 30, hs: 62, bs: 14, kb: 0, react: R.SNARE, stop: 6, ground: 1, hit: 'low' },
  fireball: { vx: 5.4, y: 1.2, w: .38, h: .38, life: 92, dmg: 84, hs: 27, bs: 17, kb: 4.0, react: R.BURN, lift: 2.0, stop: 10 },
  pillar:   { vx: 0, y: 1.0, w: .50, h: 1.15, life: 26, delay: 3, dmg: 86, hs: 60, bs: 16, kb: 1.4, react: R.BURN, lift: 6.6, stop: 11, ground: 1 },
  bolt:     { vx: 0, y: 1.4, w: .42, h: 1.6, life: 30, delay: 17, at: 'foe', dmg: 78, hs: 34, bs: 15, kb: 0.8, react: R.SHOCK, stop: 11, solid: 0 },
  arc:      { vx: 7.6, y: 1.25, w: .36, h: .30, life: 72, dmg: 92, hs: 28, bs: 18, kb: 5.0, react: R.SHOCK, lift: 1.8, stop: 12 },
  quake:    { vx: 6.2, y: 0.25, w: .48, h: .35, life: 46, dmg: 78, hs: 40, bs: 16, kb: 1.8, react: R.TRIP, lift: 3.4, stop: 9, ground: 1, hit: 'low' },
  lance:    { vx: 6.4, y: 1.2, w: .42, h: .22, life: 80, dmg: 46, hs: 66, bs: 15, kb: 0, react: R.FREEZE, stop: 9 },
  spikes:   { vx: 0, y: 0.8, w: 1.25, h: .95, life: 22, delay: 2, dmg: 84, hs: 60, bs: 16, kb: 1.8, react: R.LAUNCH, lift: 6.3, stop: 11, ground: 1, own: 1 },
  icewall:  { vx: 0, y: 0.95, w: .30, h: .95, life: 130, delay: 6, dmg: 40, hs: 58, bs: 14, kb: 0, react: R.FREEZE, stop: 8, solid: 1, wall: 1 },
  javelin:  { vx: 12.5, y: 1.45, w: .52, h: .14, life: 54, dmg: 70, hs: 25, bs: 15, kb: 3.2, react: R.SHOCK, stop: 9 },
  cyclone:  { vx: 2.7, y: 1.0, w: .48, h: 1.05, life: 112, dmg: 52, hs: 60, bs: 14, kb: 0.4, react: R.LAUNCH, lift: 6.6, stop: 8, ground: 1 },
  decree:   { vx: 0, y: 1.6, w: 1.05, h: 1.65, life: 24, delay: 2, dmg: 82, hs: 36, bs: 15, kb: 3.2, react: R.SHOCK, lift: 2.6, stop: 11, own: 1 },
  soulorb:  { vx: 3.5, y: 1.25, w: .32, h: .32, life: 150, dmg: 72, hs: 26, bs: 16, kb: 2.4, react: R.HEADSPIN, stop: 9, follow: 1.5 },
  grasp:    { vx: 0, y: 0.6, w: .50, h: .70, life: 34, delay: 19, at: 'foe', dmg: 46, hs: 64, bs: 14, kb: 0, react: R.SNARE, stop: 8, ground: 1, hit: 'low', solid: 0 },
  nova:     { vx: 0, y: 1.0, w: 1.20, h: 1.05, life: 14, delay: 0, dmg: 62, hs: 30, bs: 14, kb: 6.4, react: R.BLOW, lift: 2.6, stop: 10, own: 1 },
};

const F = (o) => o;
export const ROSTER = {
  masaru: F({
    name: 'MASARU', title: 'The Blood Ronin', clan: 'No clan', style: 'Two-handed iaido', glow: '#ff2233', color: '#b3192a', weapon: 'katana',
    bio: 'He woke on an altar with no memory and a blade that whispers in his own voice.', quote: 'The sword remembers. That is enough.',
    stats: { hp: 1000, str: 1.015, spd: 1.03, def: 1.0 }, bulk: 1.0, voice: { pitch: 0.92, type: 'male' }, view: { power: 7, speed: 7, defense: 6, range: 8 },
    n: { lp: { reach: 1.25, su: 6 }, lp2: { reach: 1.3 }, lp3: { reach: 1.5 }, hp: { reach: 1.65, su: 11, dmg: 66 }, hp2: { reach: 1.7, dmg: 70 }, hk: { reach: 1.35 }, dhp: { reach: 1.2 }, dhk: { reach: 1.55 }, fhp: { reach: 1.6 }, ahp: { reach: 1.4 } },
    s: [
      { name: 'Crimson Crescent', su: 17, ac: 2, re: 24, cd: 70, proj: [[17, 'crescent']] },
      { name: 'Phantom Draw', su: 14, ac: 7, re: 21, cd: 100, dmg: 92, hs: 30, bs: 15, kb: 4.4, stop: 13, hit: 'mid', react: R.BLOW, lift: 2.4, h: 1.15, reach: 1.7, mvx: [[13, 21, 17]], pass: 1 },
      { name: 'Rising Moon', su: 6, ac: 7, re: 33, cd: 90, dmg: 86, hs: 60, bs: 15, kb: 1.6, stop: 12, hit: 'mid', react: R.LAUNCH, lift: 6.9, h: 1.35, reach: 1.35, tall: 1.2, inv: [0, 9], hop: [8, 4.4, 1.0] },
      { name: 'Oathkeeper Stance', su: 4, ac: 30, re: 16, cd: 130, counter: 'ctr' },
    ],
    x: { ctr: { su: 3, ac: 6, re: 20, dmg: 118, hs: 34, bs: 12, kb: 5.0, stop: 15, hit: 'mid', react: R.CRUMPLE, h: 1.2, reach: 1.9, inv: [0, 12], mvx: [[1, 7, 9]] } },
    ult: { name: 'THOUSAND PETAL REQUIEM', dmg: 330, dur: 252, hits: [[56, 5], [70, 5], [84, 5], [98, 5], [112, 6], [126, 6], [140, 6], [196, 62]], gap: 1.5 }, fin: { name: 'THE FINAL VOW', dur: 270 },
  }),
  veska: F({
    name: 'VESKA', title: 'The Shadow Assassin', clan: 'Hollow Veil', style: 'Twin blades and misdirection', glow: '#a24bff', color: '#6d2bb8', weapon: 'daggers',
    bio: 'Heir of the clan that was carved out of history. She trades in secrets, and she keeps the worst ones.', quote: 'You were dead before you saw me.',
    stats: { hp: 950, str: 1.17, spd: 1.16, def: 1.09 }, bulk: 0.92, voice: { pitch: 1.45, type: 'female' }, view: { power: 5, speed: 10, defense: 4, range: 5 },
    n: { lp: { su: 4, re: 7, dmg: 22 }, lp2: { su: 4, dmg: 22 }, lp3: { su: 7, dmg: 42, multi: [0, 5] }, hp: { su: 9, dmg: 54 }, hk: { su: 12, reach: 1.45 }, dhk: { su: 9 }, dhp: { su: 7 }, alk: { reach: 1.2 } },
    s: [
      { name: 'Veil Kunai', su: 12, ac: 8, re: 18, cd: 60, proj: [[12, 'kunai'], [19, 'kunai', { y: 1.05 }]], air: 2 },
      { name: 'Shadow Step', su: 21, ac: 4, re: 18, cd: 110, dmg: 72, hs: 26, bs: 14, kb: 2.4, stop: 9, hit: 'over', react: R.HEADSPIN, h: 1.35, reach: 1.15, tp: [10, 'behind', 0.95], inv: [7, 17] },
      { name: 'Eclipse Spiral', su: 7, ac: 18, re: 24, cd: 90, dmg: 32, multi: [0, 7, 14], hs: 24, bs: 11, kb: 1.0, stop: 5, hit: 'mid', react: R.HEAD, last: { react: R.LAUNCH, lift: 6.2, hs: 60, stop: 11 }, h: 1.15, reach: 1.15, tall: 0.9, mvx: [[4, 24, 2.6]] },
      { name: 'Umbral Snare', su: 18, ac: 2, re: 22, cd: 170, proj: [[18, 'snare']] },
    ],
    ult: { name: 'NIGHT OF KNIVES', dmg: 320, dur: 246, hits: [[50, 6], [64, 6], [78, 6], [92, 6], [106, 6], [120, 6], [186, 64]], gap: 1.4 }, fin: { name: 'SWALLOWED BY THE VEIL', dur: 262 },
  }),
  rhakor: F({
    name: 'RHAKOR', title: 'The Inferno Warrior', clan: 'Cinder Legion', style: 'Bare-knuckle pit fighting', glow: '#ff6a1a', color: '#c2410c', weapon: 'gauntlets',
    bio: 'The mountain is dying and its fire lives in his bones. He will burn anyone to relight it.', quote: 'Come. Warm your hands on me.',
    stats: { hp: 1060, str: 1.09, spd: 0.96, def: 1.05 }, bulk: 1.08, voice: { pitch: 0.72, type: 'male' }, view: { power: 9, speed: 5, defense: 7, range: 5 },
    n: { lp: { dmg: 28 }, lp2: { dmg: 29 }, lp3: { dmg: 52, reach: 1.15 }, hp: { dmg: 70, su: 11 }, hp2: { dmg: 76, su: 13 }, dhp: { dmg: 80 }, hk: { dmg: 78, su: 14 }, fhp: { dmg: 78, su: 22 } },
    s: [
      { name: 'Ember Cannon', su: 18, ac: 2, re: 25, cd: 75, proj: [[18, 'fireball']] },
      { name: 'Magma Rush', su: 15, ac: 12, re: 24, cd: 110, dmg: 98, hs: 32, bs: 16, kb: 6.4, stop: 14, hit: 'mid', react: R.BURN, lift: 2.6, h: 1.2, reach: 1.05, mvx: [[12, 27, 8.4]], armor: [5, 24, 1] },
      { name: 'Eruption', su: 19, ac: 3, re: 26, cd: 100, proj: [[20, 'pillar', { dx: 1.9 }]] },
      { name: 'Furnace Heart', su: 9, ac: 6, re: 25, cd: 120, armor: [2, 14, 2], proj: [[10, 'nova']] },
    ],
    ult: { name: 'HEART OF THE VOLCANO', dmg: 340, dur: 250, hits: [[54, 9], [76, 9], [98, 9], [128, 14], [190, 59]], gap: 1.15 }, fin: { name: 'ASHES TO ASHES', dur: 264 },
  }),
  bodhan: F({
    name: 'BODHAN', title: 'The Thunder Monk', clan: 'Order of the Seventh Drum', style: 'Open-palm storm forms', glow: '#5c94ff', color: '#2f64d6', weapon: 'palms',
    bio: 'Keeper of the temple and the last teacher of the old forms. His silence hides a hundred-year-old crime.', quote: 'Listen. The storm is only a voice.',
    stats: { hp: 1000, str: 1.1, spd: 1.06, def: 1.09 }, bulk: 1.0, voice: { pitch: 0.82, type: 'male' }, view: { power: 6, speed: 8, defense: 7, range: 7 },
    n: { lk: { reach: 1.3, su: 6 }, lk2: { reach: 1.35 }, hk: { reach: 1.5 }, lp3: { react: R.GUT }, hp: { react: R.GUT, h: 1.15 }, hp2: { react: R.BLOW }, dhk: { reach: 1.5 } },
    s: [
      { name: 'Voice of the Storm', su: 14, ac: 2, re: 25, cd: 110, proj: [[14, 'bolt']] },
      { name: 'Vajra Flight', su: 12, ac: 20, re: 17, cd: 100, dmg: 34, multi: [0, 7, 14], hs: 22, bs: 12, kb: 2.0, stop: 6, hit: 'mid', react: R.HEAD, last: { react: R.BLOW, lift: 2.6, kb: 5.4, hs: 30, stop: 12 }, h: 1.25, reach: 1.2, mvx: [[10, 32, 6.6]], fly: [9, 32, .45] },
      { name: 'Rising Thunder', su: 6, ac: 8, re: 32, cd: 90, dmg: 88, hs: 60, bs: 15, kb: 1.4, stop: 12, hit: 'mid', react: R.SHOCK, lift: 6.8, h: 1.45, reach: 1.05, tall: 1.3, inv: [0, 9], hop: [7, 5.0, .8] },
      { name: 'Still Water', su: 3, ac: 34, re: 14, cd: 130, counter: 'ctr', absorb: 1 },
    ],
    x: { ctr: { su: 4, ac: 6, re: 20, dmg: 104, hs: 40, bs: 12, kb: 5.6, stop: 14, hit: 'mid', react: R.SHOCK, lift: 3.0, h: 1.2, reach: 1.7, inv: [0, 12] } },
    ult: { name: 'SEVEN DRUMS OF HEAVEN', dmg: 325, dur: 256, hits: [[52, 6], [66, 6], [80, 6], [94, 6], [108, 6], [122, 6], [136, 6], [198, 58]], gap: 1.3 }, fin: { name: 'JUDGMENT OF THE SKY', dur: 262 },
  }),
  durgan: F({
    name: 'DURGAN', title: 'The Iron Titan', clan: 'Crucible of Iron', style: 'Siege wrestling', glow: '#22e6ff', color: '#0e8aa6', weapon: 'gauntlets',
    bio: 'He rebuilt his broken body with the machines of the First Age. What is left of the man is mostly grief.', quote: 'I have been struck by falling walls. Try harder.',
    stats: { hp: 1120, str: 0.88, spd: 0.84, def: 0.94 }, bulk: 1.24, voice: { pitch: 0.55, type: 'male' }, view: { power: 10, speed: 3, defense: 10, range: 6 },
    n: { lp: { su: 7, dmg: 32, reach: 1.25 }, lp2: { su: 7, dmg: 33, reach: 1.3 }, lp3: { su: 11, dmg: 58, reach: 1.4 }, hp: { su: 14, dmg: 80, re: 20, reach: 1.45, stop: 12 }, hp2: { su: 16, dmg: 88, re: 26, reach: 1.45, stop: 14 }, lk: { su: 9, dmg: 38, reach: 1.25 }, lk2: { su: 12, dmg: 50, react: R.GUT, h: 1.1 }, hk: { su: 16, dmg: 86, reach: 1.45, react: R.BLOW, h: 1.15 }, fhp: { su: 24, dmg: 90, reach: 1.45, stop: 15 }, dlp: { su: 7, dmg: 28 }, dhp: { su: 11, dmg: 88, reach: 1.15 }, dlk: { su: 8 }, dhk: { su: 13, dmg: 66 }, th: { dmg: 140, reach: 1.15 }, alp: { su: 6 }, ahp: { su: 11, dmg: 70, reach: 1.25 }, ahk: { su: 11, dmg: 70 } },
    s: [
      { name: 'Arc Cannon', su: 22, ac: 2, re: 26, cd: 95, proj: [[22, 'arc']] },
      { name: 'Titan Charge', su: 17, ac: 16, re: 26, cd: 120, dmg: 106, hs: 34, bs: 18, kb: 7.4, stop: 16, hit: 'mid', react: R.BLOW, lift: 3.0, h: 1.2, reach: 0.95, mvx: [[14, 33, 7.2]], armor: [5, 32, 2] },
      { name: 'Quake Hammer', su: 22, ac: 3, re: 26, cd: 110, dmg: 60, hs: 40, bs: 16, kb: 1.5, stop: 13, hit: 'low', react: R.TRIP, lift: 3.0, h: 0.3, reach: 1.3, proj: [[24, 'quake', { dx: 1.2 }]] },
      { name: 'Iron Grip', su: 11, ac: 3, re: 30, cd: 140, dmg: 172, grab: 1, reach: 1.30, dur: 92, at: 62, tvx: 4.6, tvy: 4.4, armor: [2, 13, 1] },
    ],
    ult: { name: 'CRUCIBLE OVERDRIVE', dmg: 355, dur: 256, hits: [[58, 12], [92, 12], [126, 14], [198, 62]], gap: 1.35 }, fin: { name: 'INTO THE FORGE', dur: 266 },
  }),
  eira: F({
    name: 'EIRA', title: 'The Frost Reaper', clan: 'Wardens of the Pale', style: 'War scythe', glow: '#9fdcff', color: '#6fb7dc', weapon: 'scythe',
    bio: 'She guarded the last seal alone for a century. Everyone she loved is under the ice, including one who is not dead.', quote: 'Be still. The cold is kinder than I am.',
    stats: { hp: 975, str: 1.0, spd: 0.99, def: 0.985 }, bulk: 0.94, voice: { pitch: 1.30, type: 'female' }, view: { power: 7, speed: 6, defense: 5, range: 10 },
    n: { lp: { su: 6, reach: 1.2 }, lp2: { su: 6, reach: 1.25 }, lp3: { su: 9, reach: 1.75 }, hp: { su: 13, reach: 2.0, dmg: 66, re: 20 }, hp2: { su: 15, reach: 2.0, dmg: 72 }, lk: { reach: 1.2 }, hk: { su: 14, reach: 1.75 }, fhp: { su: 23, reach: 1.9 }, dhp: { su: 9, reach: 1.35 }, dhk: { su: 12, reach: 1.95 }, ahp: { reach: 1.55, su: 9 } },
    s: [
      { name: 'Glacial Lance', su: 20, ac: 2, re: 25, cd: 150, proj: [[20, 'lance']] },
      { name: "Reaper's Glide", su: 14, ac: 14, re: 21, cd: 95, dmg: 82, hs: 40, bs: 15, kb: 2.2, stop: 11, hit: 'low', react: R.TRIP, lift: 3.2, h: 0.3, reach: 1.65, mvx: [[10, 28, 6.8]] },
      { name: "Winter's Crown", su: 9, ac: 3, re: 31, cd: 110, inv: [0, 10], proj: [[9, 'spikes']] },
      { name: 'Frozen Veil', su: 13, ac: 2, re: 19, cd: 200, proj: [[13, 'icewall', { dx: 1.35 }]] },
    ],
    ult: { name: 'ETERNAL WINTER', dmg: 325, dur: 254, hits: [[60, 14], [96, 14], [124, 10], [198, 62]], gap: 1.7 }, fin: { name: 'SHATTERED', dur: 266 },
  }),
  oyara: F({
    name: 'OYARA', title: 'The Storm Queen', clan: 'Skyborne Throne', style: 'Royal spear', glow: '#ffd84a', color: '#d29a16', weapon: 'spear',
    bio: 'A sovereign who bent her knee once, to save a city. She has been sharpening the spear ever since.', quote: 'Kneel, or be struck down standing. I permit either.',
    stats: { hp: 980, str: 0.99, spd: 1.07, def: 0.975 }, bulk: 0.96, voice: { pitch: 1.18, type: 'female' }, view: { power: 6, speed: 8, defense: 5, range: 9 },
    n: { lp: { su: 5, reach: 1.35 }, lp2: { su: 6, reach: 1.45 }, lp3: { su: 9, reach: 1.8 }, hp: { su: 12, reach: 2.05, react: R.GUT, h: 1.2 }, hp2: { su: 13, reach: 1.9 }, hk: { reach: 1.5 }, dhp: { reach: 1.3 }, dhk: { su: 11, reach: 1.9 }, fhp: { reach: 1.8 }, ahp: { reach: 1.5 } },
    s: [
      { name: 'Tempest Javelin', su: 16, ac: 2, re: 25, cd: 80, proj: [[16, 'javelin']] },
      { name: 'Gale Lunge', su: 12, ac: 9, re: 20, cd: 95, dmg: 80, hs: 28, bs: 15, kb: 4.6, stop: 11, hit: 'mid', react: R.GUT, h: 1.2, reach: 1.9, mvx: [[4, 20, 7.8]], ghost: [2, 14] },
      { name: 'Cyclone', su: 17, ac: 2, re: 24, cd: 150, proj: [[17, 'cyclone', { dx: .9 }]] },
      { name: "Queen's Decree", su: 10, ac: 4, re: 30, cd: 120, inv: [0, 10], proj: [[10, 'decree']] },
    ],
    ult: { name: 'EYE OF THE STORM', dmg: 325, dur: 254, hits: [[54, 8], [72, 8], [90, 8], [112, 8], [196, 68]], gap: 1.6 }, fin: { name: 'STRUCK FROM THE SKY', dur: 262 },
  }),
  malvorn: F({
    name: 'MALVORN', title: 'The Dark Emperor', clan: 'The Hollow Throne', style: 'Greatsword and soulfire', glow: '#66ff7a', color: '#1f9d3a', weapon: 'greatsword',
    bio: 'Seven clans could not kill him, so they buried him under a promise. Promises rot.', quote: 'You are standing in my shadow. You always were.',
    stats: { hp: 1060, str: 0.98, spd: 0.92, def: 0.98 }, bulk: 1.08, voice: { pitch: 0.62, type: 'male' }, view: { power: 9, speed: 4, defense: 8, range: 9 },
    n: { lp: { su: 7, reach: 1.15, dmg: 30 }, lp2: { su: 7, reach: 1.2, dmg: 30 }, lp3: { su: 11, reach: 1.75, dmg: 54 }, hp: { su: 14, reach: 1.95, dmg: 76, re: 21, stop: 12 }, hp2: { su: 16, reach: 1.95, dmg: 82, re: 25, stop: 13 }, lk: { su: 8 }, hk: { su: 15, reach: 1.4, h: 1.15, dmg: 80 }, fhp: { su: 24, reach: 1.9, dmg: 86, stop: 14 }, dhp: { su: 10, reach: 1.45, dmg: 80 }, dhk: { su: 13, reach: 1.8 }, ahp: { su: 10, reach: 1.5, dmg: 66 } },
    s: [
      { name: 'Soulfire Orb', su: 19, ac: 2, re: 25, cd: 130, proj: [[19, 'soulorb']] },
      { name: 'Throne Breaker', su: 20, ac: 5, re: 27, cd: 115, dmg: 116, hs: 34, bs: 19, kb: 6.0, stop: 16, hit: 'mid', react: R.BLOW, lift: 2.8, h: 1.1, reach: 2.0, mvx: [[8, 22, 5.4]], armor: [6, 20, 1] },
      { name: 'Grasping Dead', su: 16, ac: 2, re: 26, cd: 170, proj: [[16, 'grasp']] },
      { name: 'Void Step', su: 22, ac: 5, re: 21, cd: 140, dmg: 78, hs: 32, bs: 15, kb: 4.6, stop: 11, hit: 'mid', react: R.BLOW, lift: 2.4, h: 1.2, reach: 1.6, tp: [11, 'behind', 1.35], inv: [7, 18] },
    ],
    ult: { name: 'THE DREADOATH', dmg: 345, dur: 262, hits: [[60, 10], [90, 10], [120, 12], [204, 68]], gap: 1.7 }, fin: { name: 'SOUL TITHE', dur: 270 },
  }),
};
export const IDS = Object.keys(ROSTER);

// Compile to flat move lists: index-addressable so the network can send small integers.
export const MOVE_IDS = [...Object.keys(BASE), 'sp1', 'sp2', 'sp3', 'sp4', 'ctr', 'ult', 'fin'];
export const MI = Object.fromEntries(MOVE_IDS.map((k, i) => [k, i]));
export function compile(id) {
  const c = ROSTER[id]; if (c.moves) return c;
  const list = MOVE_IDS.map((k) => {
    let m;
    if (BASE[k]) m = { ...BASE[k], ...(c.n[k] || {}) };
    else if (k.startsWith('sp')) { const s = c.s[+k[2] - 1]; m = { ac: 2, special: +k[2], ...s }; }
    else if (k === 'ctr') m = c.x?.ctr ? { ...c.x.ctr } : null;
    else if (k === 'ult') m = { su: 13, ac: 8, re: 34, reach: 1.9, hit: 'mid', ult: 1, inv: [0, 14], mvx: [[11, 21, 7.5]], ...c.ult };
    else m = { ...c.fin, fin: 1 };
    if (!m) return null;
    m.id = k; m.i = MI[k]; m.total = (m.su || 0) + (m.ac || 0) + (m.re || 0);
    if (m.reach && !m.box) { const t = m.tall || 0.34, h = m.h ?? 1.2; m.box = [0.05, m.reach, Math.max(0, h - t), h + t]; }
    return m;
  });
  c.id = id; c.moves = list; return c;
}
IDS.forEach(compile);
