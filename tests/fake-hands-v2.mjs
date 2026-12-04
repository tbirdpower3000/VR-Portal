// A stand-in for the MediaPipe hand finder, for tests/engine-v2.test.cjs. The page's window.__fake = { on, pinch }
// says whether a hand is in view and whether its thumb and index finger are together; two: a second hand is in view
// as well; swap: the finder lists the second one first (it gives no promise about their order). Like the real one, it refuses
// every picture after a time that is not later than the last.
export const FilesetResolver = { forVisionTasks: async () => ({}) };
export const HandLandmarker = {
  createFromOptions: async () => {
    let last = -Infinity, broken = false;
    return {
      close() {},
      detectForVideo(src, now) {
        const f = window.__fake || { on: false };
        if (now <= last) broken = true;
        if (broken) throw new Error('stand-in: Packet timestamp mismatch');
        last = now; { const w = +(f.slowLook || 0); if (w) { const e = performance.now() + w; while (performance.now() < e); } } /* (slowLook: each look takes this many ms, as the real hand finder does on a slow phone (20 to 60); 0 or unset, as before) */
        (window.__looks = window.__looks || []).push(now);
        if (!f.on) return { landmarks: [], worldLandmarks: [], handednesses: [] };
        if (f.real) { // hands with real places (f.hs: [{ x, y, pinch }], the middle knuckle of each, across and down the whole picture), found only
          // in the part of the picture that is being looked at (f.cropOf(src) -> { l, t, s }), and only when large enough there: a hand at
          // arm's length is 0.08 of the picture wide, too small to find in the whole picture, findable in a half-size part. As the real one.
          const c = (f.cropOf && f.cropOf(src)) || { l: 0, t: 0, s: 1 }, out = { landmarks: [], worldLandmarks: [], handednesses: [] };
          (f.hs || []).forEach((h, n) => { const size = (h.size || 0.08) / c.s, x = (h.x - c.l) / c.s, y = (h.y - c.t) / c.s; if (size < 0.1 || x < 0.06 || x > 0.94 || y < 0.06 || y > 0.94) return;
            const lm = Array.from({ length: 21 }, (_, i) => ({ x: x + (((i % 5) - 2) * 0.25 + (i === 9 ? -0.5 : 0)) * size * 0, y: y, z: 0 })); /* (laid out below) */
            for (let i = 0; i < 21; i++) { lm[i].x = x + ((i % 5) - 2) * 0.22 * size; lm[i].y = y + (Math.floor(i / 5) - 1) * 0.22 * size; } lm[9].x = x; lm[9].y = y; lm[0].x = x + (n ? -0.3 : 0.3) * size; lm[0].y = y + 0.6 * size;
            const w = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 })); w[9] = { x: 0, y: -0.09, z: 0 }; w[8] = { x: -0.02, y: -0.16, z: 0 }; { const c = h.pinch ? 1 : Math.max(0, Math.min(1, h.close || 0)); w[4] = { x: -0.09 + 0.068 * c, y: -0.1 - 0.055 * c, z: 0 }; } /* (close: the thumb part of the way to the finger, 0 to 1, so a check can close it over time as a real one does; pinch is all the way) */
            out.landmarks.push(lm); out.worldLandmarks.push(w); out.handednesses.push([{ categoryName: n ? 'Right' : 'Left', score: 0.9 }]); });
          return out;
        }
        const lm = Array.from({ length: 21 }, (_, i) => ({ x: 0.35 + (f.ox || 0) + (i % 5) * 0.06, y: 0.55 + (f.oy || 0) + Math.floor(i / 5) * 0.06, z: 0 })); // (ox, oy: the first hand moved across or down the picture)
        const w = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }));
        w[9] = { x: 0, y: -0.09, z: 0 }; w[8] = { x: -0.02, y: -0.16, z: 0 };
        w[4] = f.pinch ? { x: -0.022, y: -0.155, z: 0 } : { x: -0.09, y: -0.1, z: 0 };
        if (f.two) { // a second hand, to the right of the first (by dx: 0.3 unless given), pinching only if pinch2 is set
          const lm2 = lm.map((q) => ({ x: q.x + (f.dx || 0.3), y: q.y - 0.05, z: 0 })), w2 = w.map((q) => ({ x: q.x, y: q.y, z: 0 })); w2[4] = f.pinch2 ? { x: -0.022, y: -0.155, z: 0 } : { x: -0.09, y: -0.1, z: 0 };
          return f.swap ? { landmarks: [lm2, lm], worldLandmarks: [w2, w], handednesses: [[{ categoryName: 'Left' }], [{ categoryName: 'Right' }]] } : { landmarks: [lm, lm2], worldLandmarks: [w, w2], handednesses: [[{ categoryName: 'Right' }], [{ categoryName: 'Left' }]] };
        }
        return { landmarks: [lm], worldLandmarks: [w], handednesses: [[{ categoryName: 'Right' }]] };
      },
    };
  },
};

// The gesture recogniser's stand-in: the same hand finder, and with each hand a name for its shape, from
// window.__fake.gesture (and .gscore, how sure: 0.9 unless given). A second hand always shows None.
export const GestureRecognizer = {
  createFromOptions: async (fs, opt) => {
    if (window.__fake && window.__fake.noGestures) throw new Error('stand-in: no gesture recogniser');
    const h = await HandLandmarker.createFromOptions(fs, opt);
    (window.__gestMade = window.__gestMade || []).push(opt.baseOptions.delegate);
    return { close() { h.close(); }, recognizeForVideo(src, now) { const res = h.detectForVideo(src, now), f = window.__fake || {}; res.gestures = res.landmarks.map((_, i) => [{ categoryName: i === (f.swap ? 1 : 0) ? f.gesture || 'None' : 'None', score: f.gscore == null ? 0.9 : f.gscore }]); return res; } };
  },
};
