// Sky Courier boot: input, game loop, generated engine sound, and the
// staged ?shot= scenes used for the entry screenshots (real game states,
// posed mid-sortie so the cover shows the flight, not a menu).

import { newSortie, resetForTakeoff, stepFlight, say, PHASE } from './flight.js';
import { drawScene } from './render.js';
import { treeSpots, cloudBank, clamp } from './world.js';

const canvas = document.getElementById('sky');
const ctx = canvas.getContext('2d');
const view = { camera: 'chase', trees: treeSpots(), clouds: cloudBank() };
const state = newSortie();
const keys = new Set();
const mouse = { x: 0, y: 0, active: false };
let last = performance.now();
let audio = null;

const params = new URLSearchParams(location.search);
if (params.has('shot')) {
  document.getElementById('hint').style.display = 'none';
  stageShot(params.get('shot'));
}

function stageShot(name) {
  // Pose the courier mid-course with instruments lit for each screenshot.
  state.phase = PHASE.FLYING;
  state.onGround = false;
  state.gear = false;
  state.fuel = 76;
  state.hull = 100;
  state.throttle = 0.82;
  state.wind = 2.6;
  if (name === 'cover') {
    Object.assign(state, { x: 90, y: 168, z: 520, heading: 0.10, pitch: 0.06, bank: -0.14, speed: 58, ring: 0, ringsHit: 0, score: 0, time: 38 });
    say(state, 'Harbour Gate ahead — thread the ring', 99);
  } else if (name === 'ridge') {
    Object.assign(state, { x: 1310, y: 388, z: 2290, heading: 2.45, pitch: 0.08, bank: 0.32, speed: 63, ring: 3, ringsHit: 3, score: 1740, time: 132, fuel: 61 });
    say(state, 'Windmill Hill threaded — Ridge Saddle ahead', 99);
  } else if (name === 'cockpit') {
    view.camera = 'cockpit';
    Object.assign(state, { x: -46, y: 214, z: -2180, heading: 0.03, pitch: -0.02, bank: 0.08, speed: 52, ring: 7, ringsHit: 7, score: 3980, time: 246, fuel: 44, gear: true, flaps: 1, wind: 2.6 });
    say(state, 'Home Straight — runway 36 beyond the ring', 99);
  } else if (name === 'landing') {
    Object.assign(state, { x: 14, y: 86, z: -980, heading: 0.02, pitch: -0.05, bank: 0.04, speed: 41, ring: 8, ringsHit: 8, score: 4520, time: 301, fuel: 38, gear: true, flaps: 2 });
    say(state, 'Final approach — flare gently over the numbers', 99);
  }
  drawScene(ctx, state, view);
}

function ensureAudio() {
  if (audio) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ac = new AC();
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    const filter = ac.createBiquadFilter();
    osc.type = 'sawtooth';
    osc.frequency.value = 62;
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    gain.gain.value = 0;
    osc.connect(filter).connect(gain).connect(ac.destination);
    osc.start();
    audio = { ac, osc, gain, filter, muted: false };
  } catch { audio = null; }
}

function chime() {
  if (!audio || audio.muted) return;
  const { ac } = audio;
  for (const [freq, delay] of [[880, 0], [1318, 0.11]]) {
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = 'sine';
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, ac.currentTime + delay);
    g.gain.exponentialRampToValueAtTime(0.16, ac.currentTime + delay + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + delay + 0.42);
    o.connect(g).connect(ac.destination);
    o.start(ac.currentTime + delay);
    o.stop(ac.currentTime + delay + 0.5);
  }
}

function updateAudio() {
  if (!audio) return;
  const flying = state.phase === PHASE.FLYING;
  const level = flying && !audio.muted ? 0.018 + state.throttle * 0.05 : 0;
  audio.gain.gain.setTargetAtTime(level, audio.ac.currentTime, 0.12);
  audio.osc.frequency.setTargetAtTime(52 + state.throttle * 96 + state.speed * 0.22, audio.ac.currentTime, 0.1);
  audio.filter.frequency.setTargetAtTime(320 + state.throttle * 780, audio.ac.currentTime, 0.1);
}

function readInput() {
  const pitch = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0)
              - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
  const bank = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0)
             - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
  return {
    pitch,
    bank,
    throttleUp: keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('Equal'),
    throttleDown: keys.has('ControlLeft') || keys.has('ControlRight') || keys.has('Minus'),
    mousePitch: mouse.active ? clamp(-mouse.y * 1.5, -1, 1) : 0,
    mouseBank: mouse.active ? clamp(mouse.x * 1.5, -1, 1) : 0,
  };
}

function startSortie() {
  ensureAudio();
  if (audio && audio.ac.state === 'suspended') audio.ac.resume();
  view.camera = 'chase';
  resetForTakeoff(state);
}

window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'Enter' && state.phase !== PHASE.FLYING) startSortie();
  else if (e.code === 'KeyR' && state.phase !== PHASE.TITLE) startSortie();
  else if (e.code === 'KeyP') {
    if (state.phase === PHASE.FLYING) state.phase = PHASE.PAUSED;
    else if (state.phase === PHASE.PAUSED) state.phase = PHASE.FLYING;
  } else if (e.code === 'KeyC') {
    view.camera = view.camera === 'chase' ? 'cockpit' : 'chase';
    say(state, view.camera === 'cockpit' ? 'Cockpit view' : 'Chase view');
  } else if (e.code === 'KeyG' && state.phase === PHASE.FLYING && !state.onGround) {
    state.gear = !state.gear;
    say(state, state.gear ? 'Gear down' : 'Gear up');
  } else if (e.code === 'KeyF' && state.phase === PHASE.FLYING) {
    state.flaps = (state.flaps + 1) % 3;
    say(state, ['Flaps up', 'Flaps half', 'Flaps full'][state.flaps]);
  } else if (e.code === 'KeyM') {
    ensureAudio();
    if (audio) { audio.muted = !audio.muted; say(state, audio.muted ? 'Sound off' : 'Sound on'); }
  } else if (e.code === 'Space' && state.phase === PHASE.FLYING) {
    state.throttle = 1;
    say(state, 'Full throttle');
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
canvas.addEventListener('pointermove', (e) => {
  const r = canvas.getBoundingClientRect();
  mouse.x = ((e.clientX - r.left) / r.width - 0.5) * 2;
  mouse.y = ((e.clientY - r.top) / r.height - 0.5) * 2;
  mouse.active = Math.abs(mouse.x) > 0.14 || Math.abs(mouse.y) > 0.14;
});
canvas.addEventListener('pointerleave', () => { mouse.active = false; });
canvas.addEventListener('pointerdown', () => {
  if (state.phase === PHASE.TITLE || state.phase === PHASE.DONE) startSortie();
});

function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  if (params.has('shot')) {
    state.time += dt; // keep lights and windmill alive in staged scenes
  } else {
    if (state.phase === PHASE.TITLE || state.phase === PHASE.DONE) state.time += dt;
    stepFlight(state, readInput(), dt);
    if (state._chime) { state._chime = false; chime(); }
    updateAudio();
  }
  drawScene(ctx, state, view);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
