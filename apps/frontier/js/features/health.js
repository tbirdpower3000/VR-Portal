// Wade's grit (0.5.0): a simple health system. A feature of its own (js/features/health.js): setup(ctx) returns { update }.
//   - 5 points of grit, shown top left as five small revolver cylinders on one canvas, drawn again only when grit changes.
//   - The window event 'cc-hurt' { amount, from: { x, z }, by } takes amount off, flashes a red edge (a CSS vignette that
//     fades over 0.4 s) and knocks Wade 1.2 m away from detail.from over 0.18 s, in small steps that stop at the first
//     one that would put him into a box of world.solid (no shoving into walls).
//   - Grit comes back at 1 point per 8 s once 6 s have passed without a hit.
//   - At 0 grit: the screen fades to black over 1 s; Wade is placed at about (30, -0.5, 0) facing the wreck, grit refills,
//     'cc-down' fires and the line "Wade comes to on the edge of town." shows; then the black lifts over 1 s.
//   - No healing items yet.
// Every fade follows game time and is set from a list of opacity strings made once, only when its step changes: nothing
// is made per picture. For checks: ctx.world.health = { grit, max, hurt(n, from), down, flash, knock, debug }.

const MAX = 5, KNOCK = 1.2, KNOCK_T = 0.18, FLASH_T = 0.4, REGEN_WAIT = 6, REGEN_EVERY = 8, FADE_T = 1, HOLD_T = 1.6;
const R = 0.29, KNEE = 0.45, TALL = 1.75; /* (the player's cylinder, as player.js has it, a hair narrower so a wall he leans on does not stop a push along it) */
const WAKE = { x: 30, y: -0.5, z: 0 }, WRECK = { x: 75, z: -75 };
const STEPS = 20, OP = []; for (let i = 0; i <= STEPS; i++) OP.push(String(i / STEPS)); /* ('0', '0.05' ... '1': set only when the step changes) */

export function setup(ctx) {
  const { world, player } = ctx;
  const P = player.position, S = player.state;

  // ---- the page parts: the grit row (top left), the red edge, the black ----
  const css = document.createElement('style');
  css.textContent = '#cc-grit{position:fixed;left:16px;top:14px;z-index:6;pointer-events:none;width:214px;height:40px}'
    + '#cc-hurt{position:fixed;inset:0;z-index:6;pointer-events:none;opacity:0;background:radial-gradient(ellipse at center,rgba(150,0,0,0) 52%,rgba(150,10,0,.42) 76%,rgba(120,0,0,.85) 100%)}'
    + '#cc-black{position:fixed;inset:0;z-index:20;pointer-events:none;opacity:0;background:#000}'
    + '#cc-wake{position:fixed;left:50%;top:68%;transform:translateX(-50%);z-index:21;pointer-events:none;color:#efe2c6;font:20px/1.4 Georgia,"Times New Roman",serif;letter-spacing:.02em;text-shadow:0 2px 6px #000;white-space:nowrap}';
  document.head.appendChild(css);
  const grit = document.createElement('canvas'); grit.id = 'cc-grit'; grit.setAttribute('aria-label', 'Grit'); grit.setAttribute('role', 'img');
  const red = document.createElement('div'); red.id = 'cc-hurt';
  const black = document.createElement('div'); black.id = 'cc-black';
  const wake = document.createElement('div'); wake.id = 'cc-wake'; wake.textContent = 'Wade comes to on the edge of town.'; wake.hidden = true;
  document.body.append(grit, red, black, wake);
  const DPR = Math.min(2, window.devicePixelRatio || 1); grit.width = Math.round(214 * DPR); grit.height = Math.round(40 * DPR);
  const g = grit.getContext('2d'); g.scale(DPR, DPR);

  const H = { grit: MAX, max: MAX, down: false, draws: 0, hits: 0, downs: 0 };
  function draw() { // the five cylinders: brass and full for each point left, dark and empty for each one lost
    H.draws++; g.clearRect(0, 0, 214, 40);
    g.fillStyle = 'rgba(26,18,12,0.62)'; g.beginPath(); g.roundRect(0, 0, 214, 40, 8); g.fill();
    g.font = '17px Georgia, "Times New Roman", serif'; g.textBaseline = 'middle'; g.fillStyle = '#f1e4c8'; g.fillText('Grit', 10, 21);
    for (let i = 0; i < MAX; i++) {
      const cx = 66 + i * 30, cy = 20, full = i < H.grit;
      g.beginPath(); g.arc(cx, cy, 12, 0, Math.PI * 2); g.fillStyle = full ? '#c89a4a' : 'rgba(60,44,30,0.9)'; g.fill();
      g.lineWidth = 1.5; g.strokeStyle = full ? '#f4dca8' : '#6a5440'; g.stroke();
      for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3 + Math.PI / 6; g.beginPath(); g.arc(cx + Math.cos(a) * 6.6, cy + Math.sin(a) * 6.6, 2.5, 0, Math.PI * 2); g.fillStyle = full ? '#3a2414' : '#1c140e'; g.fill(); }
      g.beginPath(); g.arc(cx, cy, 1.6, 0, Math.PI * 2); g.fillStyle = full ? '#5a3e28' : '#2a1e14'; g.fill(); }
  }
  draw();

  // ---- state: plain numbers, worked on every picture ----
  const T = { since: 99, regen: 0, flash: 0, flashStep: -1, kbLeft: 0, kbx: 0, kbz: 0, blocked: 0, blackT: 0, phase: 0, blackStep: -1 }; /* (phase: 0 none, 1 fading to black, 2 holding, 3 lifting) */
  // a circle of radius R at (x, z) overlaps a solid box that stands between his knee and his head
  function inWall(x, z) {
    const sol = world.solid, y = P.y;
    for (let i = 0; i < sol.length; i++) { const b = sol[i]; if (b.max.y <= y + KNEE || b.min.y >= y + TALL) continue;
      const cx = x < b.min.x ? b.min.x : x > b.max.x ? b.max.x : x, cz = z < b.min.z ? b.min.z : z > b.max.z ? b.max.z : z, dx = x - cx, dz = z - cz;
      if (dx * dx + dz * dz < R * R) return true; }
    return false;
  }

  function hurt(amount, from) {
    if (H.down) return false; /* (out cold: nothing more lands) */
    const n = Math.max(0, Math.round(+amount || 1)); if (!n) return false;
    H.hits++; H.grit = Math.max(0, H.grit - n); draw();
    T.since = 0; T.regen = 0; T.flash = FLASH_T;
    // the push: away from where the hit came from (straight back from where he faces if it is not given)
    let dx, dz; if (from && isFinite(from.x) && isFinite(from.z)) { dx = P.x - from.x; dz = P.z - from.z; } else { dx = -Math.sin(S.yaw); dz = -Math.cos(S.yaw); }
    const d = Math.hypot(dx, dz); if (d < 1e-4) { dx = -Math.sin(S.yaw); dz = -Math.cos(S.yaw); } else { dx /= d; dz /= d; }
    T.kbx = dx; T.kbz = dz; T.kbLeft = KNOCK; T.blocked = 0;
    if (H.grit <= 0) { H.down = true; T.phase = 1; T.blackT = 0; }
    return true;
  }
  addEventListener('cc-hurt', (e) => { const d = e.detail || {}; hurt(d.amount == null ? 1 : d.amount, d.from); });

  function comeTo() { // placed at the edge of town, facing the wreck, grit full
    P.x = WAKE.x; P.y = WAKE.y; P.z = WAKE.z; S.vel.x = 0; S.vel.y = 0; S.vel.z = 0; S.air = false; S.ground = true; S.vy = 0;
    const yaw = Math.atan2(WRECK.x - WAKE.x, WRECK.z - WAKE.z); S.yaw = yaw; player.cam.yaw = yaw + Math.PI; player.cam.pitch = 0.18;
    T.kbLeft = 0; H.grit = MAX; T.since = 99; T.regen = 0; draw(); H.downs++;
    wake.hidden = false; window.dispatchEvent(new CustomEvent('cc-down'));
  }

  function update(dt) {
    // the knockback: 1.2 m over 0.18 s, in steps of at most 6 cm, each tried before it is taken
    if (T.kbLeft > 0) {
      let move = Math.min(T.kbLeft, KNOCK * dt / KNOCK_T); T.kbLeft -= move;
      while (move > 1e-6) { const s = move < 0.06 ? move : 0.06; move -= s;
        const nx = P.x + T.kbx * s, nz = P.z + T.kbz * s;
        if (inWall(nx, nz)) { T.kbLeft = 0; T.blocked++; break; }
        P.x = nx; P.z = nz; } }
    // the red edge
    const fs = Math.round(STEPS * T.flash / FLASH_T); if (fs !== T.flashStep) { T.flashStep = fs; red.style.opacity = OP[fs]; } /* (shown at full on the first picture after a hit, however long that picture took) */
    if (T.flash > 0) T.flash = Math.max(0, T.flash - dt);
    // grit coming back
    if (!H.down) { T.since += dt;
      if (T.since >= REGEN_WAIT && H.grit < MAX) { T.regen += dt; if (T.regen >= REGEN_EVERY) { T.regen -= REGEN_EVERY; H.grit++; draw(); } } else T.regen = 0; }
    // out cold: to black, come to, back from black
    if (T.phase) { T.blackT += dt;
      if (T.phase === 1 && T.blackT >= FADE_T) { T.phase = 2; T.blackT = 0; comeTo(); }
      else if (T.phase === 2 && T.blackT >= HOLD_T) { T.phase = 3; T.blackT = 0; }
      else if (T.phase === 3 && T.blackT >= FADE_T) { T.phase = 0; T.blackT = 0; H.down = false; wake.hidden = true; } }
    const k = T.phase === 1 ? Math.min(1, T.blackT / FADE_T) : T.phase === 2 ? 1 : T.phase === 3 ? Math.max(0, 1 - T.blackT / FADE_T) : 0;
    const bs = Math.round(STEPS * k); if (bs !== T.blackStep) { T.blackStep = bs; black.style.opacity = OP[bs]; }
  }

  world.health = H;
  H.hurt = (n, from) => hurt(n == null ? 1 : n, from);
  Object.defineProperties(H, { flash: { get: () => T.flash }, knock: { get: () => T.kbLeft }, blocked: { get: () => T.blocked }, phase: { get: () => T.phase }, since: { get: () => T.since } });
  H.debug = { inWall, set(n) { H.grit = Math.max(0, Math.min(MAX, n | 0)); draw(); } };
  return { update };
}
