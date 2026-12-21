// Rendering Sky Courier: a chase-camera pseudo-3D valley, a lit cockpit,
// and a full instrument HUD. Everything is drawn with canvas paths —
// no images, no fonts, no network.

import { RINGS, RUNWAY, LANDMARKS, terrainHeight, isWater, fieldPatch, clamp, lerp } from './world.js';
import { knots, feet, headingDeg, objectiveText, nextTarget, PHASE } from './flight.js';

const W = 1280, H = 720, FOCAL = 640;
const CROP = ['#7fae4c', '#95bd55', '#c9b458', '#6d9c46', '#a8c46a', '#8aa653'];

export function drawScene(ctx, s, view) {
  const cam = makeCamera(s, view.camera);
  drawSky(ctx, s);
  drawMountains(ctx, s);
  drawTerrain(ctx, s, cam);
  drawRunway(ctx, s, cam);
  drawTrees(ctx, s, cam, view.trees);
  drawLandmarks(ctx, s, cam);
  drawClouds(ctx, s, cam, view.clouds);
  drawRings(ctx, s, cam);   // rings glow through cloud so the course reads
  drawBirds(ctx, s);
  if (view.camera === 'cockpit') drawCockpit(ctx, s);
  else drawAircraft(ctx, s);
  drawHud(ctx, s, cam, view.camera);
  if (s.phase === PHASE.TITLE) drawTitle(ctx, s);
  if (s.phase === PHASE.PAUSED) drawBanner(ctx, 'PAUSED', 'Press P to keep flying');
  if (s.phase === PHASE.DONE) drawDebrief(ctx, s);
}

function makeCamera(s, mode) {
  const back = mode === 'cockpit' ? 0 : 42;
  const up = mode === 'cockpit' ? 3 : 13;
  return {
    x: s.x - Math.sin(s.heading) * back,
    y: s.y + up,
    z: s.z - Math.cos(s.heading) * back,
    heading: s.heading,
    pitch: s.pitch * 0.55 - 0.045,
    bank: s.bank * 0.55,
  };
}

function project(cam, x, y, z) {
  const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
  const sinH = Math.sin(cam.heading), cosH = Math.cos(cam.heading);
  const rx = dx * cosH - dz * sinH;
  const rz0 = dx * sinH + dz * cosH;
  const sinP = Math.sin(cam.pitch), cosP = Math.cos(cam.pitch);
  const ry = dy * cosP - rz0 * sinP;
  const rz = dy * sinP + rz0 * cosP;
  if (rz < 6) return null;
  let sx = W / 2 + (rx / rz) * FOCAL;
  let sy = H / 2 - (ry / rz) * FOCAL;
  // Roll the whole world gently against the bank.
  const cx = W / 2, cy = H / 2;
  const ox = sx - cx, oy = sy - cy;
  const cb = Math.cos(-cam.bank), sb = Math.sin(-cam.bank);
  sx = cx + ox * cb - oy * sb;
  sy = cy + ox * sb + oy * cb;
  return { x: sx, y: sy, depth: rz, scale: FOCAL / rz };
}

function poly(ctx, pts, fill) {
  if (pts.some(p => !p)) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function drawSky(ctx, s) {
  const g = ctx.createLinearGradient(0, 0, 0, H * 0.72);
  g.addColorStop(0, '#2e6fb8');
  g.addColorStop(0.55, '#79b5d9');
  g.addColorStop(1, '#dceef5');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // Sun with a soft halo, fixed in the north-east sky.
  const sunA = 0.7 - s.heading;
  const sx = W / 2 + Math.sin(sunA) * 900, sy = 118 - s.pitch * 160;
  if (sx > -160 && sx < W + 160) {
    const halo = ctx.createRadialGradient(sx, sy, 8, sx, sy, 150);
    halo.addColorStop(0, 'rgba(255,244,190,0.95)');
    halo.addColorStop(0.25, 'rgba(255,230,150,0.45)');
    halo.addColorStop(1, 'rgba(255,230,150,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(sx - 160, sy - 160, 320, 320);
    ctx.fillStyle = '#fff3c4';
    ctx.beginPath(); ctx.arc(sx, sy, 34, 0, Math.PI * 2); ctx.fill();
  }
}

function drawMountains(ctx, s) {
  const horizon = H * 0.52 + s.pitch * 300 + clamp((s.y - 200) * 0.05, -30, 60);
  for (const [amp, col, off] of [[150, '#7d9db8', 0], [96, '#5d84a3', 2.4]]) {
    ctx.beginPath();
    ctx.moveTo(0, horizon + 60);
    for (let x = 0; x <= W; x += 32) {
      const a = s.heading + (x / W - 0.5) * 1.9 + off;
      const h = amp * (0.45 + 0.55 * Math.abs(Math.sin(a * 3.1) * Math.cos(a * 1.7)));
      ctx.lineTo(x, horizon - h + s.bank * (x - W / 2) * 0.12);
    }
    ctx.lineTo(W, horizon + 60);
    ctx.closePath();
    ctx.fillStyle = col;
    ctx.fill();
  }
}

function drawTerrain(ctx, s, cam) {
  const rows = [];
  for (let i = 0; i <= 30; i++) rows.push(30 * Math.pow(1.24, i));
  const cols = 22;
  const fwdX = Math.sin(s.heading), fwdZ = Math.cos(s.heading);
  const rightX = Math.cos(s.heading), rightZ = -Math.sin(s.heading);
  const grid = rows.map(d => {
    const half = d * 1.25 + 90;
    const pts = [];
    for (let c = 0; c <= cols; c++) {
      const lat = (c / cols - 0.5) * 2 * half;
      const x = s.x + fwdX * d + rightX * lat;
      const z = s.z + fwdZ * d + rightZ * lat;
      const y = terrainHeight(x, z);
      pts.push({ p: project(cam, x, y, z), x, z, y });
    }
    return pts;
  });
  for (let r = grid.length - 2; r >= 0; r--) {
    for (let c = 0; c < cols; c++) {
      const a = grid[r][c], b = grid[r][c + 1], d2 = grid[r + 1][c + 1], e = grid[r + 1][c];
      if (!a.p || !b.p || !d2.p || !e.p) continue;
      const mx = (a.x + d2.x) / 2, mz = (a.z + d2.z) / 2, my = (a.y + d2.y) / 2;
      let fill;
      if (isWater(mx, mz)) fill = '#3f7fae';
      else if (my > 300) fill = '#8d9299';
      else if (my > 190) fill = '#6f8f57';
      else fill = CROP[fieldPatch(mx, mz)];
      const fog = clamp((rows[r] - 900) / 3200, 0, 0.72);
      poly(ctx, [a.p, b.p, d2.p, e.p], fog > 0.03 ? mix(fill, '#cfe3ee', fog) : fill);
    }
  }
}

function mix(hexA, hexB, t) {
  const a = parseInt(hexA.slice(1), 16), b = parseInt(hexB.slice(1), 16);
  const r = Math.round(lerp(a >> 16, b >> 16, t));
  const g = Math.round(lerp((a >> 8) & 255, (b >> 8) & 255, t));
  const bl = Math.round(lerp(a & 255, b & 255, t));
  return `rgb(${r},${g},${bl})`;
}

function drawRunway(ctx, s, cam) {
  const hw = RUNWAY.width / 2;
  const corners = [
    project(cam, -hw, 0.4, RUNWAY.z0), project(cam, hw, 0.4, RUNWAY.z0),
    project(cam, hw, 0.4, RUNWAY.z1), project(cam, -hw, 0.4, RUNWAY.z1),
  ];
  poly(ctx, corners, '#3c4147');
  // Centreline dashes and threshold bars.
  ctx.fillStyle = '#f4f6f2';
  for (let z = RUNWAY.z0 + 40; z < RUNWAY.z1 - 30; z += 64) {
    const a = project(cam, -1.6, 0.6, z), b = project(cam, 1.6, 0.6, z);
    const c = project(cam, 1.6, 0.6, z + 34), d = project(cam, -1.6, 0.6, z + 34);
    poly(ctx, [a, b, c, d], '#f4f6f2');
  }
  for (const z of [RUNWAY.z0 + 14, RUNWAY.z1 - 14]) {
    for (let i = -3; i <= 3; i++) {
      const a = project(cam, i * 6 - 1.8, 0.6, z - 9), b = project(cam, i * 6 + 1.8, 0.6, z - 9);
      const c = project(cam, i * 6 + 1.8, 0.6, z + 9), d = project(cam, i * 6 - 1.8, 0.6, z + 9);
      poly(ctx, [a, b, c, d], '#ffffff');
    }
  }
  // Edge lights, lit amber.
  for (let z = RUNWAY.z0; z <= RUNWAY.z1; z += 84) {
    for (const x of [-hw - 3, hw + 3]) {
      const p = project(cam, x, 2, z);
      if (!p || p.depth > 2400) continue;
      ctx.fillStyle = '#ffcf5e';
      ctx.beginPath(); ctx.arc(p.x, p.y, clamp(90 / p.depth, 1.2, 4.5), 0, Math.PI * 2); ctx.fill();
    }
  }
}

function drawTrees(ctx, s, cam, trees) {
  const visible = [];
  for (const t of trees) {
    const p = project(cam, t.x, terrainHeight(t.x, t.z), t.z);
    if (p && p.depth < 2600 && p.x > -60 && p.x < W + 60) visible.push({ p, t });
  }
  visible.sort((a, b) => b.p.depth - a.p.depth);
  for (const { p, t } of visible) {
    const h = t.h * p.scale, w = h * 0.42;
    if (h < 3) continue;
    ctx.fillStyle = t.tone > 0.5 ? '#2e5d33' : '#38693a';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - h);
    ctx.lineTo(p.x - w / 2, p.y);
    ctx.lineTo(p.x + w / 2, p.y);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(70,48,28,0.9)';
    ctx.fillRect(p.x - w * 0.05, p.y - h * 0.16, w * 0.1, h * 0.16);
  }
}

function drawLandmarks(ctx, s, cam) {
  const items = LANDMARKS
    .map(m => ({ m, base: project(cam, m.x, terrainHeight(m.x, m.z), m.z) }))
    .filter(o => o.base && o.base.depth < 4200)
    .sort((a, b) => b.base.depth - a.base.depth);
  for (const { m, base } of items) {
    const top = project(cam, m.x, terrainHeight(m.x, m.z) + m.h, m.z);
    if (!top) continue;
    const w = Math.max(3, 26 * base.scale);
    if (m.kind === 'lighthouse') {
      for (let i = 0; i < 5; i++) {
        const y0 = lerp(base.y, top.y, i / 5), y1 = lerp(base.y, top.y, (i + 1) / 5);
        const ww = w * (1 - i * 0.09);
        ctx.fillStyle = i % 2 ? '#c8433c' : '#f2ede2';
        ctx.fillRect(base.x - ww / 2, y1, ww, y0 - y1);
      }
      ctx.fillStyle = '#ffe27a';
      ctx.beginPath(); ctx.arc(top.x, top.y - 4, Math.max(3, w * 0.34), 0, Math.PI * 2); ctx.fill();
      const beam = (s.time * 0.5) % (Math.PI * 2);
      ctx.fillStyle = 'rgba(255,226,122,0.16)';
      ctx.beginPath();
      ctx.moveTo(top.x, top.y - 4);
      ctx.lineTo(top.x + Math.cos(beam) * 260, top.y - 4 + Math.sin(beam) * 46 - 26);
      ctx.lineTo(top.x + Math.cos(beam) * 260, top.y - 4 + Math.sin(beam) * 46 + 26);
      ctx.closePath(); ctx.fill();
    } else if (m.kind === 'windmill') {
      ctx.fillStyle = '#e8e0cc';
      ctx.beginPath();
      ctx.moveTo(base.x - w * 0.7, base.y); ctx.lineTo(base.x - w * 0.34, top.y);
      ctx.lineTo(base.x + w * 0.34, top.y); ctx.lineTo(base.x + w * 0.7, base.y);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#5a4632'; ctx.lineWidth = Math.max(1.5, w * 0.09);
      for (let i = 0; i < 4; i++) {
        const a = s.time * 0.9 + i * Math.PI / 2;
        ctx.beginPath();
        ctx.moveTo(top.x, top.y);
        ctx.lineTo(top.x + Math.cos(a) * w * 1.5, top.y + Math.sin(a) * w * 1.5);
        ctx.stroke();
      }
    } else if (m.kind === 'tower') {
      ctx.strokeStyle = '#4a5058'; ctx.lineWidth = Math.max(1.5, w * 0.12);
      ctx.beginPath();
      ctx.moveTo(base.x - w * 0.8, base.y); ctx.lineTo(top.x, top.y);
      ctx.lineTo(base.x + w * 0.8, base.y);
      ctx.moveTo(base.x - w * 0.45, lerp(base.y, top.y, 0.5));
      ctx.lineTo(base.x + w * 0.45, lerp(base.y, top.y, 0.5));
      ctx.stroke();
      if (Math.sin(s.time * 3.4) > 0.2) {
        ctx.fillStyle = '#ff5147';
        ctx.beginPath(); ctx.arc(top.x, top.y, Math.max(2.5, w * 0.2), 0, Math.PI * 2); ctx.fill();
      }
    } else if (m.kind === 'silo') {
      ctx.fillStyle = '#b9c0c6';
      ctx.fillRect(base.x - w * 0.55, top.y, w * 1.1, base.y - top.y);
      ctx.fillStyle = '#8d979f';
      ctx.beginPath(); ctx.arc(base.x, top.y, w * 0.55, Math.PI, 0); ctx.fill();
    } else { // barn / hangar
      const col = m.kind === 'barn' ? '#a33f35' : '#5d6b74';
      ctx.fillStyle = col;
      ctx.fillRect(base.x - w * 1.5, top.y + (base.y - top.y) * 0.34, w * 3, (base.y - top.y) * 0.66);
      ctx.fillStyle = '#43403a';
      ctx.beginPath();
      ctx.moveTo(base.x - w * 1.7, top.y + (base.y - top.y) * 0.36);
      ctx.lineTo(base.x, top.y);
      ctx.lineTo(base.x + w * 1.7, top.y + (base.y - top.y) * 0.36);
      ctx.closePath(); ctx.fill();
    }
  }
}

function drawRings(ctx, s, cam) {
  RINGS.forEach((ring, i) => {
    if (i < s.ring) return;
    const p = project(cam, ring.x, ring.y, ring.z);
    if (!p) return;
    const r = Math.max(7, ring.r * p.scale);
    const active = i === s.ring;
    ctx.save();
    ctx.globalAlpha = active ? 1 : 0.42;
    ctx.strokeStyle = active ? '#ffd76a' : '#bfe3ff';
    ctx.lineWidth = clamp(r * 0.11, 2.5, 15);
    ctx.shadowColor = active ? 'rgba(255,190,60,0.85)' : 'transparent';
    ctx.shadowBlur = active ? 22 : 0;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, r, r * 0.94, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = active ? '#fff3cf' : '#e6f4ff';
    ctx.lineWidth = clamp(r * 0.035, 1.2, 5);
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, r * 0.9, r * 0.85, 0, 0, Math.PI * 2);
    ctx.stroke();
    // Pylons of light at the ring's foot so it reads from any angle.
    ctx.strokeStyle = 'rgba(255,215,106,0.5)';
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 9]);
    ctx.beginPath(); ctx.moveTo(p.x, p.y + r); ctx.lineTo(p.x, p.y + r + 90 * p.scale + 14); ctx.stroke();
    ctx.setLineDash([]);
    if (active && p.depth < 2600) {
      ctx.fillStyle = '#fff8e2';
      ctx.font = `600 ${clamp(15 * p.scale + 11, 12, 24)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(ring.label.toUpperCase(), p.x, p.y - r - 12);
    }
    ctx.restore();
  });
}

function drawClouds(ctx, s, cam, clouds) {
  const items = clouds
    .map(c => ({ c, p: project(cam, c.x + ((s.time * c.drift) % 400), c.y, c.z) }))
    .filter(o => o.p && o.p.depth < 7000)
    .sort((a, b) => b.p.depth - a.p.depth);
  for (const { c, p } of items) {
    const r = c.r * p.scale;
    if (r < 12) continue;
    ctx.fillStyle = 'rgba(255,255,255,0.66)';
    for (const [ox, oy, rr] of [[0, 0, 1], [-0.62, 0.14, 0.68], [0.64, 0.16, 0.72], [-0.25, -0.3, 0.66], [0.3, -0.26, 0.6]]) {
      ctx.beginPath();
      ctx.ellipse(p.x + ox * r, p.y + oy * r * 0.5, rr * r, rr * r * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(190,214,232,0.5)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + r * 0.3, r * 0.92, r * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBirds(ctx, s) {
  ctx.strokeStyle = 'rgba(30,48,64,0.75)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 7; i++) {
    const t = s.time * 14 + i * 173;
    const x = ((t * 1.7 + i * 211) % (W + 240)) - 120;
    const y = 120 + i * 26 + Math.sin(s.time * 1.3 + i) * 12;
    const flap = Math.sin(s.time * 9 + i * 1.7) * 5;
    ctx.beginPath();
    ctx.moveTo(x - 11, y + flap);
    ctx.quadraticCurveTo(x - 3, y - 4, x, y);
    ctx.quadraticCurveTo(x + 3, y - 4, x + 11, y + flap);
    ctx.stroke();
  }
}

function drawAircraft(ctx, s) {
  const cx = W / 2 + Math.sin(s.bank) * 46;
  const cy = H * 0.665 - s.pitch * 120;
  const bob = s.onGround ? 0 : Math.sin(s.time * 2.2) * 2.4;
  ctx.save();
  ctx.translate(cx, cy + bob);
  ctx.rotate(s.bank * 0.92);
  // Ground shadow is drawn by the terrain pass in spirit; here a soft
  // contact glow keeps the aircraft seated in the frame at low altitude.
  // Main wing with aileron shading and courier-orange tips.
  const wing = (dir) => {
    ctx.beginPath();
    ctx.moveTo(dir * 26, -6);
    ctx.lineTo(dir * 238, 34);
    ctx.quadraticCurveTo(dir * 252, 38, dir * 246, 52);
    ctx.lineTo(dir * 30, 44);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, -10, 0, 56);
    g.addColorStop(0, '#f3f5f2'); g.addColorStop(1, '#b9c4c9');
    ctx.fillStyle = g; ctx.fill();
    ctx.fillStyle = '#e8641e';
    ctx.beginPath();
    ctx.moveTo(dir * 196, 24); ctx.lineTo(dir * 238, 34);
    ctx.quadraticCurveTo(dir * 252, 38, dir * 246, 52);
    ctx.lineTo(dir * 200, 46); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(40,60,76,0.35)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(dir * 60, 8); ctx.lineTo(dir * 210, 40); ctx.stroke();
  };
  wing(-1); wing(1);
  // Tailplane and fin.
  ctx.fillStyle = '#dfe6e8';
  ctx.beginPath();
  ctx.moveTo(-96, 128); ctx.lineTo(96, 128); ctx.lineTo(78, 150); ctx.lineTo(-78, 150);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#e8641e';
  ctx.beginPath();
  ctx.moveTo(-7, 92); ctx.lineTo(0, 44); ctx.lineTo(9, 92); ctx.lineTo(16, 146); ctx.lineTo(-16, 146);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = '700 17px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('SC', 0, 128);
  // Fuselage tapering to the nose, away from camera.
  const body = ctx.createLinearGradient(-34, 0, 34, 0);
  body.addColorStop(0, '#aebbc1'); body.addColorStop(0.5, '#f7f9f7'); body.addColorStop(1, '#9fb0b8');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -118);
  ctx.quadraticCurveTo(30, -96, 34, -30);
  ctx.quadraticCurveTo(36, 60, 20, 132);
  ctx.quadraticCurveTo(0, 148, -20, 132);
  ctx.quadraticCurveTo(-36, 60, -34, -30);
  ctx.quadraticCurveTo(-30, -96, 0, -118);
  ctx.fill();
  // Courier stripe and canopy glass.
  ctx.fillStyle = '#e8641e';
  ctx.fillRect(-35, 34, 70, 13);
  ctx.fillStyle = '#17384e';
  ctx.beginPath(); ctx.ellipse(0, -42, 21, 40, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(150,215,255,0.75)';
  ctx.beginPath(); ctx.ellipse(-7, -58, 8, 20, -0.25, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#274b63';
  ctx.beginPath(); ctx.ellipse(0, 8, 17, 24, 0, 0, Math.PI * 2); ctx.fill();
  // Propeller blur at the nose.
  ctx.strokeStyle = 'rgba(240,248,255,0.5)';
  ctx.lineWidth = 7;
  ctx.beginPath(); ctx.ellipse(0, -116, 86, 13, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#33424c';
  ctx.beginPath(); ctx.ellipse(0, -116, 11, 9, 0, 0, Math.PI * 2); ctx.fill();
  // Vertical fin over the rear fuselage, courier orange with the SC mark.
  ctx.fillStyle = '#e8641e';
  ctx.beginPath();
  ctx.moveTo(-6, 78); ctx.lineTo(0, 30); ctx.lineTo(8, 78);
  ctx.lineTo(15, 140); ctx.lineTo(-15, 140);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 16px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('SC', 0, 122);
  // Gear legs when down; nav lights blink.
  if (s.gear) {
    ctx.strokeStyle = '#3c4a53'; ctx.lineWidth = 6;
    for (const dir of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(dir * 30, 58); ctx.lineTo(dir * 52, 104); ctx.stroke();
      ctx.fillStyle = '#20262b';
      ctx.beginPath(); ctx.ellipse(dir * 55, 110, 11, 15, 0, 0, Math.PI * 2); ctx.fill();
    }
  }
  const blink = Math.sin(s.time * 5.2) > 0.55;
  ctx.fillStyle = '#ff4038';
  ctx.beginPath(); ctx.arc(-246, 46, blink ? 6 : 3.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#2ee66b';
  ctx.beginPath(); ctx.arc(246, 46, blink ? 6 : 3.5, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawCockpit(ctx, s) {
  // Nose and prop blur ahead, panel below with lit gauges.
  ctx.fillStyle = '#e8641e';
  ctx.beginPath();
  ctx.moveTo(W / 2 - 120, H * 0.78);
  ctx.quadraticCurveTo(W / 2, H * 0.52, W / 2 + 120, H * 0.78);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(240,248,255,0.45)'; ctx.lineWidth = 10;
  ctx.beginPath(); ctx.ellipse(W / 2, H * 0.60, 190, 26, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#16222c';
  ctx.beginPath();
  ctx.moveTo(0, H); ctx.lineTo(0, H * 0.80);
  ctx.quadraticCurveTo(W / 2, H * 0.70, W, H * 0.80);
  ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#0d161f'; ctx.lineWidth = 26;
  ctx.beginPath(); ctx.moveTo(60, H); ctx.lineTo(300, H * 0.62); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(W - 60, H); ctx.lineTo(W - 300, H * 0.62); ctx.stroke();
  const gauges = [
    ['KNOTS', knots(s) / 220], ['ALT x100', (feet(s) % 1000) / 1000],
    ['RPM', s.throttle], ['FUEL', s.fuel / 100], ['HULL', s.hull / 100],
  ];
  gauges.forEach(([label, frac], i) => {
    const x = W / 2 + (i - 2) * 168, y = H * 0.885, r = 58;
    ctx.fillStyle = '#0b141d';
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#7fd4ff'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(x, y, r - 3, 0, Math.PI * 2); ctx.stroke();
    for (let t = 0; t <= 10; t++) {
      const a = Math.PI * 0.75 + t / 10 * Math.PI * 1.5;
      ctx.strokeStyle = 'rgba(210,240,255,0.8)'; ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * (r - 13), y + Math.sin(a) * (r - 13));
      ctx.lineTo(x + Math.cos(a) * (r - 6), y + Math.sin(a) * (r - 6));
      ctx.stroke();
    }
    const a = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
    ctx.strokeStyle = '#ffd76a'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * (r - 16), y + Math.sin(a) * (r - 16)); ctx.stroke();
    ctx.fillStyle = '#dff3ff'; ctx.font = '600 15px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(label, x, y + 34);
  });
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(7,24,38,0.62)';
  ctx.strokeStyle = 'rgba(127,212,255,0.45)';
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 12); ctx.fill(); ctx.stroke();
}

function drawHud(ctx, s, cam, camera) {
  ctx.textAlign = 'left';
  // Objective and score, top left.
  panel(ctx, 18, 16, 402, 86);
  ctx.fillStyle = '#ffd76a'; ctx.font = '700 21px system-ui, sans-serif';
  ctx.fillText('SKY COURIER', 36, 46);
  ctx.fillStyle = '#eaf6ff'; ctx.font = '600 18px system-ui, sans-serif';
  ctx.fillText(objectiveText(s), 36, 74);
  ctx.fillStyle = '#9fd8ff'; ctx.font = '600 15px system-ui, sans-serif';
  ctx.fillText(`SCORE ${s.score}   RINGS ${s.ringsHit}/8   BEST ${Math.max(s.best, s.score)}`, 36, 94 - 0);
  // Compass tape, top centre.
  panel(ctx, W / 2 - 230, 16, 460, 54);
  const hdg = headingDeg(s);
  ctx.font = '700 17px system-ui, sans-serif'; ctx.textAlign = 'center';
  for (let d = -60; d <= 60; d += 15) {
    const val = ((Math.round(hdg / 15) * 15 + d) % 360 + 360) % 360;
    const x = W / 2 + (val - hdg + (val - hdg > 180 ? -360 : val - hdg < -180 ? 360 : 0)) * 3.4;
    if (x < W / 2 - 218 || x > W / 2 + 218) continue;
    const name = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }[val];
    ctx.fillStyle = name ? '#ffd76a' : '#cfeaff';
    ctx.fillText(name || (val % 30 === 0 ? String(val / 10).padStart(2, '0') : '·'), x, 50);
  }
  ctx.fillStyle = '#ff8a3d';
  ctx.beginPath();
  ctx.moveTo(W / 2 - 9, 18); ctx.lineTo(W / 2 + 9, 18); ctx.lineTo(W / 2, 32);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffffff'; ctx.font = '700 16px system-ui, sans-serif';
  ctx.fillText(`${String(Math.round(hdg)).padStart(3, '0')}°`, W / 2, 66);
  // Speed and altitude boxes.
  tapeBox(ctx, 18, 240, 'KNOTS', Math.round(knots(s)), s.stall ? '#ff5147' : '#7fd4ff');
  tapeBox(ctx, W - 148, 284, 'ALT FT', Math.round(feet(s)), '#7fd4ff');
  ctx.textAlign = 'center';
  ctx.fillStyle = '#dff3ff'; ctx.font = '600 15px system-ui, sans-serif';
  ctx.fillText(`VS ${s.vy >= 0 ? '+' : ''}${Math.round(s.vy * 197)} fpm`, W - 83, 428);
  ctx.fillText(camera === 'cockpit' ? 'COCKPIT' : 'CHASE CAM', W - 83, 450);
  // Artificial horizon.
  drawHorizon(ctx, s, 96, 470);
  // Throttle / fuel / hull bars, bottom left.
  panel(ctx, 18, H - 128, 300, 112);
  bar(ctx, 36, H - 100, 'THROTTLE', s.throttle, '#ffb03d');
  bar(ctx, 36, H - 68, 'FUEL', s.fuel / 100, s.fuel < 20 ? '#ff5147' : '#57d977');
  bar(ctx, 36, H - 36, 'HULL', s.hull / 100, s.hull < 35 ? '#ff5147' : '#57c7d9');
  // Gear / flaps lamps, bottom right.
  panel(ctx, W - 248, H - 128, 230, 112);
  lamp(ctx, W - 196, H - 92, 'GEAR', s.gear, '#57d977');
  lamp(ctx, W - 96, H - 92, 'FLAPS', s.flaps > 0, '#ffd76a');
  ctx.fillStyle = '#dff3ff'; ctx.font = '600 16px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(`WIND ${s.wind >= 0 ? '→' : '←'} ${Math.abs(s.wind * 1.94).toFixed(0)} kt`, W - 133, H - 38);
  ctx.fillText(`TIME ${formatTime(s.time)}`, W - 133, H - 60 + 38);
  drawMinimap(ctx, s);
  drawTargetMarker(ctx, s, cam);
  if (s.stall) {
    ctx.fillStyle = 'rgba(190,30,24,0.88)';
    ctx.beginPath(); ctx.roundRect(W / 2 - 130, 128, 260, 48, 10); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = '800 27px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('STALL — NOSE DOWN', W / 2, 161);
  }
  if (s.message && s.messageT > 0 && s.phase === PHASE.FLYING) {
    ctx.font = '600 21px system-ui, sans-serif';
    const w = ctx.measureText(s.message).width + 44;
    panel(ctx, W / 2 - w / 2, 92, w, 42);
    ctx.fillStyle = '#fff8e2'; ctx.textAlign = 'center';
    ctx.fillText(s.message, W / 2, 120);
  }
}

function tapeBox(ctx, x, y, label, value, colour) {
  panel(ctx, x, y, 130, 112);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#9fd8ff'; ctx.font = '700 15px system-ui, sans-serif';
  ctx.fillText(label, x + 65, y + 30);
  ctx.fillStyle = colour; ctx.font = '800 44px system-ui, sans-serif';
  ctx.fillText(String(value), x + 65, y + 82);
}

function bar(ctx, x, y, label, frac, colour) {
  ctx.textAlign = 'left';
  ctx.fillStyle = '#dff3ff'; ctx.font = '700 13px system-ui, sans-serif';
  ctx.fillText(label, x, y + 4);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath(); ctx.roundRect(x + 86, y - 9, 168, 15, 7); ctx.fill();
  ctx.fillStyle = colour;
  ctx.beginPath(); ctx.roundRect(x + 86, y - 9, Math.max(8, 168 * clamp(frac, 0, 1)), 15, 7); ctx.fill();
}

function lamp(ctx, x, y, label, on, colour) {
  ctx.fillStyle = on ? colour : 'rgba(255,255,255,0.18)';
  ctx.shadowColor = on ? colour : 'transparent';
  ctx.shadowBlur = on ? 14 : 0;
  ctx.beginPath(); ctx.arc(x, y, 13, 0, Math.PI * 2); ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#dff3ff'; ctx.font = '700 13px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(label, x, y + 34);
}

function drawHorizon(ctx, s, x, y) {
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, 52, 0, Math.PI * 2); ctx.clip();
  ctx.translate(x, y);
  ctx.rotate(-s.bank);
  const off = clamp(s.pitch * 90, -44, 44);
  ctx.fillStyle = '#3d7ab5'; ctx.fillRect(-70, -70 + off, 140, 70);
  ctx.fillStyle = '#7a5c38'; ctx.fillRect(-70, off, 140, 70);
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-70, off); ctx.lineTo(70, off); ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = 'rgba(127,212,255,0.7)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x, y, 52, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = '#ffd76a'; ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(x - 34, y); ctx.lineTo(x - 10, y); ctx.lineTo(x, y + 8);
  ctx.lineTo(x + 10, y); ctx.lineTo(x + 34, y);
  ctx.stroke();
}

function drawMinimap(ctx, s) {
  const x = W - 196, y = 88, size = 178;
  panel(ctx, x, y, size, size);
  const toMap = (wx, wz) => [x + size / 2 + wx * 0.021, y + size / 2 - wz * 0.021];
  ctx.fillStyle = 'rgba(63,127,174,0.55)';
  ctx.fillRect(x + 6, y + 6, 34, size - 12); // the sea
  ctx.strokeStyle = '#f4f6f2'; ctx.lineWidth = 5;
  const [rx0, ry0] = toMap(0, RUNWAY.z0), [rx1, ry1] = toMap(0, RUNWAY.z1);
  ctx.beginPath(); ctx.moveTo(rx0, ry0); ctx.lineTo(rx1, ry1); ctx.stroke();
  RINGS.forEach((ring, i) => {
    const [mx, my] = toMap(ring.x, ring.z);
    ctx.strokeStyle = i < s.ring ? '#57d977' : i === s.ring ? '#ffd76a' : 'rgba(191,227,255,0.75)';
    ctx.lineWidth = i === s.ring ? 3.5 : 2;
    ctx.beginPath(); ctx.arc(mx, my, i === s.ring ? 8 : 6, 0, Math.PI * 2); ctx.stroke();
  });
  const [px, py] = toMap(s.x, s.z);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(s.heading);
  ctx.fillStyle = '#ff8a3d';
  ctx.beginPath();
  ctx.moveTo(0, -11); ctx.lineTo(7, 8); ctx.lineTo(0, 4); ctx.lineTo(-7, 8);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#dff3ff'; ctx.font = '700 12px system-ui, sans-serif'; ctx.textAlign = 'left';
  ctx.fillText('GULLHAVEN', x + 12, y + 20);
  ctx.fillText('N ↑', x + size - 38, y + 20);
}

function drawTargetMarker(ctx, s, cam) {
  if (s.phase !== PHASE.FLYING) return;
  const t = nextTarget(s);
  const dist = Math.hypot(s.x - t.x, s.y - t.y, s.z - t.z);
  const p = project(cam, t.x, t.y, t.z);
  ctx.textAlign = 'center';
  if (p && p.x > 30 && p.x < W - 30 && p.y > 30 && p.y < H - 30) {
    ctx.strokeStyle = '#ffd76a'; ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - 20); ctx.lineTo(p.x + 20, p.y);
    ctx.lineTo(p.x, p.y + 20); ctx.lineTo(p.x - 20, p.y);
    ctx.closePath(); ctx.stroke();
    ctx.fillStyle = '#fff8e2'; ctx.font = '700 16px system-ui, sans-serif';
    ctx.fillText(`${(dist / 1000).toFixed(1)} km`, p.x, p.y + 44);
  } else {
    const bearing = Math.atan2(t.x - s.x, t.z - s.z);
    let rel = bearing - s.heading;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    const x = clamp(W / 2 + rel * 420, 70, W - 70);
    ctx.fillStyle = '#ffd76a';
    ctx.beginPath();
    ctx.moveTo(x, 158); ctx.lineTo(x - 14, 182); ctx.lineTo(x + 14, 182);
    ctx.closePath(); ctx.fill();
    ctx.font = '700 16px system-ui, sans-serif';
    ctx.fillText(`${t.label} ${(dist / 1000).toFixed(1)} km`, x, 206);
  }
}

function formatTime(t) {
  const m = Math.floor(t / 60), sec = Math.floor(t % 60);
  return `${m}:${String(sec).padStart(2, '0')}`;
}

function drawTitle(ctx, s) {
  ctx.fillStyle = 'rgba(6,22,36,0.42)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd76a';
  ctx.font = '900 84px system-ui, sans-serif';
  ctx.fillText('SKY COURIER', W / 2, 196);
  ctx.fillStyle = '#eaf6ff';
  ctx.font = '600 27px system-ui, sans-serif';
  ctx.fillText('Ring Run over Gullhaven', W / 2, 240);
  ctx.font = '500 20px system-ui, sans-serif';
  ctx.fillText('Thread 8 glowing rings over river, ridge and lighthouse —', W / 2, 292);
  ctx.fillText('mind your fuel, stall and hull, then land on runway 36.', W / 2, 322);
  ctx.fillStyle = 'rgba(7,24,38,0.72)';
  ctx.beginPath(); ctx.roundRect(W / 2 - 330, 356, 660, 150, 16); ctx.fill();
  ctx.strokeStyle = 'rgba(127,212,255,0.5)'; ctx.stroke();
  ctx.fillStyle = '#dff3ff'; ctx.font = '600 19px system-ui, sans-serif';
  const lines = [
    'W / S or ↑ / ↓   pitch        A / D or ← / →   bank to turn',
    'Shift / Ctrl   throttle      Mouse   gentle steering',
    'G gear    F flaps    C camera    P pause    R restart',
  ];
  lines.forEach((line, i) => ctx.fillText(line, W / 2, 398 + i * 36));
  const pulse = 0.72 + 0.28 * Math.sin(s.time * 3.4);
  ctx.fillStyle = `rgba(255,215,106,${pulse})`;
  ctx.font = '800 30px system-ui, sans-serif';
  ctx.fillText('Press ENTER or click to take off', W / 2, 572);
  if (s.best > 0) {
    ctx.fillStyle = '#9fd8ff'; ctx.font = '600 18px system-ui, sans-serif';
    ctx.fillText(`Best sortie: ${s.best}`, W / 2, 610);
  }
}

function drawBanner(ctx, title, sub) {
  ctx.fillStyle = 'rgba(6,22,36,0.5)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd76a'; ctx.font = '900 64px system-ui, sans-serif';
  ctx.fillText(title, W / 2, H / 2 - 8);
  ctx.fillStyle = '#eaf6ff'; ctx.font = '600 22px system-ui, sans-serif';
  ctx.fillText(sub, W / 2, H / 2 + 38);
}

function drawDebrief(ctx, s) {
  ctx.fillStyle = 'rgba(6,22,36,0.55)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  const won = s.landed && s.ring >= RINGS.length;
  ctx.fillStyle = won ? '#57d977' : '#ff8a6a';
  ctx.font = '900 62px system-ui, sans-serif';
  ctx.fillText(won ? 'DELIVERY COMPLETE' : s.crashed ? 'COURIER DOWN' : 'SORTIE OVER', W / 2, 208);
  ctx.fillStyle = '#eaf6ff'; ctx.font = '600 23px system-ui, sans-serif';
  ctx.fillText(
    won ? 'Every ring threaded and a clean landing at Gullhaven.'
        : `You threaded ${s.ringsHit} of 8 rings over Gullhaven.`,
    W / 2, 256);
  panel(ctx, W / 2 - 260, 292, 520, 208);
  ctx.font = '600 21px system-ui, sans-serif';
  const rows = [
    ['Rings threaded', `${s.ringsHit} / 8`],
    ['Flight time', formatTime(s.time)],
    ['Fuel remaining', `${Math.round(s.fuel)}%`],
    ['Hull', `${Math.round(s.hull)}%`],
  ];
  if (s._breakdown) {
    rows.push(['Landing + fuel + hull + time',
      `1000 + ${s._breakdown.fuelBonus} + ${s._breakdown.hullBonus} + ${s._breakdown.timeBonus}`]);
  }
  rows.forEach(([k, v], i) => {
    ctx.textAlign = 'left'; ctx.fillStyle = '#9fd8ff';
    ctx.fillText(k, W / 2 - 228, 336 + i * 38);
    ctx.textAlign = 'right'; ctx.fillStyle = '#ffffff';
    ctx.fillText(v, W / 2 + 228, 336 + i * 38);
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd76a'; ctx.font = '800 34px system-ui, sans-serif';
  ctx.fillText(`SCORE ${s.score}    BEST ${s.best}`, W / 2, 566);
  ctx.fillStyle = '#eaf6ff'; ctx.font = '600 22px system-ui, sans-serif';
  ctx.fillText('Press ENTER to fly again', W / 2, 612);
}
