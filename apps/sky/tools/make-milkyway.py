# @author Code Lab (Grok Bot) | @tag CODELAB-SKY | @created 2026-11-29 | @baseline VR-Portal a38e2b4960e7c43786cd7cb8e8d39da56ca0bea0
# CODELAB-SKY (v0.3.0): makes data/milkyway-eso-2048.jpg from ESO/S. Brunier's eso0932a, "The Milky Way panorama"
# (https://www.eso.org/public/images/eso0932a/, CC BY 4.0 https://creativecommons.org/licenses/by/4.0/), the 6000x3000
# large JPEG (https://cdn.eso.org/images/large/eso0932a.jpg, not kept in the repo).
#   python3 apps/sky/tools/make-milkyway.py <eso0932a.jpg> apps/sky/data/milkyway-eso-2048.jpg
# Needs numpy and pillow (a venv on the build box; nothing for the page).
# Changes made to ESO's picture (CC BY 4.0 asks that they be said):
#   1. reprojected from its galactic frame (plate carree, l 0 at the middle, l growing to the left, b +90 at the top) to
#      the Sky's: equirectangular ICRF/J2000, RA 0h at the middle, RA growing to the left, Dec +90 at the top (IAU
#      galactic pole and node, the J2000 rotation of the Hipparcos introduction, vol. 1 sec. 1.5.3), 4096x2048, bilinear;
#   2. resized to 2048x1024 (Lanczos);
#   3. its stars (and the planets caught in it) taken out with a 5x5 median filter, as the Sky draws its own stars
#      and planets; what is left is the band's diffuse light and dust lanes, the Magellanic Clouds and a few blurred
#      bright stars;
#   4. brightness: linear light times 3.0 (so the band's brightest parts come near white), back to 8-bit sRGB, JPEG q 90.
import sys, hashlib
import numpy as np
from PIL import Image, ImageFilter
Image.MAX_IMAGE_PIXELS = None
src, out = sys.argv[1], sys.argv[2]
a = np.asarray(Image.open(src).convert('RGB')).astype(np.float64) / 255.0
H, W = a.shape[:2]
OW, OH = 4096, 2048
x = (np.arange(OW) + 0.5) / OW; y = (np.arange(OH) + 0.5) / OH
ra = np.radians((0.5 - x) * 360.0)[None, :]; de = np.radians(90.0 - y * 180.0)[:, None]
eq = np.stack([np.cos(de) * np.cos(ra), np.cos(de) * np.sin(ra), np.sin(de) * np.ones_like(ra)], -1)
M = np.array([[-0.0548755604, -0.8734370902, -0.4838350155],
              [0.4941094279, -0.4448296300, 0.7469822445],
              [-0.8676661490, -0.1980763734, 0.4559837762]])
g = eq @ M.T
l = np.degrees(np.arctan2(g[..., 1], g[..., 0])); b = np.degrees(np.arcsin(np.clip(g[..., 2], -1, 1)))
sx = ((0.5 - l / 360.0) % 1.0) * W - 0.5; sy = np.clip((0.5 - b / 180.0) * H - 0.5, 0, H - 1)
x0 = np.floor(sx).astype(int); y0 = np.floor(sy).astype(int); fx = (sx - x0)[..., None]; fy = (sy - y0)[..., None]
x0 %= W; x1 = (x0 + 1) % W; y1 = np.minimum(y0 + 1, H - 1)
lin = a ** 2.2
o = (lin[y0, x0] * (1 - fx) + lin[y0, x1] * fx) * (1 - fy) + (lin[y1, x0] * (1 - fx) + lin[y1, x1] * fx) * fy
s = np.clip(o, 0, 1) ** (1 / 2.2)
im = Image.fromarray((s * 255 + 0.5).astype(np.uint8), 'RGB').resize((2048, 1024), Image.LANCZOS).filter(ImageFilter.MedianFilter(5))
v = np.clip((np.asarray(im).astype(np.float64) / 255.0) ** 2.2 * 3.0, 0, 1) ** (1 / 2.2)
Image.fromarray((v * 255 + 0.5).astype(np.uint8), 'RGB').save(out, 'JPEG', quality=90, optimize=True)
print(W, H, '->', out, 'src', hashlib.sha256(open(src, 'rb').read()).hexdigest(), 'out', hashlib.sha256(open(out, 'rb').read()).hexdigest())
