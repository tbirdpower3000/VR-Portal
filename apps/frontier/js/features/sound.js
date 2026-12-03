// Copper Creek: sound (0.5.x). Made entirely in code with the Web Audio API: no sound files.
//   wind (filtered noise that swells and fades, with 5-10 s of quiet between gusts), footsteps from the walk phase
//   (plank knock or dirt crunch by where he stands; louder and quicker running), a spur jingle on some steps, creaks
//   from the half-doors, and an original honky-tonk piano tune (stride bass, 16 bars, looping) placed at the piano,
//   quieter with distance and muffled (low-pass about 1.5 kHz) when heard from outside the saloon.
// Nothing sounds until the first click or key press (browsers require it); nothing sounds behind the start card.
// M mutes and unmutes (remembered: store 'mute'). store 'volume' (0..1, default 0.8) is the master level.
// 0.5.x adds: a revolver report on every shot ('cc-shot': a crack and a thump, a boxy tail indoors); the shot stops the
//   piano for 3.5 s (it starts again at bar 1, two bars played timidly), with a three-part canyon echo outdoors and a
//   clashing cluster if the piano itself is hit; the crashed ship hums within 45 m (55 and 55.6 Hz, beating) and every
//   20-30 s sings bar 1 of the tune low and slow with one note wrong, and spurs ring a fifth lower within 12 m of it;
//   and in about one wind gap in four, outdoors and 20 m or more from the piano, someone whistles bars 3-4.
// window.__frontierSound holds the numbers the check (test/check-sound.cjs) reads in place of listening.
const PIANO = [6.8, 1, 5.6], SHIP = [75, -0.5, -75], MID = (n) => 440 * Math.pow(2, (n - 69) / 12);

// ---- the tune: original, 4/4 at 132 beats a minute, eight eighth-notes to a bar, swung a little ----
// Melody: a number is a note (MIDI) starting on that eighth, -1 holds the note, 0 is a rest.
const MELODY = [
  [76, -1, 79, 76, 72, -1, 74, 76], [79, -1, -1, 76, 74, 72, 0, 0], [74, -1, 77, 74, 71, -1, 74, 77], [76, -1, 72, -1, 67, -1, 0, 0],
  [77, -1, 81, 77, 72, -1, 77, 81], [84, -1, -1, 81, 77, -1, 0, 0], [76, -1, 79, 76, 72, -1, 76, 79], [83, 81, 79, 77, 74, -1, 71, 0],
  [81, -1, 76, 81, 84, -1, 81, 76], [72, -1, 76, -1, 81, -1, 0, 0], [78, -1, 81, 78, 74, -1, 78, 81], [79, -1, 77, 74, 71, -1, 0, 0],
  [76, 79, 84, -1, 79, 76, 72, -1], [73, -1, 76, 79, 81, -1, 79, 76], [74, -1, 78, 81, 84, 81, 78, 74], [71, -1, 74, 77, 72, -1, 0, 0],
];
// Chords per bar: [bass on beat 1, bass on beat 3, the chord struck on beats 2 and 4]
const CH = { C: [36, 43, [60, 64, 67]], CG: [43, 36, [60, 64, 67]], G7: [43, 38, [59, 62, 65]], F: [41, 36, [57, 60, 65]], Am: [45, 40, [60, 64, 69]], D7: [38, 45, [60, 66, 69]], A7: [45, 40, [61, 64, 67]] };
const BARS = ['C', 'C', 'G7', 'C', 'F', 'F', 'CG', 'G7', 'Am', 'Am', 'D7', 'G7', 'C', 'A7', 'D7', 'G7'];
const BEAT = 60 / 132, EIGHTH = BEAT / 2, LOOP_REST = 2 * 4 * BEAT, SWING = 0.16 * EIGHTH;
const TUNE = (() => { // every note of one pass, as { t, n, d, v } seconds from its start
  const ev = [];
  MELODY.forEach((bar, b) => {
    const t0 = b * 8 * EIGHTH; let i = 0;
    while (i < 8) { const n = bar[i]; if (n > 0) { let j = i + 1; while (j < 8 && bar[j] === -1) j++; const st = t0 + i * EIGHTH + (i % 2 ? SWING : 0); ev.push({ t: st, n, d: Math.max(0.12, (j - i) * EIGHTH * 0.92), v: i % 4 === 0 ? 0.9 : 0.7 }); i = j; } else i++; }
    const c = CH[BARS[b]], tb = b * 4 * BEAT;
    ev.push({ t: tb, n: c[0], d: BEAT * 0.9, v: 0.95 }); ev.push({ t: tb + 2 * BEAT, n: c[1], d: BEAT * 0.9, v: 0.85 });
    for (const k of [1, 3]) c[2].forEach((n, q) => ev.push({ t: tb + k * BEAT + q * 0.012, n, d: BEAT * 0.55, v: 0.45 }));
  });
  ev.sort((a, b) => a.t - b.t); return ev;
})(), TUNE_LEN = 16 * 4 * BEAT + LOOP_REST;
// A few bars of the melody alone, as { t, n, d } at a given length of eighth-note (the ship and the whistler use it)
const phrase = (bars, eighth) => { const ev = []; bars.forEach((b, k) => { const m = MELODY[b]; let i = 0; while (i < 8) { if (m[i] > 0) { let j = i + 1; while (j < 8 && m[j] === -1) j++; ev.push({ t: (k * 8 + i) * eighth, n: m[i], d: (j - i) * eighth }); i = j; } else i++; } }); return ev; };
const SHIP_TUNE = phrase([0], EIGHTH * 2), WHISTLE_TUNE = phrase([2, 3], EIGHTH / 0.6); /* (bar 1 at half speed; bars 3-4 at 60% speed) */
const ECHO = [[0.4, 0.35, 1400, 0.24], [0.9, 0.45, 800, 0.14], [1.6, 0.6, 450, 0.08]]; /* (canyon echo: seconds after the shot, length, low-pass, level) */

export async function setup(ctx) {
  const { camera, player, world, store } = ctx, SZ = world.size;
  const S = window.__frontierSound = {
    started: false, ctxState: "none", muted: !!store.get('mute', false), volume: +store.get('volume', 0.8),
    playing: false, steps: { plank: 0, dirt: 0 }, spurs: 0, creaks: 0, pianoNotes: 0, pianoGain: 0, pianoCutoff: 0, pianoDist: 0, inside: true,
    windLevel: 0, wind: { phase: 'gust', t: 0, len: 12, gaps: [] }, master: 0, tune: { bars: MELODY.length, notes: TUNE.length, seconds: TUNE_LEN },
    last: '', windTick: null, files: 0,
    shots: 0, lastShot: null, shotStops: 0, echoes: 0, lastEcho: [], clusters: 0, pianoHush: 0, pianoBus: 0, pianoRestarts: 0, pianoBar: 0, pianoVel: 1, nervousNotes: 0,
    shipHum: 0, shipPhrases: 0, ship: { dist: 999, next: 25, last: null }, spursLow: 0, whistles: 0, whistle: { chance: 0.25, until: 0, last: null, skipped: '' },
  };
  let A = null, out = null, noise = null, windG = null, windLP = null, windBP = null, pianoBus = null, pianoLP = null, pianoPan = null, humG = null;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), rnd = (a, b) => a + Math.random() * (b - a);
  S.ship.next = rnd(20, 30);

  // ---- wind: a gap of 5-10 s of nothing, then a gust of 8-18 s that eases in and out ----
  const W = S.wind, newGap = () => rnd(5, 10), smooth = (u) => u * u * (3 - 2 * u);
  W.gap = newGap(); W.gust = rnd(8, 18); W.phase = 'gust'; W.t = 0; W.len = W.gust;
  function windTick(dt) {
    W.t += dt;
    if (W.t >= W.len) { W.t -= W.len; if (W.phase === 'gust') { W.phase = 'gap'; W.len = W.gap = newGap(); W.gaps.push(W.len); if (W.gaps.length > 40) W.gaps.shift(); } else { W.phase = 'gust'; W.len = W.gust = rnd(8, 18); } }
    if (W.phase === 'gap') S.windLevel = 0;
    else { const u = W.t / W.len, ramp = Math.min(smooth(clamp(u / 0.2, 0, 1)), smooth(clamp((1 - u) / 0.2, 0, 1))); S.windLevel = ramp * (0.75 + 0.25 * Math.sin(W.t * 0.9 + W.len)); }
  }
  S.windTick = windTick;

  // ---- starting (needs a gesture) ----
  function start() {
    if (A) { if (A.state === 'suspended') A.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    A = new AC(); S.started = true;
    const comp = A.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
    out = A.createGain(); out.gain.value = 0; out.connect(comp); comp.connect(A.destination);
    const nb = A.createBuffer(1, A.sampleRate * 3, A.sampleRate), d = nb.getChannelData(0); let b0 = 0; for (let i = 0; i < d.length; i++) { b0 = b0 * 0.97 + (Math.random() * 2 - 1) * 0.03; d[i] = (Math.random() * 2 - 1) * 0.6 + b0 * 6; } noise = nb;
    const ws = A.createBufferSource(); ws.buffer = noise; ws.loop = true; windLP = A.createBiquadFilter(); windLP.type = 'lowpass'; windLP.frequency.value = 500;
    windBP = A.createBiquadFilter(); windBP.type = 'bandpass'; windBP.frequency.value = 700; windBP.Q.value = 5; windG = A.createGain(); windG.gain.value = 0;
    const wb = A.createGain(); wb.gain.value = 0.35; ws.connect(windLP); ws.connect(windBP); windBP.connect(wb); wb.connect(windLP); windLP.connect(windG); windG.connect(out); ws.start();
    pianoBus = A.createGain(); pianoBus.gain.value = 0; pianoLP = A.createBiquadFilter(); pianoLP.type = 'lowpass'; pianoLP.frequency.value = 9000; pianoLP.Q.value = 0.5;
    pianoPan = A.createStereoPanner ? A.createStereoPanner() : null; pianoBus.connect(pianoLP); if (pianoPan) { pianoLP.connect(pianoPan); pianoPan.connect(out); } else pianoLP.connect(out);
    pianoT0 = A.currentTime + 1.5; pianoNext = 0;
    const h1 = A.createOscillator(), h2 = A.createOscillator(); h1.frequency.value = 55; h2.frequency.value = 55.6; humG = A.createGain(); humG.gain.value = 0; h1.connect(humG); h2.connect(humG); humG.connect(out); h1.start(); h2.start(); /* (the ship's hum: made once, turned up by distance) */
  }
  const onGesture = () => start();
  addEventListener('click', onGesture); addEventListener('keydown', onGesture);
  addEventListener('keydown', (e) => { if (e.code !== 'KeyM' || e.repeat || /^(INPUT|SELECT|TEXTAREA)$/.test((e.target && e.target.tagName) || '')) return; S.muted = !S.muted; store.set('mute', S.muted); });

  // ---- one-shot sounds ----
  const noiseShot = (t, dur, type, f, q, g, dest) => { const s = A.createBufferSource(); s.buffer = noise; const fl = A.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const e = A.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + 0.006); e.gain.exponentialRampToValueAtTime(0.0008, t + dur); s.connect(fl); fl.connect(e); e.connect(dest || out); s.start(t, Math.random() * 2, dur + 0.05); };
  const tone = (t, dur, type, f0, f1, g, dest, q) => { const o = A.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur); const e = A.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + 0.004); e.gain.exponentialRampToValueAtTime(0.0008, t + dur); o.connect(e); e.connect(dest || out); o.start(t); o.stop(t + dur + 0.05); };
  function footstep(plank, run) {
    const t = A.currentTime + 0.005, g = run ? 1.5 : 1, pv = rnd(0.9, 1.1);
    if (plank) { tone(t, 0.16, 'sine', 140 * pv, 62 * pv, 0.5 * g); noiseShot(t, 0.07, 'lowpass', 700 * pv, 0.7, 0.35 * g); noiseShot(t, 0.14, 'bandpass', 260 * pv, 9, 0.5 * g); } /* (a hollow knock: a short thud with a boxy ring) */
    else { noiseShot(t, 0.14, 'bandpass', 1700 * pv, 0.8, 0.22 * g); noiseShot(t, 0.09, 'lowpass', 500, 0.5, 0.2 * g); } /* (a soft crunch) */
    S.steps[plank ? 'plank' : 'dirt']++;
    if (Math.random() < (run ? 0.7 : 0.45)) { jingle(t + 0.02, run ? 1.3 : 1); }
  }
  function jingle(t, g) { S.spurs++; const low = S.ship.dist < 12; if (low) S.spursLow++; const base = 3200 * rnd(0.92, 1.08) * (low ? 2 / 3 : 1); /* (near the ship the spurs ring a fifth lower) */ [1, 1.52, 2.23, 3.1].forEach((r, i) => tone(t + i * 0.018 * rnd(0.6, 1.4), 0.16 + 0.05 * i, 'sine', base * r, null, 0.035 * g / (1 + i * 0.4))); }
  function creak(g, atDist) {
    const t = A.currentTime + 0.01, dur = rnd(0.35, 0.6), f = rnd(120, 190), o = A.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f, t);
    for (let k = 1; k < 8; k++) o.frequency.linearRampToValueAtTime(f * rnd(0.8, 1.7), t + dur * k / 8);
    const bp = A.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = rnd(500, 800); bp.Q.value = 6; const e = A.createGain(); const gg = 0.12 * g / (1 + atDist * atDist / 30);
    e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(gg, t + 0.05); e.gain.linearRampToValueAtTime(gg * 0.6, t + dur * 0.6); e.gain.linearRampToValueAtTime(0, t + dur); o.connect(bp); bp.connect(e); e.connect(out); o.start(t); o.stop(t + dur + 0.05); S.creaks++;
  }

  // ---- the piano: three slightly detuned strings per note, a hammer tick, a bright start that mellows (honky-tonk) ----
  let pianoT0 = 0, pianoNext = 0, nervousT0 = -1, hushUntil = 0, wasHush = false;
  function pianoNote(t, n, d, v) {
    const f = MID(n), dec = clamp(0.5 + d * 1.1, 0.5, 1.4), lp = A.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(Math.min(7000, f * 9), t); lp.frequency.exponentialRampToValueAtTime(Math.max(900, f * 2.2), t + 0.4);
    const e = A.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(0.16 * v, t + 0.006); e.gain.exponentialRampToValueAtTime(0.16 * v * 0.35, t + 0.12); e.gain.exponentialRampToValueAtTime(0.0006, t + dec); lp.connect(e); e.connect(pianoBus);
    [-14, 0, 11].forEach((c, i) => { const o = A.createOscillator(); o.type = i === 1 ? 'triangle' : 'sawtooth'; o.frequency.value = f; o.detune.value = c + rnd(-3, 3); const og = A.createGain(); og.gain.value = i === 1 ? 0.8 : 0.35; o.connect(og); og.connect(lp); o.start(t); o.stop(t + dec + 0.05); });
    noiseShot(t, 0.03, 'bandpass', Math.min(5000, f * 4), 1.5, 0.05 * v, pianoBus); S.pianoNotes++;
  }
  function pianoPlan() { // keep about 0.6 s of the tune scheduled ahead
    const now = A.currentTime; if (now + 0.6 < pianoT0) return;
    for (let guard = 0; guard < 200; guard++) {
      const idx = pianoNext % TUNE.length, loop = Math.floor(pianoNext / TUNE.length), ev = TUNE[idx], t = pianoT0 + loop * TUNE_LEN + ev.t;
      if (t > now + 0.6) break; pianoNext++; if (t <= now - 0.05) continue;
      const shy = pianoT0 === nervousT0 && loop === 0 && ev.t < 8 * BEAT - 0.01; /* (after a shot: the first two bars at half strength) */
      pianoNote(Math.max(t, now), ev.n, ev.d, shy ? ev.v * 0.5 : ev.v); S.pianoBar = Math.floor(ev.t / (4 * BEAT) + 0.02) + 1; S.pianoVel = shy ? 0.5 : 1; if (shy) S.nervousNotes++;
    }
  }

  // ---- a shot: the revolver's report, the piano stops, the canyon answers (outdoors) ----
  function cluster(t) { // the piano itself was hit: six clashing strings through one filter
    const lp = A.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3200; const e = A.createGain(), g = 0.3 * S.pianoGain;
    e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + 0.006); e.gain.exponentialRampToValueAtTime(0.0006, t + 1.1); lp.connect(e); e.connect(pianoLP);
    [48, 49, 54, 55, 58, 61].forEach((n) => { const o = A.createOscillator(); o.type = 'sawtooth'; o.frequency.value = MID(n); o.detune.value = rnd(-12, 12); o.connect(lp); o.start(t); o.stop(t + 1.2); }); S.clusters++;
  }
  function onShot(e) {
    if (!A || A.state !== 'running' || !S.playing) return;
    const d = (e && e.detail) || {}, now = A.currentTime, t = now + 0.005, o = d.origin, pt = d.point, indoors = S.inside, C = camera.position;
    const od = o ? Math.hypot(o.x - C.x, o.y - C.y, o.z - C.z) : 0, g = (indoors ? 0.7 : 1) / (1 + od * od / 400);
    noiseShot(t, 0.11, 'highpass', 1700, 0.7, 0.9 * g); tone(t, 0.2, 'sine', 140, 42, 0.8 * g); /* (the crack and the thump) */
    if (indoors) noiseShot(t + 0.015, 0.3, 'bandpass', 380, 3, 0.35 * g); /* (a short boxy room) */
    S.shots++; S.lastShot = { indoors, gain: g, tail: indoors, fromOrigin: od };
    if (pt && Math.hypot(pt.x - PIANO[0], pt.y - PIANO[1], pt.z - PIANO[2]) < 2) cluster(t);
    pianoBus.gain.cancelScheduledValues(now); pianoBus.gain.setTargetAtTime(0, now, 0.012); hushUntil = now + 3.5; S.shotStops++; /* (silent within 0.05 s) */
    if (!indoors) { S.lastEcho = ECHO.map(([at, len, f, lv]) => { noiseShot(t + at, len, 'lowpass', f, 0.7, lv); S.echoes++; return { at, cutoff: f, gain: lv }; }); }
  }
  addEventListener('cc-shot', onShot);

  // ---- the ship sings bar 1 back: low, slow, sliding between the notes, wobbling, and one note wrong ----
  function shipSing(level) {
    const t0 = A.currentTime + 0.05, o = A.createOscillator(), l = A.createOscillator(), lg = A.createGain(), e = A.createGain(), right = SHIP_TUNE.map((x) => x.n - 24);
    const wrong = Math.floor(Math.random() * right.length) % right.length, notes = right.map((n, i) => n + (i === wrong ? (Math.random() < 0.5 ? -1 : 1) : 0)), end = SHIP_TUNE[SHIP_TUNE.length - 1], dur = end.t + end.d, g = 0.16 * level;
    o.type = 'sine'; o.frequency.setValueAtTime(MID(notes[0]), t0); SHIP_TUNE.forEach((x, i) => { if (i) o.frequency.setTargetAtTime(MID(notes[i]), t0 + x.t, 0.09); });
    l.frequency.value = 7; lg.gain.value = 3; l.connect(lg); lg.connect(o.frequency);
    e.gain.setValueAtTime(0, t0); e.gain.linearRampToValueAtTime(g, t0 + 0.3); e.gain.setValueAtTime(g, t0 + dur - 0.2); e.gain.linearRampToValueAtTime(0, t0 + dur + 0.6);
    o.connect(e); e.connect(out); o.start(t0); l.start(t0); o.stop(t0 + dur + 0.7); l.stop(t0 + dur + 0.7);
    S.shipPhrases++; S.ship.last = { notes, right, wrong, seconds: dur, wobble: 7 };
  }

  // ---- a lone whistle in a wind gap: bars 3-4, slower, with vibrato and a little breath, drifting across ----
  function whistleMaybe(now) {
    const Wh = S.whistle; Wh.skipped = '';
    if (Math.random() >= Wh.chance) { Wh.skipped = 'chance'; return; } if (S.inside) { Wh.skipped = 'indoors'; return; }
    if (S.pianoDist < 20) { Wh.skipped = 'piano'; return; } if (now < Wh.until) { Wh.skipped = 'busy'; return; }
    const t0 = now + rnd(0.3, 0.8), end = WHISTLE_TUNE[WHISTLE_TUNE.length - 1], dur = end.t + end.d, side = Math.random() < 0.5 ? -0.5 : 0.5;
    const o = A.createOscillator(), l = A.createOscillator(), lg = A.createGain(), ns = A.createBufferSource(), bp = A.createBiquadFilter(), bg = A.createGain(), e = A.createGain(), pan = A.createStereoPanner ? A.createStereoPanner() : null;
    o.type = 'sine'; o.frequency.setValueAtTime(MID(WHISTLE_TUNE[0].n), t0); l.frequency.value = 5; lg.gain.value = 7; l.connect(lg); lg.connect(o.frequency);
    ns.buffer = noise; ns.loop = true; bp.type = 'bandpass'; bp.Q.value = 4; bp.frequency.setValueAtTime(MID(WHISTLE_TUNE[0].n) * 2, t0); bg.gain.value = 0.5; ns.connect(bp); bp.connect(bg); bg.connect(e); o.connect(e); e.gain.setValueAtTime(0, t0);
    WHISTLE_TUNE.forEach((x) => { const ti = t0 + x.t, f = MID(x.n); o.frequency.setTargetAtTime(f, ti, 0.025); bp.frequency.setTargetAtTime(f * 2, ti, 0.05); e.gain.setTargetAtTime(0.06, ti, 0.04); e.gain.setTargetAtTime(0, ti + x.d * 0.85, 0.06); });
    if (pan) { pan.pan.setValueAtTime(side, t0); pan.pan.linearRampToValueAtTime(-side, t0 + dur); e.connect(pan); pan.connect(out); } else e.connect(out);
    for (const n of [o, l, ns]) { n.start(t0); n.stop(t0 + dur + 0.4); }
    Wh.until = t0 + dur; S.whistles++; Wh.last = { notes: WHISTLE_TUNE.map((x) => x.n), seconds: dur, speed: 0.6, vibrato: 5, pianoDist: S.pianoDist };
  }

  // ---- every picture ----
  const lastDoor = [0, 0], doorCool = [0, 0]; let lastIdx = null, T = 0, lastWind = W.phase; const FW = new ctx.THREE.Vector3(); /* (one, reused: nothing new each picture) */
  function update(dt, t, playing) {
    S.playing = !!playing; windTick(dt); T += dt; const P = player.position, ps = player.state;
    S.ctxState = A ? A.state : 'none';
    S.inside = P.x > SZ.X0 && P.x < SZ.X1 && P.z > SZ.Z0 && P.z < SZ.Z1;
    const dx = camera.position.x - PIANO[0], dy = camera.position.y - PIANO[1], dz = camera.position.z - PIANO[2], dist = Math.hypot(dx, dy, dz);
    S.pianoDist = dist; const pg = (1 / (1 + (dist / 5) * (dist / 5))) * (S.inside ? 1 : 0.55); S.pianoGain = pg; S.pianoCutoff = S.inside ? 9000 : 1500;
    const audible = !S.muted && playing; S.master = audible ? clamp(S.volume, 0, 1) : 0;
    const idx = Math.floor(ps.phase / Math.PI), moving = ps.speed > 0.5 && ps.ground !== false;
    S.ship.dist = Math.hypot(P.x - SHIP[0], P.y - SHIP[1], P.z - SHIP[2]); const hum = clamp(1 - S.ship.dist / 45, 0, 1); S.shipHum = hum;
    const gapBegan = W.phase === 'gap' && lastWind !== 'gap'; lastWind = W.phase;
    if (!A) { lastIdx = idx; return; }
    const now = A.currentTime, hush = now < hushUntil; S.pianoHush = hush ? hushUntil - now : 0;
    if (wasHush && !hush) { pianoT0 = now + 0.15; pianoNext = 0; nervousT0 = pianoT0; S.pianoRestarts++; } wasHush = hush; /* (the quiet after a shot is over: from bar 1 again) */
    S.pianoBus = hush ? 0 : pg * 0.9; humG.gain.setTargetAtTime(hum * 0.22, now, 0.4);
    out.gain.setTargetAtTime(S.master, now, 0.15);
    windG.gain.setTargetAtTime(S.windLevel * (S.inside ? 0.12 : 0.3), now, 0.8); windLP.frequency.setTargetAtTime(S.inside ? 380 : 700 + 500 * S.windLevel, now, 0.5); windBP.frequency.setTargetAtTime(500 + 500 * Math.sin(T * 0.23) + 300 * S.windLevel, now, 0.5);
    pianoBus.gain.setTargetAtTime(S.pianoBus, now, hush ? 0.012 : 0.1); pianoLP.frequency.setTargetAtTime(S.pianoCutoff, now, 0.25);
    if (pianoPan) { camera.getWorldDirection(FW); const fw = FW; const ang = Math.atan2(PIANO[0] - camera.position.x, PIANO[2] - camera.position.z) - Math.atan2(fw.x, fw.z); pianoPan.pan.setTargetAtTime(clamp(-Math.sin(ang) * 0.7 * clamp(dist / 4, 0, 1), -0.8, 0.8), now, 0.1); }
    if (A.state === 'running' && playing && !hush) pianoPlan();
    if (A.state !== 'running' || !playing) { lastIdx = idx; return; }
    if (hum > 0) { S.ship.next -= dt; if (S.ship.next <= 0) { S.ship.next = rnd(20, 30); shipSing(hum); } }
    if (gapBegan) whistleMaybe(now);
    if (idx !== lastIdx && moving) { footstep(P.y > -0.25, ps.speed > 3); }
    lastIdx = idx;
    (world.doors || []).forEach((dr, i) => { const v = Math.abs(dr.a - lastDoor[i]) / Math.max(dt, 0.001); lastDoor[i] = dr.a; doorCool[i] -= dt; if (v > 0.8 && doorCool[i] <= 0) { doorCool[i] = 0.5; creak(clamp(v / 3, 0.4, 1) * (S.muted ? 0 : 1), Math.hypot(camera.position.x - dr.pivot.position.x, camera.position.z - dr.pivot.position.z)); } });
  }
  return { update };
}
