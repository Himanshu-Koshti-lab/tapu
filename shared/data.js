// Numbers both the server and the browser need. Fire times are in ticks.
export const PROTO = 2; // raise when the messages or the map change, so old apps say so instead of misbehaving
export const TICK = 1 / 30;
export const BTN = { JUMP: 1, SPRINT: 2, CROUCH: 4, FIRE: 8, AIM: 16 };
export const MODE = { ABOARD: 0, FALL: 1, KITE: 2, GROUND: 3 };

export const GUNS = {
  chidiya: { name: 'Chidiya', kind: 'Pistol', ammo: 'light', dmg: 23, cd: 6, mag: 14, reload: 1.3, spread: .012, aimSpread: .005, kick: .012, near: 25, far: 70, zoom: 1.25, pref: 14 },
  makkhi: { name: 'Makkhi', kind: 'SMG', ammo: 'light', dmg: 16, cd: 3, mag: 32, reload: 1.8, spread: .02, aimSpread: .011, kick: .008, near: 22, far: 75, zoom: 1.3, pref: 11 },
  toofan: { name: 'Toofan', kind: 'Rifle', ammo: 'heavy', dmg: 25, cd: 4, mag: 30, reload: 2.2, spread: .018, aimSpread: .0055, kick: .013, near: 60, far: 170, zoom: 1.7, pref: 28 },
  dhamaka: { name: 'Dhamaka', kind: 'Shotgun', ammo: 'shell', dmg: 11, cd: 26, mag: 5, reload: 2.4, spread: .06, aimSpread: .045, kick: .045, near: 9, far: 32, zoom: 1.2, pref: 6, pellets: 9 },
  garud: { name: 'Garud', kind: 'Sniper', ammo: 'heavy', dmg: 88, cd: 44, mag: 5, reload: 2.9, spread: .05, aimSpread: .0006, kick: .04, near: 200, far: 400, zoom: 5, pref: 60, scope: true },
};
export const GUN_IDS = Object.keys(GUNS);
export const FISTS = { name: 'Fists', dmg: 20, cd: 14, range: 2.4 };
export const HEAD_MULT = 1.8;
export const AMMO = { light: { name: 'Light ammo', n: 40, max: 200 }, heavy: { name: 'Heavy ammo', n: 30, max: 150 }, shell: { name: 'Shells', n: 10, max: 40 } };
export const HEALS = { chai: { name: 'Chai', hp: 30, time: 1.8, max: 6 }, thali: { name: 'Thali', hp: 100, time: 4.5, max: 2 } };
export const VESTS = [0, 60, 120];
export const VEST_ABSORB = .45;
export const BOMB = { name: 'Patakha', fuse: 2.4, radius: 7.5, dmg: 105, speed: 17, max: 4 };

export const BALLOON = { y: 150, speed: 22, reach: 262, open: 205 };
export const STORM_START = 250;
export const STORM = [
  { wait: 85, shrink: 35, r: 140, dps: 1 },
  { wait: 40, shrink: 30, r: 74, dps: 2 },
  { wait: 30, shrink: 25, r: 36, dps: 4 },
  { wait: 22, shrink: 20, r: 14, dps: 8 },
  { wait: 14, shrink: 18, r: 0, dps: 14 },
];
export const MODES = { solo: { name: 'Solo', size: 1 }, duo: { name: 'Duo', size: 2 }, squad: { name: 'Squad', size: 4 } };
export const OUTFITS = [
  { name: 'Marigold', shirt: 0xf2a11f, pants: 0x3a4a63, head: 'pagri', trim: 0xd8432f },
  { name: 'Peacock', shirt: 0x12808f, pants: 0x2b2f3a, head: 'cap', trim: 0xf4d35e },
  { name: 'Rani', shirt: 0xd12f72, pants: 0x46355a, head: 'bun', trim: 0xffd9a0 },
  { name: 'Monsoon', shirt: 0x4e6ed1, pants: 0x27303f, head: 'hair', trim: 0xe9eef5 },
  { name: 'Neem', shirt: 0x5b9a3c, pants: 0x5a4632, head: 'pagri', trim: 0xf6efdd },
  { name: 'Brick', shirt: 0xb4482e, pants: 0x35424a, head: 'cap', trim: 0x1f8a8a },
  { name: 'Moonlit', shirt: 0xe8e4da, pants: 0x6b5a7a, head: 'hair', trim: 0x8b3ad6 },
  { name: 'Coal', shirt: 0x3b3f46, pants: 0x1f2227, head: 'bun', trim: 0xff7a3d },
];
