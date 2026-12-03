# Where free assets come from

Safest first. **CC0** (public domain): use for anything, no credit required, though we credit anyway. **CC-BY**: free,
but the author must be credited where the public sees it. Anything else: read the licence before it goes on the site,
and if it forbids putting the raw file where anyone can download it (GitHub Pages serves every file), do not use it.

| Library | What it has | Licence | Good for | How to fetch |
|---|---|---|---|---|
| **Quaternius** (quaternius.com) | Low-poly packs: animated characters (zombies, people, animals, monsters, robots), nature, buildings, vehicles, weapons, dungeon and city kits | CC0 | Animated characters with walk, run, hit and death; whole worlds in one style | Pack page lists formats and licence; downloads are Google Drive folders (see below). Prefer packs with glTF |
| **Kenney** (kenney.nl) | Thousands of kits: 3D (blocky and low-poly), 2D, interface, sound effects, music | CC0 | Blocky props and buildings, interface sounds | Zip per kit from the site (host not yet allowed in the VR projects environment: add `kenney.nl` when first needed) |
| **KayKit** (Kay Lousberg, kaylousberg.com / itch.io) | Matching low-poly sets: dungeon, city, characters, weapons | CC0 | A whole matching world from one artist | itch.io downloads (host to add when needed) |
| **Poly Haven** (polyhaven.com) | Skies (HDRI), surface textures, scanned models | CC0 | A real sky; sand, rock, wood | Direct file links; take the 1k sizes |
| **ambientCG** (ambientcg.com) | Surface textures with all their maps | CC0 | Ground, walls | Direct zips; 1K only |
| **NASA 3D Resources** | Planets, spacecraft, terrain | NASA media rules (free to use, no endorsement implied) | The atlas, Sky | Direct files |
| **Poly Pizza** (poly.pizza) | Many low-poly models, Quaternius and Google Poly among them | Mixed CC0 / CC-BY, per model | Finding a single model | Site refuses this machine (403) |
| **Freesound** | Sounds | Mixed; filter to CC0 | One sound that a kit lacks | Account needed |
| **Sketchfab**, **OpenGameArt** | Everything | Per item | Last resort | Read each licence |
| **Mixamo** | Character animations | Adobe's terms, not open | Not for files on the public site | Do not use for published files |
| **Meshy** (plugin on the account) | A 3D model made from a description | The owner's own output | Something no library has | The meshy skills |

## Western (found 3 Dec 2026 for Copper Creek; check each licence page before use, most of these hosts are not yet allowed here)

| Source | What | Licence | Notes |
|---|---|---|---|
| NaiveGoblin "Old West Town" (naivegoblin.itch.io/old-west-asset-pack) | a whole low-poly town, one .glb (15 MB) | CC0 | itch.io, no account |
| lowpolyassets "Low Poly Wild West" (lowpolyassets.itch.io/low-poly-wild-west) | 150+ modular pieces | CC0 | FBX: `fbx2glb.cjs` |
| Poly Haven Namaqualand collection | desert skies, rocks, cliffs, plants, ground | CC0 | realistic: take 1k |
| Lucian Pavel "Low poly CC0 Western Objects Pack" (OpenGameArt) | 43 props, ~2 MB | CC0 | |
| Quaternius Universal Base Characters + Universal Animation Library 1 and 2 | rigged people; walk, jog, sprint, sit, death, gun moves | CC0 (the free tier is part of the library) | glTF |
| maxorbie "Wild West Buildings" (itch.io) | buildings | CC0 | .blend only |
| loafbrr "Modular Wooden Structures" (itch.io) | 260 pieces | said to be CC0 (unconfirmed) | |
| Niko Gillsky "PSX Western Characters" (itch.io) | 8 low-poly cowboys | CC-BY 4.0 (credit) | rig unconfirmed |
| Sketchfab "Colt type revolver" | a revolver | CC0 | account needed |
| Rye, Smokum, Ewert | western display fonts | OFL | Google Fonts / Fontsource |
| Freesound (filter CC0); OpenGameArt horse sounds (mixed CC0/CC-BY) | sounds | per file | |

Avoid for files on the public site: Mixamo (no redistribution of raw files), store "royalty free"/"standard" licences
(Unity Asset Store, CGTrader free, TurboSquid, Fab Standard, BlenderKit royalty-free), Synty and other paid packs,
Sonniss bundles (read each year's terms). No free CC0 animated horse was found.

## Getting past a blocked or refusing host

- **This machine's network.** Sessions run in the **VR projects** cloud environment, which allows `quaternius.com`,
  `drive.google.com`, `drive.usercontent.google.com`, `poly.pizza`, `static.poly.pizza` beside the package registries.
  Another host: propose it with `update_environment` on that environment (the owner approves a card); one host per
  library, never a wildcard.
- **Google Drive "Quota exceeded".** Drive refuses anonymous downloads from cloud machines (every file, even a small
  text file). The owner's **Google Drive connector** reads files shared by link as the owner: list the folder with
  `https://drive.google.com/embeddedfolderview?id=<folder id>` (plain page, file ids and names), then
  `download_file_content` with each file id (read-only; nothing is copied into the owner's Drive).
- **A site that refuses scripts** (Poly Pizza's 403): try a browser's user agent once; if it still refuses, find the
  same model at its author's own site.

## Licence notes kept with the files

Every model folder in a game gets a `CREDITS.txt`: what, by whom, from where (link), the licence (link), and what was
changed (packed to .glb, recoloured...). Keep the author's own licence file beside it. The README's credits line names
the author and the licence. Example: `zombie-siege-vr/models/CREDITS.txt`.
