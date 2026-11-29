// @author Code Lab (Grok Bot) | @tag CODELAB-SKY | @created 2026-11-29 | @baseline VR-Portal a38e2b4960e7c43786cd7cb8e8d39da56ca0bea0
// CODELAB-SKY: the sky viewer's own sums, with no three.js and no page, so node can check them (test/run-tests.cjs).
// One 3x3 matrix per picture turns every star's J2000 direction into the room's frame; the graphics chip applies it.
// Room frame (three.js): +X east, +Y up, -Z north. Accuracy: precession (IAU 1976) + mean sidereal time (IAU 1982);
// nutation, aberration and refraction are left out (each well under 0.1 degree except refraction near the horizon).
(function (root) {
  'use strict';
  const D = Math.PI / 180;
  const SKY = {};
  SKY.julian = (date) => date.getTime() / 86400000 + 2440587.5; // UTC as UT1: under a second out, 0.004 degrees of sky
  // Greenwich mean sidereal time, degrees (IAU 1982, as in Meeus 12.4)
  SKY.gmst = function (date) {
    const jd = SKY.julian(date), T = (jd - 2451545.0) / 36525;
    const g = 280.46061837 + 360.98564736629 * (jd - 2451545.0) + 0.000387933 * T * T - (T * T * T) / 38710000;
    return ((g % 360) + 360) % 360;
  };
  // precession from J2000 to the date (IAU 1976: Lieske's zeta, z, theta), row-major 3x3, v_date = P v_J2000
  SKY.precession = function (date) {
    const T = (SKY.julian(date) - 2451545.0) / 36525, as = D / 3600;
    const ze = (2306.2181 * T + 0.30188 * T * T + 0.017998 * T * T * T) * as;
    const z = (2306.2181 * T + 1.09468 * T * T + 0.018203 * T * T * T) * as;
    const th = (2004.3109 * T - 0.42665 * T * T - 0.041833 * T * T * T) * as;
    const cz = Math.cos(ze), sz = Math.sin(ze), cZ = Math.cos(z), sZ = Math.sin(z), ct = Math.cos(th), st = Math.sin(th);
    return [cz * ct * cZ - sz * sZ, -sz * ct * cZ - cz * sZ, -st * cZ,
            cz * ct * sZ + sz * cZ, -sz * ct * sZ + cz * cZ, -st * sZ,
            cz * st, -sz * st, ct];
  };
  const mul = (A, B) => { const C = new Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[i * 3 + j] = A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j]; return C; };
  SKY.mul = mul;
  // equator of date -> room frame, for latitude lat and east longitude lon (degrees)
  SKY.dateToRoom = function (date, lat, lon) {
    const L = (SKY.gmst(date) + lon) * D, p = lat * D, cL = Math.cos(L), sL = Math.sin(L), cp = Math.cos(p), sp = Math.sin(p);
    // east, up, -north as rows (H = LST - RA; worked out in README.md)
    return [-sL, cL, 0,
            cp * cL, cp * sL, sp,
            sp * cL, sp * sL, -cp];
  };
  // the one matrix: J2000 direction -> room frame
  SKY.j2000ToRoom = (date, lat, lon) => mul(SKY.dateToRoom(date, lat, lon), SKY.precession(date));
  SKY.vec = (raDeg, decDeg) => { const a = raDeg * D, d = decDeg * D; return [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)]; };
  SKY.apply = (M, v) => [M[0] * v[0] + M[1] * v[1] + M[2] * v[2], M[3] * v[0] + M[4] * v[1] + M[5] * v[2], M[6] * v[0] + M[7] * v[1] + M[8] * v[2]];
  // room vector -> { alt, az } degrees (az from north through east)
  SKY.altaz = (r) => ({ alt: Math.asin(Math.max(-1, Math.min(1, r[1]))) / D, az: ((Math.atan2(r[0], -r[2]) / D) % 360 + 360) % 360 });
  SKY.roomFromAltAz = (alt, az) => { const a = alt * D, z = az * D; return [Math.sin(z) * Math.cos(a), Math.sin(a), -Math.cos(z) * Math.cos(a)]; };
  // stars.bin -> typed arrays (see tools/build-data.cjs for the layout)
  SKY.parseStars = function (ab) {
    const dv = new DataView(ab), magic = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
    if (magic !== 'SKY1') throw new Error('stars.bin: wrong file');
    const n = dv.getUint32(4, true), pos = new Float32Array(n * 3), mag = new Float32Array(n), bv = new Float32Array(n), hr = new Uint16Array(n), ra = new Float32Array(n), dec = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const o = 8 + i * 10;
      ra[i] = (dv.getUint16(o, true) / 65536) * 360; dec[i] = (dv.getInt16(o + 2, true) / 32767) * 90;
      mag[i] = dv.getInt16(o + 4, true) / 100; bv[i] = dv.getInt16(o + 6, true) / 1000; hr[i] = dv.getUint16(o + 8, true);
      const v = SKY.vec(ra[i], dec[i]); pos[i * 3] = v[0]; pos[i * 3 + 1] = v[1]; pos[i * 3 + 2] = v[2];
    }
    return { n, pos, mag, bv, hr, ra, dec };
  };
  // where the view looks, in the room's terms of north: compass heading (degrees, clockwise from north) of a room vector
  SKY.heading = (x, z) => ((Math.atan2(x, -z) / D) % 360 + 360) % 360;
  // the turn (about up) that puts the sky's north where the compass says: room heading h, true heading t of the same look
  SKY.northTurn = (roomHeading, trueHeading) => ((((trueHeading - roomHeading) % 360) + 540) % 360) - 180;
  // the place used when the phone's own is not known: a public, neutral default (New York City)
  SKY.DEFAULT_PLACE = { lat: 40.7128, lon: -74.006, name: 'New York City' };
  // CODELAB-SKY (v0.2.0): star colour from B-V, one ramp for the page's shader and for node's checks. The ramp used to
  // stop at 1.8, so every redder star (Betelgeuse 1.85, Antares 1.83, and 60 more up to 2.5) came out one colour; it now
  // runs on to 2.5. Each stop: [B-V where the step starts, where it ends, the colour reached].
  SKY.BV_START = [0.62, 0.72, 1.0];
  SKY.BV_STOPS = [[-0.4, 0.0, [0.86, 0.91, 1.0]], [0.0, 0.6, [1.0, 0.98, 0.92]], [0.6, 1.1, [1.0, 0.84, 0.6]], [1.1, 1.5, [1.0, 0.7, 0.46]], [1.5, 2.0, [1.0, 0.56, 0.34]], [2.0, 2.5, [1.0, 0.45, 0.27]]];
  const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  SKY.bvColour = (b) => SKY.BV_STOPS.reduce((c, [a, z, to]) => { const t = smooth(a, z, b); return c.map((v, i) => v + (to[i] - v) * t); }, SKY.BV_START.slice());
  const f = (x) => (Number.isInteger(x) ? x.toFixed(1) : String(x)), v3 = (c) => 'vec3(' + c.map(f).join(', ') + ')';
  SKY.bvGlsl = () => 'vec3 bvColour(float b) {\n  vec3 c = ' + v3(SKY.BV_START) + ';\n' + SKY.BV_STOPS.map(([a, z, to]) => '  c = mix(c, ' + v3(to) + ', smoothstep(' + f(a) + ', ' + f(z) + ', b));\n').join('') + '  return c;\n}';
  // CODELAB-SKY (v0.2.0): the ground, 'solid' (as before: what is below the horizon is hidden) or 'clear' (see-through:
  // the whole sphere, what is below a little dimmed). The address (?ground=solid|clear) wins for that visit; then the
  // phone's last choice; then see-through, the owner's ask of 29 Nov 2026 ("see through the earth").
  SKY.groundMode = (param, stored) => { const g = (x) => (x === 'solid' ? 'solid' : x === 'clear' || x === 'see-through' ? 'clear' : null); return g(param) || g(stored) || 'clear'; };
  // CODELAB-SKY (v0.2.0): the way home by looking, now that looking down is ordinary use. Looking down, even at your
  // feet, does nothing by itself: the head must rest on the Home mark at the very bottom of the sky (within coneDeg of
  // straight down) for dwellMs, or a pinch is made while it is there. step(now, pitchDeg) -> { at, part, home }.
  SKY.homeWay = function (opt) {
    const o = Object.assign({ coneDeg: 8, dwellMs: 2500 }, opt || {});
    let since = 0;
    return {
      o,
      step(now, pitchDeg) {
        const at = pitchDeg <= -90 + o.coneDeg;
        since = at ? since || now : 0;
        const part = at ? Math.min(1, (now - since) / o.dwellMs) : 0;
        return { at, part, home: at && part >= 1 };
      },
      reset() { since = 0; },
    };
  };
  // ---------- CODELAB-SKY (v0.3.0): more like the real sky. Each rule is written once here, as numbers node can check;
  // the shaders are made from the same numbers (the *Glsl functions), so what is checked is what is drawn. ----------
  // Atmospheric extinction near the horizon: k magnitudes per airmass (0.2, a clear site), airmass after Rozenberg (1966),
  // which stays finite at the horizon. Brightness kept: 10^(-0.4 k (X - 1)); 1 overhead.
  SKY.EXT_K = 0.2;
  SKY.airmass = (sinAlt) => { const s = Math.max(0, sinAlt); return 1 / (s + 0.025 * Math.exp(-11 * s)); };
  SKY.extinction = (sinAlt) => Math.pow(10, -0.4 * SKY.EXT_K * (SKY.airmass(sinAlt) - 1));
  SKY.extGlsl = () => 'float extinction(float s) { s = max(0.0, s); float X = 1.0 / (s + 0.025 * exp(-11.0 * s)); return pow(10.0, -0.4 * ' + SKY.EXT_K.toFixed(2) + ' * (X - 1.0)); }';
  // Twinkling (scintillation): only near the horizon, where the light crosses the most air; none above 25 degrees.
  SKY.TWINKLE = { amp: 0.45, top: Math.sin(25 * D) };
  SKY.twinkleAmp = (sinAlt) => SKY.TWINKLE.amp * (1 - smooth(-0.05, SKY.TWINKLE.top, sinAlt));
  SKY.twinkleGlsl = () => 'float twinkleAmp(float s) { return ' + SKY.TWINKLE.amp.toFixed(2) + ' * (1.0 - smoothstep(-0.05, ' + SKY.TWINKLE.top.toFixed(4) + ', s)); }';
  // Twilight, from the Sun's true altitude (degrees)
  SKY.twilight = (h) => (h >= -0.833 ? 'day' : h >= -6 ? 'civil' : h >= -12 ? 'nautical' : h >= -18 ? 'astronomical' : 'night');
  // The Milky Way picture (data/milkyway-eso-2048.jpg, ESO/S. Brunier eso0932a reprojected to J2000): plate
  // carree, J2000 RA and Dec; RA 0h at the middle, rising to the left; Dec +90 at the top. -> texture u, v (v up)
  SKY.mwUV = (raDeg, decDeg) => [((((0.5 - raDeg / 360) % 1) + 1) % 1), 0.5 + decDeg / 180];
  // A planet's look from its magnitude: the same rule as a star's size, carried on past the brightest star, so Venus
  // (-4) outshines Jupiter (-2.5), Jupiter Mars and Saturn, and Uranus (5.7) is a faint point.
  SKY.planetLook = (mag) => { const b = Math.max(0, Math.min(1.45, (6.5 - mag) / 8)); return { size: 2.2 + 7.0 * b * b, alpha: Math.min(1, 0.3 + 0.7 * b) }; };
  if (typeof module === 'object' && module.exports) module.exports = SKY; else root.SKY = SKY;
})(typeof self !== 'undefined' ? self : this);
