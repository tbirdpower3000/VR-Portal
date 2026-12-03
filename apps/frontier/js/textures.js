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

// planks running along u; o.rows planks in the picture; o.dark, o.light: the wood's two colours; o.wear: lighter where worn
export function planks(o = {}) {
  const W = o.size || 512, H = W, rows = o.rows || 6, seed = o.seed || 1, dark = hex(o.dark || 0x3b2414), light = hex(o.light || 0x8a5a33), ph = H / rows;
  const plank = (y) => Math.floor(y / ph), cut = (x, y) => Math.floor((x + hash(plank(y), 7, seed) * W) / (W * 0.75)); /* (each plank's end joint at its own place) */
  const grain = (x, y) => { const p = plank(y), k = cut(x, y); return fbm(x / 90 + k * 3.1, (y - p * ph) / 9 + p * 4.7, seed + p, 3) * 0.6 + 0.4 * Math.sin((y - p * ph) * 0.9 + fbm(x / 40, y / 20, seed + 3, 2) * 6); };
  const gap = (x, y) => { const yy = y % ph, xx = (x + hash(plank(y), 7, seed) * W) % (W * 0.75); return Math.min(yy, ph - yy) < 1.6 || xx < 1.6 ? 1 : 0; };
  const wear = tile((x, y) => fbm(x / 160, y / 160, seed + 9, 4), W, H);
  return make(W, H,
    (x, y) => { const p = plank(y), tint = hash(p, cut(x, y), seed) * 0.35, g = grain(x, y); let c = mix(dark, light, Math.min(1, Math.max(0, 0.25 + tint + g * 0.35))); const w = wear(x, y); c = mix(c, mix(c, light, 0.6), Math.max(0, w - 0.55) * (o.wear || 1.2)); return gap(x, y) ? mix(c, [0.05, 0.03, 0.02], 0.8) : c; },
    (x, y) => (gap(x, y) ? 0 : 0.6 + grain(x, y) * 0.25),
    (x, y) => (gap(x, y) ? 1 : Math.min(1, (o.rough || 0.62) + (grain(x, y) - 0.5) * 0.15 - Math.max(0, wear(x, y) - 0.55) * 0.5)),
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
