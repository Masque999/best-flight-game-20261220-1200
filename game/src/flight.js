// Flight model and sortie rules for Sky Courier.
// A forgiving arcade model with real decisions: throttle against drag,
// bank to turn, stall if you haul the nose up slow, fuel that runs out,
// and a landing you have to flare for.

import { RINGS, RUNWAY, LANDMARKS, terrainHeight, clamp } from './world.js';

export const PHASE = { TITLE: 'title', FLYING: 'flying', PAUSED: 'paused', DONE: 'done' };

export function newSortie() {
  return {
    phase: PHASE.TITLE,
    x: 0, y: 4, z: -360,           // lined up on runway 36, brakes on
    heading: 0, pitch: 0, bank: 0, // radians; heading 0 = north
    speed: 0,                       // m/s
    throttle: 0,                    // 0..1
    vy: 0,
    gear: true, flaps: 0,           // flaps 0, 1, 2
    fuel: 100, hull: 100,
    ring: 0, ringsHit: 0, score: 0,
    time: 0, airTime: 0,
    message: '', messageT: 0,
    stall: false, onGround: true,
    wind: 0, gust: 0,
    landed: null, crashed: false,
    best: Number((typeof localStorage !== 'undefined'
      && localStorage.getItem('sky-courier-best')) || 0),
  };
}

export function resetForTakeoff(s) {
  Object.assign(s, newSortie(), { phase: PHASE.FLYING, best: s.best });
  say(s, 'Throttle up with Shift — rotate at 55 knots');
}

export function say(s, text, seconds = 3.2) {
  s.message = text;
  s.messageT = seconds;
}

export function knots(s) { return s.speed * 1.944; }
export function feet(s) { return Math.max(0, s.y * 3.281); }
export function headingDeg(s) {
  return ((s.heading * 180 / Math.PI) % 360 + 360) % 360;
}

export function stepFlight(s, input, dt) {
  if (s.phase !== PHASE.FLYING) return;
  s.time += dt;
  s.messageT = Math.max(0, s.messageT - dt);

  // --- controls ---------------------------------------------------------
  if (input.throttleUp) s.throttle = clamp(s.throttle + dt * 0.55, 0, 1);
  if (input.throttleDown) s.throttle = clamp(s.throttle - dt * 0.7, 0, 1);
  if (input.throttleSet !== null && input.throttleSet !== undefined) {
    s.throttle = clamp(input.throttleSet, 0, 1);
  }
  const authority = clamp(s.speed / 42, 0.25, 1);   // controls bite with speed
  const pitchIn = input.pitch + (input.mousePitch || 0);
  const bankIn = input.bank + (input.mouseBank || 0);
  s.pitch = clamp(s.pitch + pitchIn * dt * 0.85 * authority, -0.62, 0.58);
  if (!input.pitch && !input.mousePitch) s.pitch *= Math.pow(0.35, dt); // settle level
  s.bank = clamp(s.bank + bankIn * dt * 2.4 * authority, -1.15, 1.15);
  if (!input.bank && !input.mouseBank) s.bank *= Math.pow(0.22, dt);    // wings level

  // --- propulsion, drag, stall -----------------------------------------
  const fuelled = s.fuel > 0;
  const thrust = fuelled ? s.throttle * 26 : 0;
  const drag = 0.0042 * s.speed * s.speed
             + (s.gear ? 1.6 : 0) + s.flaps * 1.1
             + Math.abs(s.bank) * 2.2;
  const gravityAlongPath = -Math.sin(s.pitch) * 9.8;
  s.speed = clamp(s.speed + (thrust - drag + gravityAlongPath) * dt, 0, 118);
  if (fuelled) s.fuel = Math.max(0, s.fuel - dt * (0.16 + s.throttle * 0.85));
  if (s.fuel === 0 && !s._fuelWarned) { s._fuelWarned = true; say(s, 'Fuel exhausted — glide her home'); }

  const stallSpeed = 24 - s.flaps * 3;
  s.stall = !s.onGround && s.speed < stallSpeed && s.pitch > 0.05;
  if (s.stall) s.pitch = clamp(s.pitch - dt * 0.9, -0.5, 0.58); // nose drops

  // --- motion ------------------------------------------------------------
  const turnRate = Math.tan(s.bank) * 9.8 / Math.max(28, s.speed);
  if (!s.onGround) s.heading += turnRate * dt;
  else if (s.speed > 4) s.heading += bankIn * dt * 0.22;         // rudder steer
  s.wind = 3.2 * Math.sin(s.time * 0.11) + 1.6 * Math.sin(s.time * 0.043 + 2);
  s.gust = Math.max(0, Math.sin(s.time * 0.7)) ** 6 * 2.4;

  const lift = s.onGround ? 0 : Math.sin(s.pitch) * s.speed;
  // A wing always sinks a little: level flight takes a touch of nose-up,
  // and a flare bleeds speed until she settles onto the strip.
  const sink = s.stall ? 13
    : 2.4 - s.flaps * 0.55 + Math.max(0, 30 - s.speed) * 0.3;
  s.vy = lift - sink + s.gust * 0.35;
  const groundY = groundHeightAt(s.x, s.z) + 4;
  if (s.onGround) {
    s.vy = 0;
    s.y = groundY;
    if (s.speed > 27 && s.pitch > 0.10) {
      s.onGround = false;
      s.y = groundY + 1.2;   // lift clear so the touchdown check lets go
      s.vy = Math.sin(s.pitch) * s.speed;
      say(s, 'Airborne — gear up with G, first ring ahead');
    }
  } else {
    s.y += s.vy * dt;
    s.airTime += dt;
  }
  const vx = Math.sin(s.heading) * Math.cos(s.pitch) * s.speed + s.wind * 0.4;
  const vz = Math.cos(s.heading) * Math.cos(s.pitch) * s.speed;
  s.x += vx * dt;
  s.z += vz * dt;
  s.x = clamp(s.x, -4200, 4200);
  s.z = clamp(s.z, -4200, 4200);
  s.y = Math.min(s.y, 1500);

  checkRing(s);
  checkGround(s, groundY);
  checkLandmarks(s);
}

function groundHeightAt(x, z) {
  const onStrip = Math.abs(x - RUNWAY.x) < RUNWAY.width && z > RUNWAY.z0 - 60 && z < RUNWAY.z1 + 60;
  return onStrip ? 0 : terrainHeight(x, z);
}

function checkRing(s) {
  const ring = RINGS[s.ring];
  if (!ring || s.onGround) return;
  const d = Math.hypot(s.x - ring.x, s.y - ring.y, s.z - ring.z);
  if (d < ring.r) {
    s.ringsHit += 1;
    const bonus = 400 + Math.round(s.fuel) * 2;
    s.score += bonus;
    s.ring += 1;
    if (s.ring >= RINGS.length) {
      say(s, 'All rings threaded — bring her home to runway 36', 5);
    } else {
      say(s, `${ring.label} threaded  +${bonus} — next: ${RINGS[s.ring].label}`);
    }
    s._chime = true;
  }
}

function checkGround(s, groundY) {
  if (s.onGround || s.y > groundY || s.vy > 1) return; // still climbing away
  const onStrip = Math.abs(s.x) < RUNWAY.width && s.z > RUNWAY.z0 && s.z < RUNWAY.z1;
  const gentle = s.vy > -6.5 && Math.abs(s.bank) < 0.38;
  const headingOk = Math.abs(Math.sin(s.heading)) < 0.45;
  s.y = groundY;
  if (onStrip && gentle && headingOk && s.gear) {
    s.onGround = true;
    s.pitch = 0; s.bank = 0;
    if (s.ring >= RINGS.length) finishSortie(s, true);
    else say(s, 'Touchdown — throttle up and go again, rings remain');
  } else if (gentle && s.gear && s.speed < 34) {
    s.onGround = true;
    s.hull = Math.max(0, s.hull - 18);
    s.pitch = 0; s.bank = 0;
    say(s, 'Rough field landing — hull dented, take off when ready');
  } else {
    s.crashed = true;
    s.hull = 0;
    finishSortie(s, false);
  }
}

function checkLandmarks(s) {
  if (s.onGround) return;
  for (const m of LANDMARKS) {
    const base = terrainHeight(m.x, m.z);
    if (Math.hypot(s.x - m.x, s.z - m.z) < 17 && s.y < base + m.h) {
      s.crashed = true;
      s.hull = 0;
      say(s, 'You clipped the ' + m.kind, 5);
      finishSortie(s, false);
      return;
    }
  }
}

export function finishSortie(s, landedHome) {
  s.phase = PHASE.DONE;
  s.landed = landedHome;
  if (landedHome) {
    const fuelBonus = Math.round(s.fuel) * 6;
    const hullBonus = Math.round(s.hull) * 4;
    const timeBonus = Math.max(0, 900 - Math.round(s.time) * 2);
    s.score += 1000 + fuelBonus + hullBonus + timeBonus;
    s._breakdown = { fuelBonus, hullBonus, timeBonus };
  }
  if (s.score > s.best) {
    s.best = s.score;
    try { localStorage.setItem('sky-courier-best', String(s.best)); } catch { /* private mode */ }
  }
}

export function objectiveText(s) {
  if (s.phase === PHASE.TITLE) return 'Thread all 8 rings, then land on runway 36';
  if (s.onGround && s.airTime === 0) return 'Take off northbound from runway 36';
  const ring = RINGS[s.ring];
  if (ring) return `Ring ${s.ring + 1}/8 — ${ring.label}`;
  return 'Final leg — land on runway 36';
}

export function nextTarget(s) {
  const ring = RINGS[s.ring];
  if (ring) return ring;
  return { x: 0, y: 60, z: 0, r: 80, label: 'Runway 36' };
}
