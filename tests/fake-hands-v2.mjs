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
        last = now;
        (window.__looks = window.__looks || []).push(now);
        if (!f.on) return { landmarks: [], worldLandmarks: [], handednesses: [] };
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
