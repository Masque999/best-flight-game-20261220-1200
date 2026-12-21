// Gullhaven valley: the fixed geography Sky Courier flies over.
// Coordinates are metres: x east, z north, y up. The runway runs north
// from the origin; the courier course loops over river, fields and ridge.

export const RUNWAY = { x: 0, z0: -420, z1: 420, width: 46, heading: 0 };

export const RINGS = [
  { x: 0,    y: 150, z: 1150,  r: 62, label: 'Harbour Gate' },
  { x: 520,  y: 210, z: 2100,  r: 58, label: 'River Bend' },
  { x: 1250, y: 300, z: 2650,  r: 56, label: 'Windmill Hill' },
  { x: 1700, y: 430, z: 1750,  r: 54, label: 'Ridge Saddle' },
  { x: 1350, y: 520, z: 650,   r: 52, label: 'Cloud Shelf' },
  { x: 520,  y: 380, z: -250,  r: 52, label: 'Orchard Turn' },
  { x: -350, y: 260, z: -950,  r: 56, label: 'Lighthouse Low' },
  { x: -60,  y: 170, z: -1750, r: 64, label: 'Home Straight' },
];

export const LANDMARKS = [
  { kind: 'lighthouse', x: -620, z: -1250, h: 120 },
  { kind: 'windmill',   x: 1180, z: 2480,  h: 95 },
  { kind: 'tower',      x: 210,  z: 620,   h: 78 },
  { kind: 'tower',      x: -260, z: 300,   h: 64 },
  { kind: 'barn',       x: 430,  z: -420,  h: 26 },
  { kind: 'barn',       x: -480, z: 900,   h: 24 },
  { kind: 'hangar',     x: 150,  z: -260,  h: 30 },
  { kind: 'hangar',     x: -170, z: -80,   h: 30 },
  { kind: 'silo',       x: 700,  z: 1500,  h: 58 },
  { kind: 'silo',       x: -900, z: -300,  h: 52 },
];

export function terrainHeight(x, z) {
  // A flat apron around the airfield, then rolling farmland rising to a
  // ridge in the east and falling to the sea in the west.
  const field = Math.hypot(x, z);
  const apron = smoothstep(520, 1500, field);
  let h = 26 * Math.sin(x * 0.0011 + 1.7) * Math.cos(z * 0.0009 - 0.4)
        + 18 * Math.sin((x + z) * 0.0019)
        + 10 * Math.cos(z * 0.0031 + x * 0.0013);
  h += 240 * smoothstep(900, 2600, x);            // eastern ridge
  h += 120 * smoothstep(1600, 3200, z);           // northern hills
  h -= 90 * smoothstep(-900, -2400, x);           // western shore drops away
  return Math.max(-6, h * apron);
}

export function riverCentreX(z) {
  return 640 + 330 * Math.sin(z * 0.00055 + 0.8);
}

export function isWater(x, z) {
  if (x < -1500 + 220 * Math.sin(z * 0.0004)) return true;      // the sea
  return Math.abs(x - riverCentreX(z)) < 85 && z > -2600;       // the river
}

export function fieldPatch(x, z) {
  // Deterministic patchwork: each 420 m cell gets a stable crop colour index.
  const cx = Math.floor(x / 420), cz = Math.floor(z / 420);
  let n = (cx * 374761393 + cz * 668265263) >>> 0;
  n = (n ^ (n >> 13)) >>> 0;
  return n % 6;
}

export function treeSpots(seed = 7) {
  // Scattered pines, kept clear of the runway strip and the ring course.
  const spots = [];
  let s = seed >>> 0;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < 900 && spots.length < 340; i++) {
    const x = (rnd() - 0.5) * 6200;
    const z = (rnd() - 0.5) * 6200;
    if (Math.abs(x) < 190 && z > -900 && z < 1100) continue;
    if (isWater(x, z)) continue;
    spots.push({ x, z, h: 16 + rnd() * 20, tone: rnd() });
  }
  return spots;
}

export function cloudBank(seed = 21) {
  const clouds = [];
  let s = seed >>> 0;
  const rnd = () => ((s = (s * 1103515245 + 12345) >>> 0) / 4294967296);
  for (let i = 0; i < 46; i++) {
    clouds.push({
      x: (rnd() - 0.5) * 9000,
      y: 620 + rnd() * 520,
      z: (rnd() - 0.5) * 9000,
      r: 190 + rnd() * 330,
      drift: 2 + rnd() * 4,
    });
  }
  return clouds;
}

export function smoothstep(a, b, v) {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

export function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
export function lerp(a, b, t) { return a + (b - a) * t; }
