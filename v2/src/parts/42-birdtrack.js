  // ---------- BirdTrack 0.7.0: the sky tracker, from the Bird-Tracking repository (made by scripts/sync-birdtrack.cjs; do not edit here) ----------
  // Finds small things in the sky in camera pictures, allowing for the camera's own turn, and follows each with a Kalman filter.
  // Used by part 43 (VRE.birds, Follow: drones). Its own description and checks are in that repository.
  {
    const self = {}, module = undefined; // (so the library hands itself to VRE.BirdTrack and to nothing else)
    /* BirdTrack: finding and following small things in the sky from a moving camera. No dependencies: it runs in a web page,
     * a worker or Node. It does not need VR Portal or three.js.
     *
     *   const bt = BirdTrack.create({ across: 100, aspect: 9 / 16, lead: 1 })
     *   bt.head(timeMs, q)         the camera's turn at a moment, as a quaternion {x, y, z, w} (from the phone's motion
     *                              sensor or a headset), as often as it is known. The camera looks along -z, x right, y up.
     *   bt.frame(picture, timeMs, extra)  extra (0.4.0): an outside recogniser's sightings of this picture, if any,
     *                              [{ cx, cy, w, h, score, name }] in parts of the picture; they are merged with the tracker's own.
     *   bt.frame(picture, timeMs)  a camera picture as it arrives: a video, a canvas or an image in a browser, or anywhere
     *                              { width, height, data } with one brightness (0..255) or four (RGBA) values a pixel.
     *                              Gives the targets (below).
     *   bt.targets(timeMs)         the targets followed, judged at any moment:
     *                              [{ id, dir: [x, y, z] (the direction to its centre), velocity: { across, up } and
     *                                 acceleration: { across, up } (degrees a second, and a second per second, on the sky round
     *                                 it), speed, ahead: [x, y, z] (where it will be in `lead` seconds), hits, sure, age (s) }]
     *   bt.at(id, timeMs)          where target id is judged to be at any moment (a direction), now or ahead
     *   bt.toPicture(dir, timeMs)  where a direction falls in the camera's picture now: { cx, cy } in parts of it, or null
     *   bt.calibration             { across, delayMs, learnt }: the lens's width and the camera's delay as learnt from the
     *                              pictures. bt.calibration = saved puts back what was learnt before (keep it per device).
     *
     * How it works:
     *  1. Each picture is shrunk to 320 brightness values across.
     *  2. The last picture is turned by however much the camera turned in between, read at the moments the two pictures
     *     were taken (the arrival time less the camera's delay). The sky, trees and houses then line up again. A pixel that
     *     has become clearly darker than the last picture anywhere close by, where that picture was plain (not an edge), has
     *     had something dark move into it. Such pixels in small patches are sightings; each is placed by the darkness-weighted
     *     middle of its patch.
     *  3. Each sighting is turned into a direction in the room, with the camera's turn at the picture's moment.
     *  4. Each target is a centre point with two vectors starting from it, velocity and acceleration, kept by a Kalman
     *     filter on the sky laid flat round it. A sighting goes to the target whose predicted centre is nearest, within a
     *     gate that widens with its speed and uncertainty. A sighting no target claims starts a new one, believed after 3.
     *     A target not seen for 1.2 s is dropped.
     *  5. Whenever the camera turns, the lens width and the delay are tried in pairs on the picture's edges (a treeline, a
     *     cloud's rim): the pair that lines the pictures up best is learnt. The delay shows only when the turning speed
     *     changes (at a steady speed the turn between two pictures is the same whatever the delay); a head's turning does.
     *  6. A dark spot where a target is expected is kept even if it did not move, so a hovering drone, once found, is held.
     *  7. Faint changes (half the usual darkening) are sightings too; a target that starts from them is believed only after
     *     5 sightings on a steady path (its sightings fall within 0.6 degrees of where it expected them).
     *  8. Still things: a small sharp dark spot with plain sky round it that stays at one place in the sky for 4 looks over
     *     0.75 s while the camera turns (so it crosses the picture) is in the world, not on the lens: it starts a target
     *     even though it never moved (a hovering drone). Options stills and faintSightings turn 7 and 8 off.
     *     Faint sightings and still things count only above the horizon (minElevation, 2 degrees): the camera's turn says
     *     which way is up (y up). Ordinary moving sightings count anywhere.
     * 11. Several methods at once (0.4.0): the motion finder, a spot finder (every small dark spot on plain sky, moving or
     *     not) and any outside recogniser's boxes (frame's extra). Sightings of the same thing by more than one are merged
     *     (place from the most precise, surer, named), count twice towards belief, and each target says which methods saw it
     *     (methods) and what it was called most (name). A target seen by the spot finder alone is believed once it has moved
     *     1 degree in the sky. Option spots turns the spot finder off.
     * 14. The graphics chip (0.7.0): in the background worker, with WebGPU, the heaviest step (each pixel lined up with the
     *     last picture and compared) is done on the graphics chip, with the same answer; bt.gpu says where it was done.
     *     Option gpu: false keeps it on the processor.
     * 13. A background thread (0.6.0): BirdTrack.worker(o) has the same calls but does its looking in a Web Worker, so the
     *     page's drawing never waits for a look; a picture that comes while a look is still being worked out is let go.
     * 12. The turn put right from the pictures (0.5.0): the motion sensor's turn between two pictures is corrected by the
     *     small extra turn that best lines up the sky's edges (up to about 1 degree), when that is clearly better. Option
     *     refine: false turns it off; bt.turnFix says what it did. (Steadying the head's turn itself the same way was tried
     *     and measured worse in the simulator, so sightings are still placed with the sensor's own reading.)
     * 10. Matching (0.3.0): each target's window grows with how far it can have gone (its speed, or any plausible speed up
     *     to maxRate degrees a second while it is new); pairs are scored as a share of the window; believed targets choose
     *     first; a target lost in the last 2 s takes back a sighting just where it should be.
     *  9. A mark on the lens: a target whose sightings stay at the very same place in the picture while the camera turns is
     *     on the lens, not in the sky, and is never believed.
     * The picture is shrunk to 640 values across by default (width): a 4-pixel target is then a quarter of a value, not a
     * sixteenth, and still stands out.
     */
    (function (root, factory) { const api = factory(); api.source = factory.toString(); /* (its own text, so BirdTrack.worker can start a copy in a background thread) */ if (typeof module === 'object' && module.exports) module.exports = api; else root.BirdTrack = api; })(typeof self !== 'undefined' ? self : this, function () {
      'use strict';
      const D = Math.PI / 180;
      // ---------- vectors [x, y, z] and quaternions { x, y, z, w } ----------
      const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
      const angle = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot(a, b) / (Math.hypot(...a) * Math.hypot(...b)))));
      const qmul = (a, b) => ({ w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z, x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y, y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x, z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w });
      const qinv = (q) => ({ x: -q.x, y: -q.y, z: -q.z, w: q.w });
      const qrot = (q, v) => { const p = qmul(qmul(q, { x: v[0], y: v[1], z: v[2], w: 0 }), qinv(q)); return [p.x, p.y, p.z]; };
      const qmat = (q) => { const { x, y, z, w } = q; return [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]; };
      const slerp = (a, b, t) => { let c = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w, s = 1; if (c < 0) { c = -c; s = -1; } if (c > 0.9995) { const r = { x: a.x + (s * b.x - a.x) * t, y: a.y + (s * b.y - a.y) * t, z: a.z + (s * b.z - a.z) * t, w: a.w + (s * b.w - a.w) * t }, l = Math.hypot(r.x, r.y, r.z, r.w); return { x: r.x / l, y: r.y / l, z: r.z / l, w: r.w / l }; }
        const th = Math.acos(c), sa = Math.sin((1 - t) * th) / Math.sin(th), sb = (s * Math.sin(t * th)) / Math.sin(th); return { x: a.x * sa + b.x * sb, y: a.y * sa + b.y * sb, z: a.z * sa + b.z * sb, w: a.w * sa + b.w * sb }; };
      const ID = { x: 0, y: 0, z: 0, w: 1 };

      // ---------- the camera's turn over time: kept for 4 s, read at any moment between ----------
      function HeadHistory() {
        const T = [], Q = [];
        return {
          push(t, q) { if (T.length && t <= T[T.length - 1]) return; T.push(t); Q.push({ x: q.x, y: q.y, z: q.z, w: q.w }); while (T.length > 2 && t - T[0] > 4000) { T.shift(); Q.shift(); } },
          at(t) { const n = T.length; if (!n) return ID; if (t <= T[0]) return Q[0]; if (t >= T[n - 1]) return Q[n - 1]; let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (T[m] <= t) lo = m; else hi = m; } return slerp(Q[lo], Q[hi], (t - T[lo]) / (T[hi] - T[lo])); },
          get n() { return T.length; },
        };
      }

      // ---------- the camera: a direction from a place in the picture, and back ----------
      const camK = (across) => 2 * Math.tan((across * D) / 2);
      const dirFromPic = (cx, cy, q, across, aspect) => { const k = camK(across); return norm(qrot(q, [(cx - 0.5) * k, (0.5 - cy) * k * aspect, -1])); };
      const picFromDir = (dir, q, across, aspect) => { const c = qrot(qinv(q), dir); if (c[2] > -1e-3) return null; const k = camK(across); return { cx: c[0] / -c[2] / k + 0.5, cy: 0.5 - c[1] / -c[2] / (k * aspect) }; };

      // ---------- a picture as brightness, W values across ----------
      function Shrinker(W) {
        let cv = null, g = null;
        return function (src) {
          if (src && src.lum && src.W === W) return src; // (already shrunk, as the background worker is given it)
          const sw = src.videoWidth || src.width, sh = src.videoHeight || src.height; if (!(sw > 0 && sh > 0)) return null;
          const H = Math.max(8, Math.round((W * sh) / sw)), lum = new Uint8Array(W * H);
          if (src.data && !(src.getContext)) { // plain numbers: one brightness or RGBA a pixel, averaged into each small pixel
            const ch = src.data.length >= sw * sh * 4 ? 4 : 1, sum = new Float64Array(W * H), cnt = new Float64Array(W * H);
            for (let y = 0; y < sh; y++) { const ty = Math.min(H - 1, Math.floor((y * H) / sh)); for (let x = 0; x < sw; x++) { const tx = Math.min(W - 1, Math.floor((x * W) / sw)), i = (y * sw + x) * ch, l = ch === 4 ? (src.data[i] * 77 + src.data[i + 1] * 150 + src.data[i + 2] * 29) >> 8 : src.data[i]; sum[ty * W + tx] += l; cnt[ty * W + tx]++; } }
            for (let i = 0; i < W * H; i++) lum[i] = cnt[i] ? Math.round(sum[i] / cnt[i]) : 0;
            return { lum, W, H };
          }
          if (!cv) { cv = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(W, H) : document.createElement('canvas'); g = cv.getContext('2d', { willReadFrequently: true }); }
          if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
          g.drawImage(src, 0, 0, W, H); const px = g.getImageData(0, 0, W, H).data;
          for (let i = 0, j = 0; i < W * H; i++, j += 4) lum[i] = (px[j] * 77 + px[j + 1] * 150 + px[j + 2] * 29) >> 8;
          return { lum, W, H };
        };
      }

      // ---------- the motion finder, with the lens and delay learnt from the pictures ----------
      function MotionFinder(o) {
        const DARKER = o.darker || 20, FAINT = o.faint || (o.faintSightings === false ? DARKER : 10), EDGE = o.edge || 30, AREA_MAX = o.areaMax || 60, MAX = 12;
        // the widths tried: round the starting guess, from 0.7 to 1.3 times it (0.4.1; it was 90 to 124 degrees, which suits an
        // ultra-wide camera on its side but not a phone's main camera held upright, about 40 degrees across)
        const LAGS = [], ACROSS = [], A0 = Math.max(20, Math.min(150, o.across || 100)), STEP = Math.max(1, Math.round(A0 / 50)); for (let l = 0; l <= 150; l += 10) LAGS.push(l); for (let a = Math.round(A0 * 0.7); a <= Math.round(A0 * 1.3); a += STEP) ACROSS.push(a);
        const CAL_MIN = 6, score = new Float64Array(LAGS.length * ACROSS.length), cal = { across: o.across, delayMs: o.delayMs || 0, learnt: false, pairs: 0 };
        let prev = null, prevT = 0, mask = null, diff = null, stack = null, sumI = null, W = 0, H = 0;
        const samp = new Int32Array(1500);
        const bil = (img, x, y) => { const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, i = y0 * W + x0; return img[i] * (1 - fx) * (1 - fy) + img[i + 1] * fx * (1 - fy) + img[i + W] * (1 - fx) * fy + img[i + W + 1] * fx * fy; };
        const rel = (qc, qp) => qmat(qmul(qinv(qp), qc)); // a ray of this picture, in the last picture's camera
        function learn(cur, t, headAt, aspect) {
          const qa = headAt(t - 60), qb = headAt(prevT - 60), turn = 2 * Math.acos(Math.min(1, Math.abs(qa.x * qb.x + qa.y * qb.y + qa.z * qb.z + qa.w * qb.w)));
          if (turn < 1.5 * D) return;
          let n = 0; for (let y = 2; y < H - 2 && n < samp.length; y++) for (let x = 2 + (y & 1); x < W - 2 && n < samp.length; x += 2) { const i = y * W + x, gx = cur[i + 1] - cur[i - 1], gy = cur[i + W] - cur[i - W]; if (gx * gx + gy * gy > 400) samp[n++] = i; }
          if (n < 150) return;
          for (let li = 0; li < LAGS.length; li++) { const R = rel(headAt(t - LAGS[li]), headAt(prevT - LAGS[li]));
            for (let ai = 0; ai < ACROSS.length; ai++) { const k = camK(ACROSS[ai]); let sum = 0, cnt = 0;
              for (let s = 0; s < n; s++) { const i = samp[s], x = i % W, y = (i / W) | 0, rx = ((x + 0.5) / W - 0.5) * k, ry = (0.5 - (y + 0.5) / H) * k * aspect;
                const ax = R[0] * rx + R[1] * ry - R[2], ay = R[3] * rx + R[4] * ry - R[5], az = R[6] * rx + R[7] * ry - R[8]; if (az > -1e-3) continue;
                const px = (ax / -az / k + 0.5) * W - 0.5, py = (0.5 - ay / -az / (k * aspect)) * H - 0.5; if (px < 0 || py < 0 || px >= W - 1 || py >= H - 1) continue;
                sum += Math.abs(cur[i] - bil(prev, px, py)); cnt++; }
              score[li * ACROSS.length + ai] += cnt > n / 2 ? sum / cnt : 60; } }
          cal.pairs++; let best = 0; for (let c = 1; c < score.length; c++) if (score[c] < score[best]) best = c;
          if (cal.pairs >= CAL_MIN) { cal.delayMs = LAGS[Math.floor(best / ACROSS.length)]; cal.across = ACROSS[best % ACROSS.length]; cal.learnt = true; }
        }
        // (0.5.0) the turn between two pictures, put right from the pictures themselves. The motion sensor's turn is a little off
        // (a reading stamped a few milliseconds early or late, a slow drift), and then the sky's edges (clouds, a treeline) do not
        // line up and the finder must skip them or mistake them. Small extra turns, across and up, are tried on the edges of this
        // picture (2 small pixels apart up to 6 either way, then 1 round the best), and the one that lines them up best is used,
        // if it is clearly better than none. Too few edges (a plain sky): nothing to put right, and nothing to mistake.
        const fixSamp = new Int32Array(1200), fix = { across: 0, up: 0, used: 0, tried: 0, ok: false, a: 0, b: 0 };
        const mul3 = (A, B) => [0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c]));
        const small = (a, b) => { const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b); return mul3([ca, 0, sa, 0, 1, 0, -sa, 0, ca], [1, 0, 0, 0, cb, -sb, 0, sb, cb]); }; // (a turn about the camera's up, then about its across)
        function refine(cur, R, k, aspect) {
          let n = 0; for (let y = 3; y < H - 3 && n < fixSamp.length; y += 2) for (let x = 3 + ((y >> 1) & 1); x < W - 3 && n < fixSamp.length; x += 2) { const i = y * W + x, gx = cur[i + 1] - cur[i - 1], gy = cur[i + W] - cur[i - W]; if (gx * gx + gy * gy > 100) fixSamp[n++] = i; }
          fix.tried++; fix.ok = false; fix.a = fix.b = 0; if (n < 120) return R;
          const cost = (M) => { let sum = 0, cnt = 0; for (let s = 0; s < n; s++) { const i = fixSamp[s], x = i % W, y = (i / W) | 0, rx = ((x + 0.5) / W - 0.5) * k, ry = (0.5 - (y + 0.5) / H) * k * aspect;
              const ax = M[0] * rx + M[1] * ry - M[2], ay = M[3] * rx + M[4] * ry - M[5], az = M[6] * rx + M[7] * ry - M[8]; if (az > -1e-3) continue;
              const px = (ax / -az / k + 0.5) * W - 0.5, py = (0.5 - ay / -az / (k * aspect)) * H - 0.5; if (px < 0 || py < 0 || px >= W - 1 || py >= H - 1) continue;
              sum += Math.abs(cur[i] - bil(prev, px, py)); cnt++; } return cnt > n / 2 ? sum / cnt : 1e9; };
          const px1 = Math.atan(k / W), base = cost(R); let best = base, bi = 0, bj = 0;
          for (let i = -6; i <= 6; i += 2) for (let j = -6; j <= 6; j += 2) { if (!i && !j) continue; const c = cost(mul3(small(i * px1, j * px1), R)); if (c < best) { best = c; bi = i; bj = j; } }
          const ci = bi, cj = bj, C = {}; C[ci + ',' + cj] = best; for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) { if (i === ci && j === cj) continue; const c = !i && !j ? base : cost(mul3(small(i * px1, j * px1), R)); C[i + ',' + j] = c; if (c < best) { best = c; bi = i; bj = j; } }
          fix.ok = true; // (there were edges enough to measure the turn from the pictures)
          if (best > base * 0.95 || (!bi && !bj)) { fix.across = fix.up = 0; fix.a = fix.b = 0; return R; } // (not clearly better: the sensor's turn is kept)
          // a part of a small pixel, from the costs either side of the best (a parabola through three), where all three were measured
          const sub = (m, c0, p) => (m == null || p == null || m + p - 2 * c0 <= 0 ? 0 : Math.max(-0.5, Math.min(0.5, (m - p) / (2 * (m + p - 2 * c0)))));
          const fa = bi + sub(C[(bi - 1) + ',' + bj], best, C[(bi + 1) + ',' + bj]), fb = bj + sub(C[bi + ',' + (bj - 1)], best, C[bi + ',' + (bj + 1)]);
          fix.used++; fix.a = fa * px1; fix.b = fb * px1; fix.across = fix.a / D; fix.up = fix.b / D; return mul3(small(fix.a, fix.b), R);
        }
        function restore(saved) { if (!saved || !saved.learnt) return; const near = (L, v) => L.reduce((b, x, i) => (Math.abs(x - v) < Math.abs(L[b] - v) ? i : b), 0), li = near(LAGS, saved.delayMs), ai = near(ACROSS, saved.across); if (Math.abs(ACROSS[ai] - saved.across) > 4 || Math.abs(LAGS[li] - saved.delayMs) > 10) return; /* (the nearest width and delay on the lists; a calibration far outside them is not used) */ score.fill(30); score[li * ACROSS.length + ai] = 0; Object.assign(cal, { across: ACROSS[ai], delayMs: LAGS[li], learnt: true, pairs: CAL_MIN }); }
        // a look in three steps (0.7.0), so the middle one, the heaviest, can be done on the graphics chip: start (learning the
        // camera, the turn between the pictures, put right), mark (each pixel lined up and compared: the processor's own, below),
        // end (the marked pixels gathered into sightings, still spots where a target is expected, and this picture kept)
        function start(pic, t, headAt, aspect) {
          const cur = pic.lum;
          if (W !== pic.W || H !== pic.H) { W = pic.W; H = pic.H; prev = null; mask = new Uint8Array(W * H); diff = new Uint8Array(W * H); stack = new Int32Array(W * H); sumI = new Float64Array((W + 1) * (H + 1)); }
          if (prev && o.learn !== false) learn(cur, t, headAt, aspect);
          if (!prev) return { cur, t, first: true };
          const k = camK(cal.across), R0 = rel(headAt(t - cal.delayMs), headAt(prevT - cal.delayMs)), R = o.refine === false ? R0 : refine(cur, R0, k, aspect), NB = Math.max(1, Math.round(W / 320)); /* (NB: how far round the lined-up place the last picture is searched; the same angle, 1 pixel of 320, at any width) */
          return { cur, prev, t, k, R, NB, W, H, aspect, EDGE, FAINT };
        }
        function mark(c) {
          const { cur, k, R, NB, aspect } = c; let n = 0; mask.fill(0);
            for (let y = 1; y < H - 1; y++) { const ry = (0.5 - (y + 0.5) / H) * k * aspect;
              for (let x = 1; x < W - 1; x++) { const rx = ((x + 0.5) / W - 0.5) * k, ax = R[0] * rx + R[1] * ry - R[2], ay = R[3] * rx + R[4] * ry - R[5], az = R[6] * rx + R[7] * ry - R[8]; if (az > -1e-3) continue;
                const ix = Math.round((ax / -az / k + 0.5) * W - 0.5), iy = Math.round((0.5 - ay / -az / (k * aspect)) * H - 0.5); if (ix < NB || iy < NB || ix >= W - NB || iy >= H - NB) continue;
                let lo = 255, hi = 0; for (let dy = -NB; dy <= NB; dy++) for (let dx = -NB; dx <= NB; dx++) { const p = prev[(iy + dy) * W + ix + dx]; if (p < lo) lo = p; if (p > hi) hi = p; }
                if (hi - lo > EDGE) continue; const i = y * W + x, dd = lo - cur[i]; if (dd > FAINT) { mask[i] = 1; diff[i] = dd; n++; } } }
          return n;
        }
        // the graphics chip's answer put where mark would have put its own: diff from it, mask where it is not 0
        function marked(d) { let n = 0; for (let i = 0; i < d.length; i++) { const v = d[i]; diff[i] = v; mask[i] = v ? 1 : 0; if (v) n++; } return n; }
        function end(c, n, near) {
          const cur = c.cur, out = [], t = c.t;
          if (!c.first && n) for (let i0 = 0; i0 < W * H && out.length < MAX; i0++) { if (mask[i0] !== 1) continue;
              let sp = 0, a = 0, x1 = W, x2 = -1, y1 = H, y2 = -1, wx = 0, wy = 0, wt = 0, top = 0; stack[sp++] = i0; mask[i0] = 2;
              while (sp) { const i = stack[--sp], x = i % W, y = (i / W) | 0, w = 255 - cur[i]; a++; if (diff[i] > top) top = diff[i]; wx += (x + 0.5) * w; wy += (y + 0.5) * w; wt += w; if (x < x1) x1 = x; if (x > x2) x2 = x; if (y < y1) y1 = y; if (y > y2) y2 = y;
                for (const d of [-1, 1, -W, W, -W - 1, -W + 1, W - 1, W + 1]) { const j = i + d; if (j >= 0 && j < W * H && mask[j] === 1) { mask[j] = 2; stack[sp++] = j; } } }
              if (a > AREA_MAX || wt <= 0) continue;
              out.push({ cx: wx / wt / W, cy: wy / wt / H, w: (x2 - x1 + 1) / W, h: (y2 - y1 + 1) / H, score: Math.min(0.9, 0.45 + a * 0.03) * (top > DARKER ? 1 : 0.6), moved: true, faint: top <= DARKER }); }
          // a still dark spot with plain sky round it, where a target is expected: kept (a hovering drone)
          (near || []).forEach((nr) => { if (out.some((s) => Math.hypot((s.cx - nr.cx) * W, (s.cy - nr.cy) * H) < 6)) return;
            const nx = Math.round(nr.cx * W), ny = Math.round(nr.cy * H), vals = []; let best = 255, bx = -1, by = -1, edge = false;
            for (let y = ny - 6; y <= ny + 6; y++) for (let x = nx - 6; x <= nx + 6; x++) { if (x < 0 || y < 0 || x >= W || y >= H) continue; const l = cur[y * W + x]; vals.push(l); if (l < best) { best = l; bx = x; by = y; } }
            if (vals.length < 100) return; vals.sort((p, q) => p - q); const med = vals[vals.length >> 1];
            for (let i = -6; i <= 6 && !edge; i++) for (const [x, y] of [[nx + i, ny - 6], [nx + i, ny + 6], [nx - 6, ny + i], [nx + 6, ny + i]]) if (x >= 0 && y >= 0 && x < W && y < H && cur[y * W + x] < med - 25) edge = true;
            const dark = vals.filter((l) => l < med - 25).length;
            if (med >= 100 && dark >= 1 && dark <= 12 && !edge && med - best > 25) out.push({ cx: (bx + 0.5) / W, cy: (by + 0.5) / H, w: 2 / W, h: 2 / H, score: 0.5, moved: false }); });
          prev = cur.slice(); prevT = t; return out;
        }
        const look = (pic, t, headAt, aspect, near) => { const c = start(pic, t, headAt, aspect); return end(c, c.first ? 0 : mark(c), near); };
        // small sharp dark spots with plain bright sky all round them, anywhere in the picture (moving or not); the tracker
        // decides which are real by whether they stay put in the sky while the camera turns
        function spots(pic) {
          const cur = pic.lum, R = 4, R2 = 7, out = [], S = sumI, cnt = new Map();
          for (let y = 0; y < H; y++) { let row = 0; for (let x = 0; x < W; x++) { row += cur[y * W + x]; S[(y + 1) * (W + 1) + x + 1] = S[y * (W + 1) + x + 1] + row; } }
          const box = (x, y, r) => { const a = Math.max(0, x - r), b = Math.max(0, y - r), c = Math.min(W, x + r + 1), d = Math.min(H, y + r + 1); return (S[d * (W + 1) + c] - S[b * (W + 1) + c] - S[d * (W + 1) + a] + S[b * (W + 1) + a]) / ((c - a) * (d - b)); };
          for (let y = R2; y < H - R2 && out.length < 16; y++) for (let x = R2; x < W - R2 && out.length < 16; x++) {
            const l = cur[y * W + x]; if (l > cur[y * W + x - 1] || l > cur[y * W + x + 1] || l > cur[(y - 1) * W + x] || l > cur[(y + 1) * W + x]) continue; // (the darkest of its neighbours)
            const m = box(x, y, R2); if (m < 100 || m - l < 25) continue;
            // plain round it: the ring of the 15 by 15 square outside the middle 7 by 7 has nothing much darker than the sky
            let ok = true; for (let dy = -R2; dy <= R2 && ok; dy++) for (let dx = -R2; dx <= R2; dx++) { if (Math.abs(dx) <= R && Math.abs(dy) <= R) continue; if (cur[(y + dy) * W + x + dx] < m - 18) { ok = false; break; } }
            if (!ok) continue;
            let a = 0; for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) if (cur[(y + dy) * W + x + dx] < m - 18) a++;
            if (a > 25) continue;
            const key = ((y / 3) | 0) * 1000 + ((x / 3) | 0); if (cnt.has(key)) continue; cnt.set(key, 1);
            out.push({ cx: (x + 0.5) / W, cy: (y + 0.5) / H, w: 3 / W, h: 3 / H, contrast: m - l });
          }
          return out;
        }
        return { look, start, mark, marked, end, spots, cal, restore, fix };
      }

      // ---------- a target: its centre and two vectors from it, kept by a Kalman filter ----------
      function Follower(o) {
        const Qj = o.q, SIG = o.sigmaDeg * D, TAU = o.tau, RECENTRE = Math.tan(20 * D);
        let r0 = null, e1 = null, e2 = null, X = null, P = null, tLast = 0;
        const basis = (d) => { r0 = norm(d); e1 = cross([0, 1, 0], r0); if (Math.hypot(...e1) < 1e-3) e1 = [1, 0, 0]; e1 = norm(e1); e2 = norm(cross(r0, e1)); };
        const flat = (d) => { const c = dot(d, r0); return c < 1e-3 ? null : [dot(d, e1) / c, dot(d, e2) / c]; };
        const round = (u, v) => norm([r0[0] + u * e1[0] + v * e2[0], r0[1] + u * e1[1] + v * e2[1], r0[2] + u * e1[2] + v * e2[2]]);
        const predict = (x, Pm, dt) => { const F = [[1, dt, dt * dt / 2], [0, 1, dt], [0, 0, 1]], d2 = dt * dt, d3 = d2 * dt, d4 = d3 * dt, d5 = d4 * dt, Qm = [[d5 / 20, d4 / 8, d3 / 6], [d4 / 8, d3 / 3, d2 / 2], [d3 / 6, d2 / 2, dt]];
          const xn = [x[0] + x[1] * dt + x[2] * d2 / 2, x[1] + x[2] * dt, x[2]], FP = F.map((r) => [0, 1, 2].map((j) => r[0] * Pm[0][j] + r[1] * Pm[1][j] + r[2] * Pm[2][j])), Pn = FP.map((r, i) => [0, 1, 2].map((j) => r[0] * F[j][0] + r[1] * F[j][1] + r[2] * F[j][2] + Qj * Qm[i][j])); return [xn, Pn]; };
        const update = (x, Pm, z, R) => { const S = Pm[0][0] + R, K = [Pm[0][0] / S, Pm[1][0] / S, Pm[2][0] / S], y = z - x[0]; return [[x[0] + K[0] * y, x[1] + K[1] * y, x[2] + K[2] * y], Pm.map((r, i) => r.map((v, j) => v - K[i] * Pm[0][j])), y]; };
        const start = () => [[0, 0, 0], [[SIG * SIG, 0, 0], [0, (40 * D) ** 2, 0], [0, 0, (40 * D) ** 2]]];
        const along = (x, s) => x[0] + x[1] * s + x[2] * (s > 0 ? TAU * TAU * (s / TAU - 1 + Math.exp(-s / TAU)) : s * s / 2);
        const F = {
          n: 0, last: -1e9, innov: 0, /* (innov: how far its sightings fall from where it expected them, smoothed: small on a steady path) */
          see(t, d, score) {
            if (F.n && t <= F.last) return; const R = (SIG * SIG) / Math.max(0.2, score || 1);
            if (!X) { basis(d); const a = start(), b = start(); X = [a[0], b[0]]; P = [a[1], b[1]]; }
            else { if (Math.hypot(X[0][0], X[1][0]) > RECENTRE) { const c = round(X[0][0], X[1][0]), ah = round(X[0][0] + X[0][1] * 0.1, X[1][0] + X[1][1] * 0.1); basis(c); const fa = flat(ah) || [0, 0]; X = [[0, fa[0] / 0.1, X[0][2]], [0, fa[1] / 0.1, X[1][2]]]; }
              const dt = Math.max(1e-3, t - tLast), pu = predict(X[0], P[0], dt), pv = predict(X[1], P[1], dt), z = flat(d);
              if (!z) { basis(d); const a = start(), b = start(); X = [a[0], b[0]]; P = [a[1], b[1]]; } else { const uu = update(pu[0], pu[1], z[0], R), vv = update(pv[0], pv[1], z[1], R); X = [uu[0], vv[0]]; P = [uu[1], vv[1]]; const miss = Math.hypot(uu[2], vv[2]); F.innov = F.n > 1 ? 0.6 * F.innov + 0.4 * miss : miss; } }
            tLast = t; F.n++; F.last = t;
          },
          at(t) { if (!X) return null; const s = Math.max(-1.5, Math.min(4, t - tLast)); return round(along(X[0], s), along(X[1], s)); },
          spread() { return X ? Math.sqrt(Math.max(P[0][0][0], P[1][0][0])) : 1; },
          vectors(t) { const s = Math.max(0, t - tLast), f = TAU * (1 - Math.exp(-s / TAU)), g = Math.exp(-s / TAU); return { velocity: { across: (X[0][1] + X[0][2] * f) / D, up: (X[1][1] + X[1][2] * f) / D }, acceleration: { across: (X[0][2] * g) / D, up: (X[1][2] * g) / D } }; },
          state() { return { r0, e1, e2, X, P, tLast, n: F.n, last: F.last, innov: F.innov }; }, /* (0.6.0: all it knows, to be sent from the background worker) */
          load(st) { r0 = st.r0; e1 = st.e1; e2 = st.e2; X = st.X; P = st.P; tLast = st.tLast; F.n = st.n; F.last = st.last; F.innov = st.innov; return F; },
        };
        return F;
      }

      // ---------- the tracker: pictures in, targets out ----------
      const DEFAULTS = { spots: true, maxRate: 40, minElevation: 2, stills: true, faintSightings: true, across: 100, aspect: 9 / 16, delayMs: 0, width: 640, lead: 1, coast: 1.2, confirm: 3, q: 0.05, tau: 0.8, sigmaDeg: 0.2, gateDeg: 3, learn: true, maxTargets: 6 };
      // a followed target as the user is told of it at time ts (s); the same for the tracker and for its background-worker form
      const describe = (k, ts, o) => { const v = k.f.vectors(ts), sp = Math.hypot(v.velocity.across, v.velocity.up);
        return { id: k.id, dir: k.f.at(ts), ahead: k.f.at(ts + o.lead), velocity: v.velocity, acceleration: v.acceleration, speed: sp, hits: k.hits, age: ts - k.f.last, size: k.size, methods: Object.assign({}, k.methods), name: Object.keys(k.names).sort((a, b) => k.names[b] - k.names[a])[0] || '', sure: Math.min(1, k.hits / 8) * (ts - k.f.last < 0.35 ? 1 : 0.5) }; };
      function create(o) {
        o = Object.assign({}, DEFAULTS, o || {});
        const heads = HeadHistory(), shrink = Shrinker(o.width), finder = MotionFinder(o), tracks = [], stills = [], lost = []; let nextId = 1, lastPic = null, lastSeen = [], lastRaw = [];
        // a mark on the lens: 6 sightings at the very same place in the picture (within half a pixel of 640) while the camera
        // turned more than 5 degrees. A target followed steadily by a head also stays nearly still in the picture, but a
        // person's following wanders by a pixel or more; a mark does not move at all. (A looser rule, 1.5 pixels over 3
        // sightings, threw away birds circling the person, which a head follows at a steady pace.)
        const onLens = (k) => { const P = k.pics; if (P.length < 2) return false; let spread = 0, turn = 0;
          for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) { spread = Math.max(spread, Math.hypot(P[i][0] - P[j][0], (P[i][1] - P[j][1]) * o.aspect)); turn = Math.max(turn, angle(P[i][2], P[j][2])); }
          return spread < 0.5 / 640 && turn > (P.length < 6 ? 1.5 : 5) * D; }; /* (until 6 sightings, one that has not moved at all in the picture waits; at 6 it is a mark) */
        const ok = (k) => k.hits >= k.need && (!k.faintBorn || k.f.innov < 0.6 * D) && !onLens(k) && (!k.spotBorn || k.moved >= 1 * D); /* (a target born of the spot finder alone is believed only once it has moved 1 degree in the sky: a dark spot that never moves is a still thing, for the still-things rule) */
        const tally = (k, d) => { k.hits += d.methods.length > 1 ? 2 : 1; d.methods.forEach((m) => (k.methods[m] = (k.methods[m] || 0) + 1)); if (d.s.name) k.names[d.s.name] = (k.names[d.s.name] || 0) + 1; if (k.firstDir) k.moved = Math.max(k.moved || 0, angle(k.firstDir, d.dir)); if (d.s.still && k.spotBorn) { k.spotBorn = false; k.need = Math.min(k.need, k.hits); } }; /* (a still thing, shown to stay put in the sky while the camera turned, is believed though it never moved) */ /* (two methods agreeing count twice) */ /* (a target born of faint sightings is believed only once its path is steady) */
        const note = (k, d, fwd) => { const pos = d.spotPos || [d.s.cx, d.s.cy]; k.pics.push([pos[0], pos[1], fwd]); /* (the spot finder's place when it has one: whole pixels, so a mark on the lens shows as exactly still) */ if (k.pics.length > 8) k.pics.shift(); };
        const across = () => finder.cal.across, delay = () => finder.cal.delayMs;
        const bt = {
          head(t, q) { heads.push(t, q); },
          frame(src, t, extra, mk) { /* (mk, inside the background worker: the graphics chip's mark; then a promise is given back) */
            const pic = shrink(src); if (!pic) return bt.targets(t); lastPic = pic;
            const tp = t - delay(), qp = heads.at(tp), ts = tp / 1000;
            const near = tracks.filter((k) => ok(k) && ts - k.f.last < o.coast).map((k) => picFromDir(k.f.at(ts), qp, across(), o.aspect)).filter(Boolean);
            const c = finder.start(pic, t, (m) => heads.at(m), o.aspect);
            const rest = (n) => { const seen = finder.end(c, n, near);
            const qNow = qp, sky = Math.sin(o.minElevation * D), raw = seen.map((s) => ({ s, dir: dirFromPic(s.cx, s.cy, qNow, across(), o.aspect), methods: ['motion'] })).filter((d) => !d.s.faint || d.dir[1] > sky);
            const spotList = o.stills || o.spots ? finder.spots(pic) : []; /* (faint sightings only above the horizon: on the ground and the treeline a finer picture shows texture that shimmers) */
            // still things: a small dark spot that stays at one place in the sky while the camera turns is in the world (a mark on
            // the lens turns with the camera, so it does not stay put in the sky); after 4 sightings over 0.75 s, with the
            // camera turned enough to move it across the picture, it is a sighting even though it did not move
            if (o.stills) {
              spotList.forEach((sp) => { const dir = dirFromPic(sp.cx, sp.cy, qNow, across(), o.aspect);
                if (dir[1] <= sky || raw.some((d) => angle(d.dir, dir) < 1 * D)) return; /* (above the horizon only: tree tops, roofs and the grass are fixed in the world too) */
                let st = null, best = 0.6 * D; stills.forEach((c) => { const a = angle(c.dir, dir); if (a < best && c.lastT < ts) { best = a; st = c; } });
                if (!st) { stills.push({ dir, n: 1, firstT: ts, lastT: ts, x1: sp.cx, x2: sp.cx, y1: sp.cy, y2: sp.cy, c: sp.contrast }); return; }
                st.n++; st.lastT = ts; st.x1 = Math.min(st.x1, sp.cx); st.x2 = Math.max(st.x2, sp.cx); st.y1 = Math.min(st.y1, sp.cy); st.y2 = Math.max(st.y2, sp.cy);
                if (st.n >= 4 && ts - st.firstT >= 0.75 && Math.max(st.x2 - st.x1, (st.y2 - st.y1) * o.aspect) >= 6 / 320) raw.push({ s: { cx: sp.cx, cy: sp.cy, w: sp.w, h: sp.h, score: 0.6, moved: false, still: true }, dir, methods: ['still'] }); });
              for (let i = stills.length - 1; i >= 0; i--) if (ts - stills[i].lastT > 1) stills.splice(i, 1);
            }
            // the spot finder (0.4.0): every small sharp dark spot with plain sky round it, above the horizon, moving or not
            if (o.spots) spotList.forEach((sp) => { const dir = dirFromPic(sp.cx, sp.cy, qNow, across(), o.aspect); if (dir[1] > sky) raw.push({ s: { cx: sp.cx, cy: sp.cy, w: sp.w, h: sp.h, score: Math.min(0.8, 0.4 + sp.contrast / 150), moved: false, spot: true }, dir, methods: ['spots'] }); });
            // an outside recogniser's sightings of this picture (0.4.0): { cx, cy, w, h, score, name } in parts of the picture
            (extra || []).forEach((x) => { if (!(x.score >= (o.extraMin || 0.3))) return; raw.push({ s: { cx: x.cx, cy: x.cy, w: x.w || 0.01, h: x.h || 0.01, score: x.score, external: true, name: x.name || '' }, dir: dirFromPic(x.cx, x.cy, qNow, across(), o.aspect), methods: ['external'] }); });
            // several methods seeing the same thing (within half a degree, or within the outside box): one sighting, its place
            // from the most precise (motion, then a still or a spot, then the outside box), surer for the agreement, and named
            const dets = []; lastRaw = raw.map((d) => ({ dir: d.dir, method: d.methods[0], score: d.s.score, name: d.s.name || '' }));
            raw.forEach((d) => { const m = dets.find((e) => angle(e.dir, d.dir) < Math.max(0.5 * D, (d.s.external ? Math.max(d.s.w, d.s.h) * across() * D / 2 : 0))); if (!m) { dets.push(d); return; }
              d.methods.forEach((x) => { if (m.methods.indexOf(x) < 0) m.methods.push(x); }); if (d.s.spot || d.s.still) m.spotPos = [d.s.cx, d.s.cy]; m.s = Object.assign({}, m.s, { score: 1 - (1 - m.s.score) * (1 - d.s.score), name: m.s.name || d.s.name || '', still: m.s.still || d.s.still, faint: m.s.faint && d.s.faint }); });
            lastSeen = dets;
            // each sighting to the nearest target that expects it (nearest pairs first), within its gate
            // matching sightings to targets (0.3.0). Each target has a window: its base (gateDeg), how far it can have gone since
            // it was last seen (its own speed once known, 1.5 times over; any plausible speed, maxRate, while it has fewer than 3
            // sightings and its speed is not yet known), and its own uncertainty. A pair is scored by its distance as a share of
            // that window, so a fast target and a slow one compete fairly. Believed targets choose first among clear sightings;
            // then every target among what is left, faint sightings too.
            const fwd = qrot(qNow, [0, 0, -1]), usedK = new Set(), usedD = new Set();
            const windowOf = (k) => { const dt = Math.max(0.1, ts - k.f.last), rate = k.hits < 3 ? o.maxRate : Math.max(k.speed * 1.5, 2); return o.gateDeg * D + Math.min(30 * D, rate * D * dt) + 3 * k.f.spread(); };
            const match = (trackOk, detOk) => { const pairs = [];
              tracks.forEach((k, ki) => { if (usedK.has(ki) || !trackOk(k)) return; const p = k.f.at(ts); if (!p) return; const g = windowOf(k);
                dets.forEach((d, di) => { if (usedD.has(di) || !detOk(d)) return; const a = angle(p, d.dir); if (a < g) pairs.push([a / g, ki, di]); }); });
              pairs.sort((p, q) => p[0] - q[0]);
              pairs.forEach(([, ki, di]) => { if (usedK.has(ki) || usedD.has(di)) return; usedK.add(ki); usedD.add(di); const k = tracks[ki], d = dets[di]; note(k, d, fwd); k.f.see(ts, d.dir, d.s.score); tally(k, d); k.size = Math.max(d.s.w, d.s.h); const v = k.f.vectors(ts).velocity; k.speed = Math.hypot(v.across, v.up); }); };
            match((k) => ok(k), (d) => !d.s.faint);
            match(() => true, () => true);
            // a sighting no target claims: a target lost in the last 2 s that should be just there takes it back (its name and
            // its history kept); otherwise it starts a new target
            dets.forEach((d, di) => { if (usedD.has(di) || !(d.s.moved || d.s.still || d.s.spot || d.s.external) || tracks.length >= o.maxTargets * 4) return;
              let back = null, bestScore = 1; lost.forEach((k, li) => { if (ts - k.f.last > 2) return; const p = k.f.at(ts); if (!p) return; const sc = angle(p, d.dir) / (windowOf(k) * 1.5); if (sc < bestScore) { bestScore = sc; back = li; } });
              if (back != null) { const k = lost.splice(back, 1)[0]; note(k, d, fwd); k.f.see(ts, d.dir, d.s.score); tally(k, d); tracks.push(k); usedD.add(di); return; }
              const f = Follower(o); f.see(ts, d.dir, d.s.score); const onlySpot = d.methods.length === 1 && d.methods[0] === 'spots', k = { id: nextId++, f, hits: 0, born: ts, size: Math.max(d.s.w, d.s.h), speed: 0, faintBorn: !!d.s.faint, spotBorn: onlySpot, firstDir: d.dir, need: o.confirm + (d.s.faint ? 2 : 0) + (onlySpot ? 1 : 0) - (d.s.still ? o.confirm - 1 : 0), pics: [], methods: {}, names: {} }; note(k, d, fwd); tally(k, d); tracks.push(k); });
            for (let i = lost.length - 1; i >= 0; i--) if (ts - lost[i].f.last > 2) lost.splice(i, 1);
            for (let i = tracks.length - 1; i >= 0; i--) if (ts - tracks[i].f.last > (ok(tracks[i]) ? o.coast : 0.6)) { const k = tracks.splice(i, 1)[0]; if (ok(k)) lost.push(k); }
            return bt.targets(t);
            };
            if (c.first) return rest(0);
            if (mk) return mk(c).then((d) => rest(finder.marked(d)), () => rest(finder.mark(c))); /* (the graphics chip failed: the processor does it) */
            return rest(finder.mark(c));
          },
          targets(t) {
            const ts = t / 1000;
            return tracks.filter((k) => ok(k) && ts - k.f.last <= o.coast).sort((a, b) => b.hits - a.hits).slice(0, o.maxTargets).map((k) => describe(k, ts, o));
          },
          at(id, t) { const k = tracks.find((x) => x.id === id); return k ? k.f.at(t / 1000) : null; }, /* (where target id is judged to be at any moment, now or ahead) */
          toPicture(dir, t) { return picFromDir(dir, heads.at(t), across(), o.aspect); },
          get calibration() { return { across: finder.cal.across, delayMs: finder.cal.delayMs, learnt: finder.cal.learnt }; },
          set calibration(c) { finder.restore(c); },
          get picture() { return lastPic; },
          get turnFix() { return Object.assign({}, finder.fix); }, /* (0.5.0: the last correction of the sensor's turn, in degrees, and how often one was used) */
          get sightings() { return lastSeen.map((d) => ({ dir: d.dir, cx: d.s.cx, cy: d.s.cy, score: d.s.score, moved: d.s.moved })); }, /* (the last picture's raw sightings, for checking) */
          get rawSightings() { return lastRaw.slice(); }, /* (each method's own sightings of the last picture, before they were merged: { dir, method, score, name }) */
          get tracks() { return tracks.map((k) => ({ id: k.id, hits: k.hits, last: k.f.last })); },
          // (0.6.0) everything the background worker sends back after a look: the believed targets with all their filter knows
          snapshot() { return { targets: tracks.filter(ok).map((k) => ({ id: k.id, hits: k.hits, size: k.size, methods: k.methods, names: k.names, f: k.f.state() })), calibration: bt.calibration, turnFix: bt.turnFix, sightings: bt.sightings, rawSightings: bt.rawSightings, tracks: bt.tracks }; },
        };
        return bt;
      }

      // ---------- the heaviest step on the graphics chip (0.7.0) ----------
      // Lining up each pixel of this picture with the last and comparing (MotionFinder's mark) is the same small sum for every
      // pixel, which is what a graphics chip does well. With WebGPU (Safari from iOS 26, Chrome), the background worker does it
      // there; the answer is the same, pixel for pixel. On an RTX 3060: 640 across 3 ms (the processor 10), 1280 across 6 ms
      // (107), 1920 across 12 ms (386). With no WebGPU, or if it fails, the processor does it as before.
      async function GpuWarp(device) {
        const code = `
      struct P { w: i32, h: i32, nb: i32, edge: i32, faint: i32, k: f32, aspect: f32, pad: f32, r0: vec4f, r1: vec4f, r2: vec4f };
      @group(0) @binding(0) var<storage, read> cur: array<u32>;
      @group(0) @binding(1) var<storage, read> prev: array<u32>;
      @group(0) @binding(2) var<storage, read_write> outp: array<u32>;
      @group(0) @binding(3) var<uniform> p: P;
      fn px(a: ptr<storage, array<u32>, read>, i: i32) -> i32 { return i32(((*a)[u32(i) >> 2u] >> ((u32(i) & 3u) * 8u)) & 255u); }
      @compute @workgroup_size(8, 8)
      fn main(@builtin(global_invocation_id) g: vec3u) {
        let y = i32(g.y); let x0 = i32(g.x) * 4;
        if (y >= p.h || x0 >= p.w) { return; }
        var word: u32 = 0u;
        let fw = f32(p.w); let fh = f32(p.h);
        let ry = (0.5 - (f32(y) + 0.5) / fh) * p.k * p.aspect;
        for (var j = 0; j < 4; j++) {
          let x = x0 + j;
          if (x < 1 || x >= p.w - 1 || y < 1 || y >= p.h - 1) { continue; }
          let rx = ((f32(x) + 0.5) / fw - 0.5) * p.k;
          let ax = p.r0.x * rx + p.r0.y * ry - p.r0.z;
          let ay = p.r1.x * rx + p.r1.y * ry - p.r1.z;
          let az = p.r2.x * rx + p.r2.y * ry - p.r2.z;
          if (az > -1e-3) { continue; }
          let ix = i32(floor((ax / -az / p.k + 0.5) * fw - 0.5 + 0.5));
          let iy = i32(floor((0.5 - ay / -az / (p.k * p.aspect)) * fh - 0.5 + 0.5));
          if (ix < p.nb || iy < p.nb || ix >= p.w - p.nb || iy >= p.h - p.nb) { continue; }
          var lo = 255; var hi = 0;
          for (var dy = -p.nb; dy <= p.nb; dy++) { let row = (iy + dy) * p.w; for (var dx = -p.nb; dx <= p.nb; dx++) { let v = px(&prev, row + ix + dx); lo = min(lo, v); hi = max(hi, v); } }
          if (hi - lo > p.edge) { continue; }
          let dd = lo - px(&cur, y * p.w + x);
          if (dd > p.faint) { word = word | (u32(min(dd, 255)) << (u32(j) * 8u)); }
        }
        outp[(u32(y) * u32(p.w) + u32(x0)) >> 2u] = word;
      }`;
        const mod = device.createShaderModule({ code });
        const info = mod.getCompilationInfo ? await mod.getCompilationInfo() : { messages: [] };
        const errs = info.messages.filter((m) => m.type === 'error'); if (errs.length) throw new Error('shader: ' + errs.map((m) => m.message).join('; '));
        const pipe = device.createComputePipeline({ layout: 'auto', compute: { module: mod, entryPoint: 'main' } });
        let size = 0, bufs = null;
        const make = (bytes) => { const B = GPUBufferUsage; bufs = { cur: device.createBuffer({ size: bytes, usage: B.STORAGE | B.COPY_DST }), prev: device.createBuffer({ size: bytes, usage: B.STORAGE | B.COPY_DST }), out: device.createBuffer({ size: bytes, usage: B.STORAGE | B.COPY_SRC }), read: device.createBuffer({ size: bytes, usage: B.MAP_READ | B.COPY_DST }), par: device.createBuffer({ size: 80, usage: B.UNIFORM | B.COPY_DST }) };
          bufs.bind = device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: ['cur', 'prev', 'out', 'par'].map((k, i) => ({ binding: i, resource: { buffer: bufs[k] } })) }); size = bytes; };
        return {
          async run(cur, prev, W, H, R, k, aspect, NB, EDGE, FAINT) {
            const bytes = Math.ceil((W * H) / 4) * 4; if (bytes !== size) make(bytes);
            device.queue.writeBuffer(bufs.cur, 0, cur.buffer, cur.byteOffset, bytes);
            device.queue.writeBuffer(bufs.prev, 0, prev.buffer, prev.byteOffset, bytes);
            const par = new ArrayBuffer(80), I = new Int32Array(par), F = new Float32Array(par); I[0] = W; I[1] = H; I[2] = NB; I[3] = EDGE; I[4] = FAINT; F[5] = k; F[6] = aspect;
            F.set([R[0], R[1], R[2], 0], 8); F.set([R[3], R[4], R[5], 0], 12); F.set([R[6], R[7], R[8], 0], 16); device.queue.writeBuffer(bufs.par, 0, par);
            const enc = device.createCommandEncoder(), pass = enc.beginComputePass(); pass.setPipeline(pipe); pass.setBindGroup(0, bufs.bind); pass.dispatchWorkgroups(Math.ceil(W / 4 / 8), Math.ceil(H / 8)); pass.end();
            enc.copyBufferToBuffer(bufs.out, 0, bufs.read, 0, bytes); device.queue.submit([enc.finish()]);
            await bufs.read.mapAsync(GPUMapMode.READ); const diff = new Uint8Array(bufs.read.getMappedRange().slice(0, W * H)); bufs.read.unmap();
            let n = 0; for (let i = 0; i < diff.length; i++) if (diff[i]) n++; return { diff, n };
          },
        };
      }

      // ---------- the same tracker, looking in a background thread (0.6.0) ----------
      // A look takes 20 to 30 ms on a desktop and several times that on a phone. Done on the page's own thread, the view
      // waits for it four times a second, and a VR view stutters. BirdTrack.worker(o) has the same calls as create(o), but
      // each picture is shrunk here (the browser does that natively, quickly) and sent to a copy of the tracker in a
      // background thread (a Web Worker made from this file's own text, so nothing more is fetched). frame() returns at
      // once; the targets are what the last finished look found, worked out for the moment asked (each target's Kalman
      // filter is sent back whole). While a look is still being worked out, a new picture is let go, not queued.
      //   const bt = BirdTrack.worker(o)   as create(o); o.Worker: a stand-in Worker class (for checks in Node)
      //   bt.inWorker (false if no worker could be made: then it is the plain tracker), bt.idle() (a promise: the look in
      //   hand has finished), bt.lookMs (how long the last look took in the worker), bt.skipped (pictures let go), bt.stop()
      function workerMain(scope) {
        let bt = null, gpu = null, gpuInfo = 'processor';
        const mk = (c) => gpu.run(c.cur, c.prev, c.W, c.H, c.R, c.k, c.aspect, c.NB, c.EDGE, c.FAINT).then((r) => r.diff);
        const startGpu = async () => { try { if (!(scope.navigator && scope.navigator.gpu)) { gpuInfo = 'processor (no WebGPU here)'; return; } const ad = await scope.navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }); if (!ad) { gpuInfo = 'processor (no graphics adapter)'; return; }
            const dev = await ad.requestDevice(); dev.lost.then(() => { gpu = null; gpuInfo = 'processor (graphics chip lost)'; }); const i = ad.info || {}; gpu = await GpuWarp(dev); gpuInfo = 'graphics chip' + (i.vendor || i.architecture ? ' (' + [i.vendor, i.architecture].filter(Boolean).join(', ') + ')' : ''); } catch (err) { gpu = null; gpuInfo = 'processor (' + ((err && err.message) || err) + ')'; } };
        scope.onmessage = (e) => { const m = e.data;
          if (m.make) { bt = create(m.make); if (m.make.gpu !== false) startGpu(); else gpuInfo = 'processor (chosen)'; }
          if (!bt) return;
          if (m.cal) bt.calibration = m.cal;
          if (m.heads) for (const h of m.heads) bt.head(h[0], { x: h[1], y: h[2], z: h[3], w: h[4] });
          if (m.pic) { const t0 = Date.now(); Promise.resolve(bt.frame({ lum: new Uint8Array(m.pic.lum), W: m.pic.W, H: m.pic.H }, m.t, null, gpu ? mk : null)).then(() => scope.postMessage({ snap: bt.snapshot(), ms: Date.now() - t0, t: m.t, gpu: gpuInfo })); }
          if (m.bmp) { const t0 = Date.now(); let pic = null; // (a picture already made small by the browser: turned into brightness here, off the page's thread)
            try { const bm = m.bmp, c = new OffscreenCanvas(bm.width, bm.height), cg = c.getContext('2d', { willReadFrequently: true }); cg.drawImage(bm, 0, 0); bm.close(); const px = cg.getImageData(0, 0, c.width, c.height).data, lum = new Uint8Array(c.width * c.height);
              for (let i = 0, j = 0; i < lum.length; i++, j += 4) lum[i] = (px[j] * 77 + px[j + 1] * 150 + px[j + 2] * 29) >> 8; pic = { lum, W: c.width, H: c.height }; } catch (e) { scope.postMessage({ noBitmap: true }); }
            Promise.resolve(pic ? bt.frame(pic, m.t, null, gpu ? mk : null) : null).then(() => scope.postMessage({ snap: bt.snapshot(), ms: Date.now() - t0, t: m.t, gpu: gpuInfo })); } };
      }
      function worker(o) {
        o = Object.assign({}, DEFAULTS, o || {});
        const Make = o.Worker || (typeof Worker !== 'undefined' ? Worker : null), SRC = API.source;
        let w = null;
        if (Make && SRC) try { const text = '(' + SRC + ')().workerMain(self);'; w = o.Worker ? new Make(text) : new Make(URL.createObjectURL(new Blob([text], { type: 'text/javascript' }))); } catch (e) { w = null; }
        if (!w) { const bt = create(o); bt.inWorker = false; bt.gpu = 'processor (no background thread)'; bt.idle = () => Promise.resolve(); bt.stop = () => {}; return bt; }
        const heads = HeadHistory(), shrink = Shrinker(o.width); let pend = [], busy = false, snap = null, ghosts = new Map(), waiters = [];
        let bitmaps = typeof createImageBitmap === 'function' && !o.Worker; // (the browser shrinks the picture itself, off this thread, and hands it to the worker; with no such thing, it is shrunk here)
        const plain = Object.assign({}, o); delete plain.Worker; w.postMessage({ make: plain });
        w.onmessage = (e) => { const m = e.data; if (m.noBitmap) { bitmaps = false; return; } if (!m.snap) return; snap = m.snap; ghosts = new Map(); for (const k of snap.targets) ghosts.set(k.id, Object.assign({}, k, { f: Follower(o).load(k.f) }));
          bt.lookMs = m.ms; if (m.gpu) bt.gpu = m.gpu; busy = false; const ws = waiters; waiters = []; ws.forEach((r) => r()); };
        const bt = {
          inWorker: true, lookMs: 0, skipped: 0, gpu: 'starting', /* (gpu: where the heaviest step is done: 'graphics chip (...)' or 'processor (why)') */
          head(t, q) { heads.push(t, q); pend.push([t, q.x, q.y, q.z, q.w]); },
          frame(src, t) { if (busy) { bt.skipped++; return bt.targets(t); }
            const sw = src.videoWidth || src.width, sh = src.videoHeight || src.height;
            if (bitmaps && sw > 0 && sh > 0 && !(src.data && !src.getContext)) { busy = true; const hs = pend; pend = []; const Hs = Math.max(8, Math.round((o.width * sh) / sw));
              createImageBitmap(src, { resizeWidth: o.width, resizeHeight: Hs, resizeQuality: 'medium' }).then((bm) => w.postMessage({ heads: hs, bmp: bm, t }, [bm]), () => { bitmaps = false; busy = false; pend = hs.concat(pend); });
              return bt.targets(t); }
            const pic = shrink(src); if (!pic) return bt.targets(t);
            const lum = pic.lum.slice(); busy = true; w.postMessage({ heads: pend, pic: { lum: lum.buffer, W: pic.W, H: pic.H }, t }, [lum.buffer]); pend = []; return bt.targets(t); },
          targets(t) { const ts = t / 1000; return [...ghosts.values()].filter((k) => ts - k.f.last <= o.coast).sort((a, b) => b.hits - a.hits).slice(0, o.maxTargets).map((k) => describe(k, ts, o)); },
          at(id, t) { const k = ghosts.get(id); return k ? k.f.at(t / 1000) : null; },
          toPicture(dir, t) { return picFromDir(dir, heads.at(t), snap ? snap.calibration.across : o.across, o.aspect); },
          get calibration() { return snap ? Object.assign({}, snap.calibration) : { across: o.across, delayMs: o.delayMs || 0, learnt: false }; },
          set calibration(c) { w.postMessage({ cal: c }); if (snap && c && c.learnt) snap.calibration = { across: c.across, delayMs: c.delayMs, learnt: true }; },
          get picture() { return null; },
          get turnFix() { return snap ? Object.assign({}, snap.turnFix) : { across: 0, up: 0, used: 0, tried: 0 }; },
          get sightings() { return snap ? snap.sightings : []; },
          get rawSightings() { return snap ? snap.rawSightings : []; },
          get tracks() { return snap ? snap.tracks : []; },
          idle() { return busy ? new Promise((r) => waiters.push(r)) : Promise.resolve(); },
          stop() { try { w.terminate(); } catch (e) {} busy = false; const ws = waiters; waiters = []; ws.forEach((r) => r()); },
        };
        return bt;
      }
      const API = { create, worker, workerMain, GpuWarp, HeadHistory, dirFromPic, picFromDir, Follower, version: '0.7.0' };
      return API;
    });
    VRE.BirdTrack = self.BirdTrack;
  }
