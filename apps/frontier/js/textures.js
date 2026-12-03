// Copper Creek: surfaces made in code, painterly rather than photographic (strong, soft colour changes, as if brushed),
// each with a colour map, a bump (normal) map and a roughness map, so the lamps and the sun pick out the grain, the
// gaps between planks and the worn places. Nothing is downloaded. Same seed, same picture, every time.
import * as THREE from 'three';

const hash = (x, y, s) => { let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const smooth = (t) => t * t * (3 - 2 * t);
function noise(x, y, s) { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = smooth(xf), v = smooth(yf);
  const a = hash(xi, yi, s), b = hash(xi + 1, yi, s), c = hash(xi, yi + 1, s), d = hash(xi + 1, yi + 1, s); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; }
function fbm(x, y, s, oct = 4) { let t = 0, a = 0.5, f = 1; for (let i = 0; i < oct; i++) { t += a * noise(x * f, y * f, s + i * 17); f *= 2; a *= 0.5; } return t; }
const tile = (fn, W, H) => (x, y) => { const u = x / W, v = y / H; return fn(x, y) * (1 - u) * (1 - v) + fn(x - W, y) * u * (1 - v) + fn(x, y - H) * (1 - u) * v + fn(x - W, y - H) * u * v; }; /* (blended across the edges, so it repeats without a seam) */

// from a size and two functions of (x, y): colour [r, g, b] 0..1, height 0..1, roughness 0..1 -> three textures
function make(W, H, colour, height, rough, bump, repeat) {
  const C = new Uint8ClampedArray(W * H * 4), R = new Uint8ClampedArray(W * H * 4), N = new Uint8ClampedArray(W * H * 4), Hf = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x, c = colour(x, y), r = rough(x, y); Hf[i] = height(x, y);
    C[i * 4] = c[0] * 255; C[i * 4 + 1] = c[1] * 255; C[i * 4 + 2] = c[2] * 255; C[i * 4 + 3] = 255; R[i * 4] = R[i * 4 + 1] = R[i * 4 + 2] = r * 255; R[i * 4 + 3] = 255; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const h = (xx, yy) => Hf[((yy + H) % H) * W + ((xx + W) % W)], dx = (h(x + 1, y) - h(x - 1, y)) * bump, dy = (h(x, y + 1) - h(x, y - 1)) * bump, l = Math.hypot(dx, dy, 1), i = (y * W + x) * 4;
    N[i] = (-dx / l * 0.5 + 0.5) * 255; N[i + 1] = (dy / l * 0.5 + 0.5) * 255; N[i + 2] = (1 / l * 0.5 + 0.5) * 255; N[i + 3] = 255; }
  const tex = (data, srgb) => { const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; if (repeat) t.repeat.set(repeat[0], repeat[1]); return t; };
  return { map: tex(C, true), normalMap: tex(N), roughnessMap: tex(R) };
}
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const hex = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];

// (noise that repeats every nx cells across the picture, so long grain lines meet at the picture's edges)
function pnoise(x, y, s, nx) { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = smooth(xf), v = smooth(yf), m = (i) => ((i % nx) + nx) % nx;
  const a = hash(m(xi), yi, s), b = hash(m(xi + 1), yi, s), c = hash(m(xi), yi + 1, s), d = hash(m(xi + 1), yi + 1, s); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; }
function pfbm(x, y, s, nx, oct = 3) { let t = 0, a = 0.5, f = 1; for (let i = 0; i < oct; i++) { t += a * pnoise(x * f, y * f, s + i * 17, nx * f); f *= 2; a *= 0.5; } return t; }
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// planks running along u; o.rows planks in the picture; o.dark, o.light: the wood's two colours; o.wear: lighter where worn
// Each plank is two boards end to end, the joints at a place of their own per row; the grain is long, irregular streaks
// and fine fibres (no even stripes), with a knot on some boards and a darker streak here and there.
export function planks(o = {}) {
  const W = o.size || 512, H = W, rows = o.rows || 6, seed = o.seed || 1, dark = hex(o.dark || 0x3b2414), light = hex(o.light || 0x8a5a33), ph = H / rows, BL = W / 2;
  const plank = (y) => Math.floor(y / ph), joint = (p) => hash(p, 7, seed) * W;
  const board = (x, p) => Math.floor((x + joint(p)) / BL);
  const gap = (x, y) => { const p = plank(y), yy = y - p * ph, xx = (x + joint(p)) % BL; return Math.min(yy, ph - yy) < Math.max(0.9, ph * 0.06) || xx < 1.4 ? 1 : 0; };
  const wear = tile((x, y) => fbm(x / 160, y / 160, seed + 9, 4), W, H);
  let ck = -1, cv = null;
  const field = (x, y) => { const key = y * W + x; if (key === ck) return cv; ck = key;
    const p = plank(y), k = board(x, p), yy = y - p * ph, xx = (x + joint(p)) % BL, bs = seed * 31 + p * 7 + k * 3, hb = (n) => hash(p, k * 11 + n, seed);
    /* long streaks: stretched along the plank, never evenly spaced */
    const warp = pfbm(x / W * 2, yy / 14 + p * 5.3 + k, bs + 3, 2, 2) * 5 - 2.5;
    const streak = pfbm(x / W * 3, (yy + warp) / 1.7 + p * 9.1 + k * 4.3, bs, 3, 3);
    const fibre = pfbm(x / W * 12, (yy + warp * 0.6) / 0.9 + p * 3.7, bs + 11, 12, 2);
    let g = streak * 0.62 + fibre * 0.3, dk = sstep(0.62, 0.8, streak) * 0.5;
    /* a knot on some boards: dark core, rings bending the grain round it */
    if (hb(1) > 0.62) { const kx = 24 + hb(2) * (BL - 48), ky = ph * (0.3 + hb(3) * 0.4), rx = 7 + hb(4) * 9, ry = Math.max(2.2, ph * (0.16 + hb(5) * 0.14)), d = Math.hypot((xx - kx) / rx, (yy - ky) / ry);
      if (d < 3.2) { const ring = 0.5 + 0.5 * Math.cos(d * 7.5 + fibre * 4); g += (1 - sstep(0.4, 3.2, d)) * (ring - 0.5) * 0.45; dk += (1 - sstep(0.5, 1.2, d)) * 0.75 + (1 - sstep(1.2, 3.0, d)) * 0.12; } }
    const edge = Math.abs(yy / ph - 0.5) * 2; /* (a little darker toward each plank's edges, as a plank dips) */
    cv = { g: g, dk: Math.min(1, dk) + edge * edge * 0.12, tint: hash(p, k, seed) * 0.3 + hash(p, 3, seed + 5) * 0.08 }; return cv; };
  return make(W, H,
    (x, y) => { const f = field(x, y); let c = mix(dark, light, Math.min(1, Math.max(0, 0.22 + f.tint + (f.g - 0.35) * 0.75))); c = mix(c, dark, f.dk * 0.8); const w = wear(x, y); c = mix(c, mix(c, light, 0.6), Math.max(0, w - 0.55) * (o.wear || 1.2)); return gap(x, y) ? mix(c, [0.05, 0.03, 0.02], 0.8) : c; },
    (x, y) => (gap(x, y) ? 0 : 0.6 + field(x, y).g * 0.25 - field(x, y).dk * 0.12),
    (x, y) => { const f = field(x, y); return gap(x, y) ? 1 : Math.min(1, (o.rough || 0.62) + (f.g - 0.5) * 0.15 + f.dk * 0.08 - Math.max(0, wear(x, y) - 0.55) * 0.5); },
    o.bump || 3, o.repeat);
}

// faded patterned wallpaper, stained and darker near the floor and the ceiling
export function wallpaper(o = {}) {
  const W = 512, H = 512, seed = o.seed || 4, base = hex(o.base || 0x5a2e2a), ink = hex(o.ink || 0x8c6a3c), stain = tile((x, y) => fbm(x / 120, y / 120, seed, 5), W, H);
  const motif = (x, y) => { const cx = ((x % 64) + 64) % 64 - 32, cy = ((y % 96) + 96) % 96 - 48, r = Math.hypot(cx * 1.4, cy); return (Math.abs(r - 22 + 6 * Math.sin(Math.atan2(cy, cx) * 4)) < 2.4 || Math.abs(cx) < 1.2) ? 1 : 0; };
  return make(W, H, (x, y) => { let c = mix(base, ink, motif(x, y) * 0.55); c = mix(c, [0.18, 0.12, 0.08], Math.max(0, stain(x, y) - 0.5) * 0.9); return c; },
    (x, y) => 0.5 + motif(x, y) * 0.15 + stain(x, y) * 0.2, (x, y) => 0.85 - motif(x, y) * 0.2, 1.5, o.repeat);
}

// dusty ground: sand and packed dirt, darker in the hollows
export function ground(o = {}) {
  const W = 512, H = 512, seed = o.seed || 7, a = hex(o.a || 0x8a6a46), b = hex(o.b || 0xc49a68), f = tile((x, y) => fbm(x / 70, y / 70, seed, 5), W, H), g = tile((x, y) => fbm(x / 9, y / 9, seed + 5, 3), W, H);
  return make(W, H, (x, y) => mix(a, b, Math.min(1, Math.max(0, f(x, y) * 1.3 - 0.15 + (g(x, y) - 0.5) * 0.35))), (x, y) => f(x, y) * 0.7 + g(x, y) * 0.3, (x, y) => 0.92 + (g(x, y) - 0.5) * 0.1, 4, o.repeat);
}

// rough plaster or painted boards outside: weathered paint over wood
export function paint(o = {}) {
  const W = 512, H = 512, seed = o.seed || 11, c0 = hex(o.colour || 0xb9a27c), wood = hex(0x4a3320), f = tile((x, y) => fbm(x / 50, y / 200, seed, 5), W, H), rows = 8, ph = H / rows;
  return make(W, H, (x, y) => { const peel = f(x, y) > 0.66 ? 1 : 0; let c = mix(c0, [c0[0] * 0.7, c0[1] * 0.68, c0[2] * 0.6], f(x, y)); return Math.min(y % ph, ph - (y % ph)) < 1.5 ? mix(c, [0.1, 0.07, 0.05], 0.7) : peel ? mix(wood, c, 0.25) : c; },
    (x, y) => (Math.min(y % ph, ph - (y % ph)) < 1.5 ? 0 : f(x, y) > 0.66 ? 0.4 : 0.6), (x, y) => (f(x, y) > 0.66 ? 0.8 : 0.7), 2.5, o.repeat);
}
