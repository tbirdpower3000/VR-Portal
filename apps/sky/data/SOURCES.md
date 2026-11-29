<!-- @author Code Lab (Grok Bot) | @tag CODELAB-SKY | @created 2026-11-29 | @baseline VR-Portal a38e2b4960e7c43786cd7cb8e8d39da56ca0bea0 -->
# Where the sky's data comes from

| File | From | Licence |
|---|---|---|
| `stars.bin` (90,968 bytes, 9,096 stars) | Yale Bright Star Catalogue, 5th Revised Ed. (Hoffleit & Warren 1991), CDS catalogue V/50, fetched 2026-11-29 from the VizieR mirror `vizier.cfa.harvard.edu` (columns HR, RAJ2000, DEJ2000, Vmag, B-V). 14 of the 9,110 entries have no position (novae and other non-stellar objects) and are left out. | VizieR V/50: free for scientific use with citation (Hoffleit & Warren 1991). Cite: Hoffleit, D. & Warren, W. H. Jr. (1991), The Bright Star Catalogue, 5th Revised Ed., CDS V/50. Not legal advice. |
| `constellations.json` (88 constellations) | d3-celestial by Olaf Frohn, `data/constellations.lines.json` and `data/constellations.json`, https://github.com/ofrohn/d3-celestial, fetched 2026-11-29; coordinates rounded to 0.01 degree, names in English/Latin only. | BSD 3-Clause, copyright (c) 2015 Olaf Frohn: `LICENSE-d3-celestial.txt`. |

`stars.bin` layout (little-endian): `SKY1`, uint32 count, then 10 bytes a star: uint16 RA (of 360 degrees),
int16 Dec (of 90 degrees), int16 Vmag x100, int16 (B-V) x1000 (missing B-V stored as 0.6), uint16 HR number.
Positions are J2000; the page applies precession to the date. Rebuild: `node apps/sky/tools/build-data.cjs <raw-dir>`.
