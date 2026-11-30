# VR Portal

The front door to tbirdpower3000's phone VR games, and the home of the **VR engine** they
share. Everything here is for a phone in a Google Cardboard viewer (the 2015 one), played
in the browser.

- **The portal:** <https://tbirdpower3000.github.io/VR-Portal/> lists the games.
- **The engine:** `v1/vr-engine.js`, one plain script with no build step.
- **A demo:** `examples/demo.html` shows the engine by itself: a room, the split view,
  the lens fitting.

## Why an engine

Skeet VR and Fruit Slicer VR were each one page, and about half of each page was the
same code, copied by hand. A camera fix, the lens fitting and the hand-finder fixes each
had to be made twice. That shared half now lives here once.

## What the engine holds

| Part | What it does |
|---|---|
| `VRE.mirror`, `VRE.subdivide` | The two rules of repetition: the two eyes are one thing mirrored; the picture is split into parts, each half the size of the one above |
| `VRE.store` | Saved settings and rounds, in this browser only |
| `VRE.qr()` | The QR code on a setup page |
| `VRE.screen()` | The drawing surface, with its resolution lowered while frames run slow |
| `VRE.lens()` | Fitting each eye's picture to the Cardboard's lenses, from Google's viewer profile |
| `VRE.textPlane`, `VRE.drawText` | Signs made of text, in the scene |
| `VRE.OneEuro`, `VRE.med3`, `VRE.Motion` | The filters that steady a hand, and the atlas's tracker for a moving one |
| `VRE.camera()`, `VRE.lensChoice()` | The rear camera: the player's choice of lens (Auto, Fisheye, Regular), 60 pictures a second, recovery when it gives no picture |
| `VRE.hands()` | The hand finder: graphics chip first, processor if not; looks at a part of the picture that follows the hand |
| `VRE.steady`, `VRE.glide`, `VRE.handGuard` | Steady, continuous hand control: cleaned sightings, movement that glides and never overshoots, false input refused |
| `VRE.lookGate()` | When to look for the hand: never a repeated time, at most 60 times a second, 30 when the view is slow |
| `VRE.fileStore()` | Large data files kept in the phone's own store after the first download |
| `VRE.recorder()` | Keeps what the hand finder saw during play (points, no picture), for tuning against a real hand |
| `VRE.head()`, `VRE.eyes()` | Which way the head is turned (with the rotation-lock handling and recenter), and drawing the two eyes |
| `VRE.host`, `VRE.homeStart()`, `VRE.exitTo()` | Running inside the VR Portal home screen: lent camera, sound, hand finder; starting at once; Exit going back |
| `VRE.sound()` | Tones and noise, placed left or right |

Still in each game, not yet shared: the hand-in-the-room aiming, the thumb trigger, the start
and stop of a round, the page's own look, and each game's rules.

## v2: the spatial home

`v2/vr-engine.js` (2.43.0) adds look-and-pinch, floating windows, a home screen of icons and a see-through mode, at
phone-in-a-Cardboard quality. **Open it: [home.html](https://tbirdpower3000.github.io/VR-Portal/home.html).**
It is v1 (1.7.3) plus the parts below, so everything above is in it. The games still load v1. v2 has been tried on a
phone where a note below says so, from the first on 28 Nov 2026 (2.1.0). The notes run through the current version,
2.26.0 (29 Nov 2026). Reading a playlist, which 2.26.0 adds, is unproved on the phone. The checks still run in a desktop browser with a made-up camera and hand.

| Part | What it does | Try it |
|---|---|---|
| `VRE.head()` | Head tracking, the rotation-lock handling and recenter, taken out of Skeet VR by slicing its own text | [v2-head](https://tbirdpower3000.github.io/VR-Portal/examples/v2-head.html) |
| `VRE.pointer()`, `VRE.pinch()`, `VRE.angle()` | A ring where you aim; what it rests on lights up; a pinch picks it (locked when the pinch begins), pinch and turn drags, pinch and hold is "more" or, on empty space, recenter. No hand for 3 s: resting the ring for 1 s picks. The viewer's button picks too | [v2-pointer](https://tbirdpower3000.github.io/VR-Portal/examples/v2-pointer.html): nine discs from 1.5 to 8 degrees, with hits and misses counted per size |
| `VRE.windows()` | Frosted panels 1.5 m away with a bar (move), a dot (close) and a corner (size); buttons and sliders inside; at most four; where each was left is remembered | [v2-windows](https://tbirdpower3000.github.io/VR-Portal/examples/v2-windows.html) |
| `VRE.home()`, `VRE.readApps()` | Round icons from [`apps.json`](apps.json); a game opens as its own page with `?from=home`, a window app opens a window. A wrong entry is left out with a warning | [home](https://tbirdpower3000.github.io/VR-Portal/home.html) |
| `VRE.passthrough()`, `VRE.skyTexture()` | Your room through the rear camera behind everything, with a dial: room, room dimmed, or a sky in its place. The picture is the same video the hand finder reads; it is not opened twice | Surroundings, on the home screen |
| `VRE.sound()` | Sounds can be given a place in the room (HRTF), and stay there as the head turns | window sounds |
| `VRE.shell()` | Sets all of it up and runs it each picture in the right order, so a page is a few lines | every v2 page |

**2.1.0 (28 Nov 2026), from the first try on the phone.** The thin line between the two eyes now turns with the view: with rotation lock on it ran across both eyes, where it was no help in lining the phone up with the lenses. The home screen's round icons became tiles (a sign, a name, a line saying what it is), and a game's tile now opens a card with **Open** and **Not now**; before, picking an icon left for the game's page at once. A web page cannot be drawn inside the 3D view (a browser will not paint one page into another's picture), so opening a game still means going to its page; the game shows a link back.

**2.2.0 (28 Nov 2026): words that can be read.** Text in the viewer was hard to read. Words are now sized by angle like targets: text to be read is 1.75 degrees tall or more (46 pixels on a window), a name or a button's word 1.5 or more. Windows have a darker backing so white words stand clear of the room behind; tiles carry only a sign and a name, in large letters, and the line about an app moved to its card; pictures of words are kept sharp at a slant (anisotropic filtering). `wins.text()` wraps words to a window at the readable size. Skeet VR (v0.22) and Fruit Slicer VR (v0.17), opened from a card, now start in VR at once, with one press of the viewer's button only if the phone wants to be asked about motion again.

**2.3.0 and v1 1.6.0 (28 Nov 2026): games run inside the home screen.** Going into a game used to be a change of page: the view dropped out, and the phone could ask again about motion and the camera. Now a game of this site that says it can (`"inside": true` in `apps.json`) is run in a frame over the whole screen, in the same page. The home screen leaves it one note, `VRE_HOST`: its open camera, its sound, and two calls, "I am running" and "back". The game finds the note as `VRE.host` (new in engine 1.6.0, so the games did not have to move to v2): it takes the camera as it is and never asks for it, uses the home's sound, which is already awake, and is passed the motion sensors. The home keeps drawing, with "Opening…", until the game says it is running, then goes quiet; the game's Exit brings it back. One level only: a hosted page does not host another. Skeet VR v0.23 and Fruit Slicer VR v0.18 do this. Opened on their own pages they are unchanged.

**2.4.0 (28 Nov 2026): the words, again, with the sums done.** After 2.2.0 the text was "still unreadable" on the phone. The cause was not only size. The engine drew at 2 pixels for each point of the screen at most, and dropped towards 1 whenever pictures ran late; through a Cardboard that is 8 pixels to a degree at best and 4 at worst, so 1.75 degree words were 7 to 14 pixels tall. The home screen is now drawn at the screen's full 3 pixels a point (12 to a degree) and never under 2.5; words are 2.3 degrees tall (60 pixels on a window, about 28 on the screen); tiles are larger, three to a row, with names over 2 degrees tall. The Status window shows the sharpness in use. The games still draw at 2 and under, as before.

**2.4.1 and v1 1.6.1 (28 Nov 2026): the hand finder is lent too.** First try on the phone of a game inside the home screen: Fruit Slicer ran, with the home's camera picture, but never saw the hand. It was making a second hand finder of its own. Now the home's finder, already loaded and already working on that picture, is lent with the camera (`VRE.hands` hands it over where there is a host). One finder for everything: quicker into the game, less memory, and no second one to go wrong.

**2.5.0 and v1 1.6.2 (28 Nov 2026): a dev view, a report, and one camera picture.**
- **Dev view** (a tick box on the start page, and a tile in the room): a small panel in each eye with the camera's picture, the hand's 21 points drawn on it, the part of the picture being searched, and the figures: hand seen or not, looks a second, how often found, how long a look takes, the pinch. It lies over everything, a game running inside the home included.
- **Report**: after Exit the start page lists what happened (engine, pictures a second and how many came late, sharpness, camera, hand finder and how often it found a hand, picks, each game run inside and how it went, errors), with a Copy button.
- **One camera picture.** Inside the home, both games still asked the player to hold a hand out, even with the hand in view, after the hand finder was lent. A game now uses the home's own video element too; before, it showed the lent camera in a second element inside the frame, and the likeliest cause is that this second picture did not keep moving on the phone, so the game never looked again. Not confirmed: the dev view is how to find out.

**2.6.0 (28 Nov 2026): the way home from inside a game.** Hand tracking inside the games works on the phone (confirmed after 2.5.0). But once a round ended there was no way back to the home screen without taking the viewer off. Now, in any game run inside the home and at any moment: **look down at your feet for a second and a half, or hold the viewer's button for as long**, and you are home. A card in each eye says so for five seconds when a game starts, and shows "Going home…" with a filling bar while you do either; looking up or letting go cancels it. It is done by the home screen, not by the games, so every game gets it and none had to change.

**2.7.2 and v1 1.7.1 (28 Nov 2026): leaving a game no longer switches the camera off.** Confirmed on the phone: the way home works. But back at the home screen the camera was off and the phone asked for it again. Each game stops its camera when its page goes out of sight, and being taken away by the home is going out of sight; the camera it stopped was the home's. Now what a game is handed as "the camera" is a stand-in that cannot be switched off, the home puts its picture back as it was when a game leaves, and it watches its camera at all times: ended, or quiet for four seconds, and it is opened again without a word. The games (Skeet v0.26, Fruit Slicer v0.21) also no longer try. A new skill, `camera-handoff-bot`, holds the rules for lending a camera and what the web says about iPhone Safari on the subject.

**2.8.0 (28 Nov 2026): from the first report off the phone.** The report said: inside the games the hand is found 68 to 92% of the time and nothing is asked twice; the camera is the ultra-wide at 60 pictures a second; but the home screen itself draws only 41 pictures a second, 97% of them late, and almost never sees a hand (1%). Two loads are cut: the room's picture is sent to the graphics chip 30 times a second where it was 60, and while no hand is in sight it is looked for 15 times a second where it was 30. The report now says how long a picture takes with and without a look for the hand in it, which tells the two costs apart, and each visit's figures are kept on the phone. The start page no longer says the hand can stay low: the camera looks forward, and a hand by the waist is out of its sight.

**2.9.0 (28 Nov 2026): the tiles can be moved.** Pinch a tile and turn your head, and it is carried under the ring; let go and it settles into the nearest place on the grid, swapping with the tile that was there. A pinch without a turn of the head still opens it. The order is kept on the phone (`VRE.home({ movable: true, key })`); a link on the start page puts it back.

**2.10.0 (28 Nov 2026): a tile to switch hand control off at home.** With it off the hand is not looked for on the home screen (the picture gets all its time), and things are picked with the viewer's button or by resting the ring. The hand finder stays loaded, so a game opened from home still gets it. The choice is remembered.

**28 Nov 2026: the Planetary Atlas opens inside the home screen too** (atlas v15mk2.68): straight into VR, on the home's camera, picture and hand finder, with Exit VR, looking down or holding the button to come back. While it is borrowed the home's finder sees one hand, so the atlas's two-hand zoom is not available there.

**2.16.1 (28 Nov 2026): no camera, and no word of why.** Screenshots from the phone showed the home saying it had no camera, and a game then asking for the camera itself. The home's camera had not been opened at Start. The camera box on the start page is now ticked afresh every time the page is shown (a browser restores an unticked box through every reload); when there is no camera the room says so and why (the box, or the phone's own word for the failure), and the report carries the same.

<!-- CODELAB-SKY: the Sky viewer's entry (Code Lab, Grok Bot) -->
<!-- CODELAB-SKY: Sky v0.3.0's entry (Code Lab, Grok Bot) -->
**Sky v0.3.0 (29 Nov 2026, by Code Lab): nearer a photograph.** Asked: "can we try to make it more photo realistic". The Milky Way from ESO/S. Brunier's panorama eso0932a (CC BY 4.0; reprojected to the stars' frame, its own stars taken out), a glow round the bright stars, twinkling low down only, the air dimming stars near the horizon, a night sky the green-grey of airglow and twilight from the Sun's true height, the Moon as a sphere with NASA's LROC colour map lit at its true phase, planets by magnitude with measured colours. `?q=low` for a slow phone. Pictures chosen by the science check and named in `apps/sky/data/assets.json`. Engine untouched. Not tried on a phone.

**Sky v0.2.0 (29 Nov 2026, by Code Lab): see through the earth.** Asked: "can we make it a few 3-d veiw and see through the earth" (a full 3-D view). The Sky now draws the whole sphere, below the horizon too, through a see-through ground with a clear horizon ring, ticks and N, E, S, W; a **Ground** button near the bottom of the sky (head and pinch, or the viewer's button; G on a computer; `?ground=solid|clear`) makes it solid again, and the choice is kept. The Sky's own way home is **Home, straight down: pinch, or keep looking 2.5 s**, and holding the button still works. Inside the home (engine 2.38.0 on), the Sky calls `VRE_HOST.lookDown(false)`, so looking at your feet no longer goes home from it; in a home without that hook the look-down way out (48 degrees, 1.5 s) still applies, and the Sky then says "Looking at your feet / goes home" near the bottom and puts its Ground buttons at 40 degrees down, above that line. No engine file is changed. Also: the Moon's phase, star colour past B−V 1.8, and every way out of the Sky takes its listeners off the home's window. Checked in the desktop rig only; not tried on a phone.

**29 Nov 2026: a Sky viewer (new app, [`apps/sky/`](apps/sky/), v0.1.2, by Code Lab).** A new tile, **Sky**: the real sky round your head from where you are (New York City when the place is not known), 9,096 stars of the Yale Bright Star Catalogue coloured by their temperature, the 88 constellations with lines and names, and the Sun, Moon and planets from Astronomy Engine. A quick pinch shows or hides the constellations; pinch and move the hand sideways runs time on or back; the viewer's button lines the sky up with the compass (twice: back to now). It runs inside the home, on engine v1, the same way as the games. The first app kept in this repo under `apps/`, and the first to follow [STANDARD.md](STANDARD.md) and [AGENTS.md](AGENTS.md): who wrote each file, a `provenance.json` of every file's fingerprint, and the way an app plugs in. Checked in the desktop rig only (headless Chromium, a made-up camera, the stand-in hand): it opens from its tile inside the home and Exit brings the tiles back. Not yet tried on a phone.

**29 Nov 2026: Room measure (home page).** A tile that measures the room from where its walls meet the floor. Aim the ring at the foot of a corner and pinch: the motion sensors say how far below level you are looking, and with your eye height that gives the distance (height over the tangent of the angle). Two corners give the wall between them; three or more a floor plan and its area. Each mark stands in the room as a gold post, which should sit on the real corner. Eye height is set with two buttons (1.2 m to begin with, for sitting) and moves every mark in proportion.

**29 Nov 2026: older versions kept on the site.** Three earlier versions of the home screen are kept whole under `older/` (their page, their app list, their engine), and the start page links to them with plain links: 2.29.0 (before Settings and the light ranger), 2.25.0 (video confirmed on the phone), 2.16.1 (camera confirmed on the phone). If the current version will not start, one of those is a tap away. `node scripts/keep-version.cjs <git ref> "<note>"` keeps another and drops the oldest.

**29 Nov 2026: Settings, and a light ranger (home page).** The wall of tiles is now nine things to do. Hand control, Dev view, Front camera, Status and About, which were tiles of their own, are buttons in a **Settings** window. New tile **Light ranger**: the torch is pulsed slowly and the middle of the camera's picture measured with it on and off; the difference is the torch's own light coming back, which thins with the square of the distance. Told once that a wall is one metre off, it reads other distances from that (a quarter of the light, two metres). It cannot time the light (a camera is millions of times too slow), it is fooled by dark and pale things, and it works only where the browser lets a page switch the torch.

**2.43.0 (30 Nov 2026): the design pass, part two: tiles in groups, Settings as switches.** *Groups.* The home's tiles are set out in three groups, each in a row of its own under a small heading: **Games** (Skeet, Fruit Slicer, Atlas, Sky), **Tools** (Video, Paint, Room measure, Objects) and **Home** (Surroundings, Recenter, Settings). A tile's group is the one it names in `apps.json` (`"group"`), or by its kind: a page goes with the games, a window with the tools. Tiles are still moved about by pinch and turn of the head, within their own group. With four to a row no tile is straight ahead at Start, so the ring begins on nothing. `VRE.home({ groups })`; without it the tiles fill one grid as before. *Switches.* Settings is no longer eleven like buttons that spell out "on" and "off": it is eight switches, each showing its state by where its knob is and by its colour, and three plain buttons, under three headings (Controls; Things to try; Look and about). A window's spot with `toggle` is drawn as a switch.

**2.42.1 (30 Nov 2026): the Light ranger is removed**, at the owner's word. Its tile, its window, its torch pulsing, its line in the report, its checks and its icon are all taken out; eleven tiles remain. (Room measure, which finds distance from the floor and your eye height, stays.)

**2.42.0 (30 Nov 2026): a sixth style, Studio: the design pass by the book.** Asked how the graphic design could be better, the home was held against the usual rules (one order of importance; a type scale; consistency; a limited palette; white space) and the looks-only answers were built as one more entry on the Style button. *One family of icons* (`VRE.icons`, its own part: thirteen line drawings in the same line, weight and roundness) in place of emoji from mixed families, drawn large so the sign leads. *One size and one weight for every name*, never shrunk: long names are shortened (Skeet, Fruit Slicer, Atlas, Measure, Ranger). *One palette*: each app keeps its hue, brought to the same strength and lightness. *More air*: a quiet neutral ground set further in from the tile's edge. *Gold means one thing*: the tile you are aiming at. An app with no drawing of ours keeps its own sign. Glass is still the style to begin with.

**2.41.0 (29 Nov 2026): styles.** The look of the tiles and windows now comes from one place, `VRE.styles` (its own part, `v2/src/parts/13-styles.js`), and there are five to choose between with the **Style** button in Settings; each press is the next, and the choice is kept. *Glass*: the tinted, see-through look, as before, and the one to begin with. *Paper*: light, solid cards with dark words: easy to read in a bright room. *Neon*: near black, each tile edged and lit in its own app's colour. *Colour*: each tile filled with its app's colour. *Plain*: flat, solid, square-ish, nothing see-through: the cheapest to draw and the highest contrast. Windows keep a dark ground and light words in every style (what apps draw inside them is drawn light); their tint, rim, corners and button colours follow the style. `VRE.setStyle(name)`, then `home.restyle()` and `windows.restyle()`. To add a look, add an entry to `VRE.styles`.

**2.40.0 (29 Nov 2026): window handles that say what they are; a brush on the finger as seen.** (1) The owner had not found how to move, size or close a window by pinching. The three handles under a window are larger and plainer (a cross, a long bar, a two-way arrow), and while the ring rests on one, two lines appear beneath: *Move* / pinch, turn your head, let go; *Close* / pinch; *Size* / pinch, turn your head, let go. (2) *Finger brush* (a thing to try, in Settings, off to begin with): in Paint's hand brushes the brush is where the finger is seen to be on the sheet. The fingertip's place in the camera's picture is a direction from the head, by the picture's view across; that line of sight is followed to the sheet. The room is drawn by the same directions and the lenses bend both alike, so the dot sits on the finger. It moves the brush further for the same hand movement than the spread way does (the sheet takes up under half the picture's width), which is why it is a choice.

**1.16.0 and 2.39.0 (29 Nov 2026): from the phone: both blades at once inside the home, and a calmer hand brush.** The owner, on the phone: both hands paint at the same time; in Fruit Slicer both hands slice "but I can't have them up at the same time"; and the hand brush is "too jumpy or too big". (1) A game run inside the home that asked its own finder for two hands was lent the home's one-hand finder all the same, so it never had both hands in one look. `VRE.hands({ count: 2 })` inside the home is now lent the two-hand finder, which also carries `pick` and `count` as a page's own does. A page that asks for one hand is lent what it always was. (2) Paint's hand brushes: the middle 85 hundredths of the camera's picture is now the whole sheet (it was 60, so the same hand movement moves the brush three tenths less), and each sighting of the hand is cleaned by `VRE.steady` before it is used, heavy while the hand is slow and light while it is fast.

**2.38.0 (29 Nov 2026): `VRE_HOST.lookDown(on)`, asked for by Code Lab for the Sky viewer.** Every page run inside the home could be left by looking at your feet for a second and a half. In the Sky viewer, looking down is looking at the lower sky, so the home took you away mid-use. A page run inside the home may now call `VRE.host.lookDown(false)`: looking down no longer goes home from it, holding the button still does, and the card says "To go home: hold the button". `lookDown(true)` puts it back; `lookDown()` changes nothing; each answers with what is in force. It belongs to that one running of that one page: the next page begins with it on, and a page that has gone cannot change it for the one now running. Nothing in v1 changed, and pages that do not ask are as they were.

**29 Nov 2026: a product engineer bot** (`.claude/skills/product-engineer-bot/`): decides what to build next and how small, ships it as a thing to try behind a button, and reads the phone's report to keep, tune or remove it. Listed in the dispatcher.

**29 Nov 2026: v2's source in modules (no change to what runs).** The one 1,700-line file of what only v2 has is now twelve, one part each, in `v2/src/parts/`: sizes, pinch, pointer, windows, apps, home, sky, passthrough, floor, shell, paint, video. The build joins them in the order of their names and gives the same `v2/vr-engine.js`, byte for byte; it also reads each part by itself and names the file with a slip in it. New parts are new files.

**1.15.0 and 2.37.0 (29 Nov 2026): Paint, a brush for each hand.** The Brush button on the sheet now goes head, hand, both. With *both*, each hand is a brush of its own: a gold dot for the right hand, a blue one for the left, and each draws while its own fingers are pinched, so two lines can be drawn at once. `VRE.handCursors` says which hand is which (and now also which of the hands it was given each cursor is, `i`, so a page can read the rest of that hand's points); the shell hands on every hand of a look (`hand.all`, `hand.worlds`). While each hand is a brush, the home's Two hands orders stand aside: a left pinch there is a line, not "back". Head and hand brushes are as they were.

**1.14.0 and 2.36.0 (29 Nov 2026): `VRE.handCursors`, a cursor for each hand, for the apps where the hands do the pointing.** Two ways of using the hands now sit side by side, and each app takes the one that suits it. The home's way is unchanged: the head aims and a hand gives the order (with Two hands on, each hand its own order). `VRE.handCursors` is the other: give it every hand a look found, and it keeps two cursors, L and R, each a place in the camera's picture with its speed, and says which hand is which from look to look, by where they were (so they do not swap when they cross) and, for a hand with no history, by its side of the picture. Fruit Slicer VR v0.23 is the first to use it: a blade for each hand. Nothing changes for an app that does not ask.

**2.35.0 (29 Nov 2026): two hands, each with its own order (a thing to try: Two hands, in Settings; off until switched on).** The head still does all the aiming. With both hands in the camera's view, the one on the right picks, as a single hand does. The left one's pinch, made and let go, goes back: it closes the video, else the window last used. Both pinched at once is a stretch: pulled apart, the video screen (or the window the ring is on) grows; brought together, it shrinks. A stretch takes the pinch away from the ring, so it neither picks nor drags, and the picking hand must open before it picks again. A second hand that leaves the view while pinched gives no order. Shell options `twoHands`, `onSecond`, `onStretch`; `pointer.cancel()`; `windows.place` and `windows.save`. Not with the front camera.

**1.13.0 and 2.34.0 (29 Nov 2026): hand shapes as orders (a thing to try: Gestures, in Settings; off until switched on).** `hands.setGestures(true)` changes the hand finder for Google's gesture recogniser, which is the same finder with a reader of hand shapes after it: the hand's points come out as before, from one look, and each hand also gets a name (open palm, fist, pointing up, thumbs up, thumbs down, victory, I-love-you). `setGestures(false)` puts the plain finder back; a page that never asks sees no change. `VRE.gestureHold` makes a shape an order only when it has been held 0.6 s, gives it once, and wants it let go for a quarter of a second before it can be given again. In the home: thumbs up picks what the ring is on; an open palm pauses or plays the video, or with none goes home; thumbs down closes the video or the window last used; two fingers sets straight ahead. A note says what was seen and done. If the recogniser cannot be made, the plain finder carries on and the report says why.

**1.12.0 and 2.33.0 (29 Nov 2026): `VRE.things`, telling the objects in the room apart.** In both engines, so the games can use it. The phone's own recogniser (Google's object detector, from the library that finds the hand; nothing is sent anywhere) names about eighty everyday things in the camera's picture. From each one's place in the picture, the camera's view across and the way the head is turned, it gets a direction in the room, and the directions are remembered on the phone: `things.where('tv')`, `things.all()`, and `VRE.things.saved()` for a game that only wants to read the map. It is not left running, as each look holds the picture up: `things.scan(ms)` looks every 400 ms for a while and stops by itself. The home has an **Objects** tile: Scan the room (20 seconds, turning round), a label floating at each thing found, Forget. It gives directions, not distances. Placing windows and the video screen by what is found, and the games' use of it, come next.

**2.32.0 (29 Nov 2026): depth, two things to try (both off until switched on in Settings).** *Floor lines* (`VRE.floor`): lines of equal distance drawn on the floor, your eye height below you. With a room measured in Room measure they are its walls, in gold, and a line every half metre in from the walls, like the contours of a map; with none, rings every half metre out from where you stand. They are not drawn in the black surrounding. *Depth*: windows float at 1.25 m, a quarter of a metre nearer than the tiles, made smaller in step so they look the same size (`windows.near`); the tile aimed at comes 7 cm towards you and no longer grows (`home.setLift`). The video screen was already at 2.2 m. The report says which are on.

**2.31.0 (29 Nov 2026): the look, first pass.** After reading Apple's guidance for its headset and Google's for its glasses. Tiles and windows are tinted glass: see-through, lit from above, with a light rim, round corners and a soft shadow (the room is not blurred behind them: too dear on a phone). The tile you aim at wears a lit outline and grows by 3%, where it used to jump by 8%. A name is set in a size that fits and is never squeezed sideways. A window comes in over a fifth of a second. Nothing about where things are, how big a target is, or how they are picked has changed.

**2.30.1 (29 Nov 2026): the video screen at the edge of the view.** The phone: with Sharpen on, turning the head so the video slides towards the edge of the view makes everything slow, and it stays slow while the screen is there. Three changes. The sharpening now rests while the screen is away from the middle of the view (beyond 23 degrees; back within 18, after four tenths of a second) and returns when the video is looked at again. The player is marked as something that moves, so the browser keeps its picture and moves that, not redraws it. A screen at the limit of the view (45 degrees) is no longer switched on and off at every picture: once gone it comes back at 43. The report says how often the sharpening rested. Not measured: the test rig draws too slowly to tell these cases apart, so only the phone can say whether it is smoother.

**1.11.0 and 2.30.0 (29 Nov 2026): `VRE.orient`, the atlas's reading of the phone's turning, in the engine.** Stage 3 of the atlas onto this engine. `VRE.orient({ onTurn, touch })` turns the motion sensors' answer into a quaternion and tells a phone lying on its side under rotation lock, as the atlas's own text did, with one gain: the page's shape is measured, not taken from the browser's word. For a page that uses the answer its own way (the atlas walks round a world with it); `VRE.head` is unchanged.

**1.10.0 and 2.29.0 (29 Nov 2026): `VRE.handRig`, the atlas's camera, hand finder and their keeping going, in the engine.** Stage 2 of the atlas onto this engine, by the owner's rule for it: the atlas keeps its own functions, and they are ported here as they stand. `handRig.openCamera()`, `handRig.finder(MP, hands)` and `handRig.keeper({ hand, makeFinder, stop, start })`, word for word from the atlas. (Its `steady` and `glide` were already here, the same to the letter.) Nothing that existed changes.

**1.9.0 and 2.28.0 (29 Nov 2026): `VRE.lensKit`, the atlas's lens fitting, in the engine.** The first of three stages of moving the Planetary Atlas's VR onto this engine. The atlas drew its two eyes through the lens with its own copy of the fitting, in a form the games' `VRE.lens` could not serve: several drawing surfaces (a globe's, the map's), a scene, camera and eye distance given at every picture, and sharpness stepped by the size of the off-screen picture. That form is now here, word for word from the atlas, as `VRE.lensKit({ size, onPace })` with `render(renderer, scene, camera, halfEyeDistance)`. Nothing that existed changes.

**2.27.0 and 1.8.0 (29 Nov 2026): one engine, kept in one place.** v2 held a whole copy of v1 inside it, kept in step by hand; a fix to a shared part had to be made twice, and nothing checked that it was. Now the shared parts live only in `v1/vr-engine.js`, the parts only v2 has in `v2/src/spatial.js`, and `node scripts/build-v2.cjs` joins them into `v2/vr-engine.js`, the file pages load, which is no longer edited by hand. GitHub's run fails if that file is not what its sources make. v1 gained the options v2 had added to shared parts (sharper drawing on request, two hands, where a direction lands through the lens, sounds placed in the room); each does nothing unless asked for, so the games behave as before. Three lines where v2 really differs (Recenter while dragging to look) now ask `VRE.v2`.

**2.26.0 (29 Nov 2026): playlists on the wall.** A pasted playlist link now fills the wall with the playlist's videos, in its own order (up to 200): a small player is made out of sight with the list cued, asked what is in it, and thrown away, so no key is needed. Their names appear as each is played. And a card picked on the wall plays that one video: before, the pasted playlist was still handed to YouTube, which started wherever it had last got to ("a later video").

**29 Nov 2026: a Low Power Mode warning (home page).** The start page listens to the beat of its own pictures for a second and a half; a steady 30 a second with none sooner is what an iPhone in Low Power Mode gives, and a gold warning then says to switch it off, and where. The same is said in the room a few seconds after Start.

**2.25.0 (29 Nov 2026): the two eyes of the video: nothing is paused, nothing is left waiting.** On the phone (Low Power Mode, after an advert) the left eye sat on a still picture, the right was blank, and no button helped: the logic that paused one eye to wait for the other had stuck. That logic is gone. An eye that is not playing is shown for up to 20 seconds, with the playing eye hidden (it is most likely an advert); after that it is taken to be stuck and the playing eye is shown instead. Nothing is paused. Play clears everything and asks both eyes to play. Opening a video in Low Power Mode says so, since an iPhone in that mode will not start a video by itself.

**2.24.0 (29 Nov 2026): Paint.** A Paint tile opens a white sheet in the room with a strip of tools along its foot: eight colours, three brush widths, Eraser, Undo, Clear, and a switch for what the brush is. **Brush: head**: the ring is the brush tip; pinch and turn your head, with no arm travel. **Brush: hand**: the pinching fingers are the brush, the middle of the camera's picture spread over the whole sheet, a gold dot showing where it is. A pinch puts the brush down, opening the fingers lifts it. The drawing lasts while the page is open. It is `VRE.paint()` in the engine.

**2.23.0 (29 Nov 2026): a wall of videos.** The Video tile now opens a wall: three shelves (Up next, Watch again, Following), six cards to a page, each a video's picture, name and maker. Pinch a card and it plays on the screen in the room; Close on the screen comes back to the wall. The shelves are the video profile: with no YouTube key, what has been watched and any links added to the profile file; with a key, the followed makers' newest and videos like them. A window may now draw at fewer points to the metre (`px`), which is how the wall's words are made large enough to read, and a part of a window may paint itself (`paint`).

**2.22.0 (29 Nov 2026): after the QC bot's review.** Resting the ring now picks a thing only if the ring *crossed onto* it while it was already in view; how fast the head was turning no longer comes into it. When the view jumps of itself (the room first appearing, straight ahead set again, a game handing back) nothing can be armed for a moment. That closes three ways a tile could still launch itself, and lets a slow, careful approach pick. In the two-eye video: a wait that is given up now really lets the held eye go; the eye being waited for is asked to play every two seconds; closing the video ends any hold; and the eyes are not jumped back together when a speed step will do.

**2.21.2 (29 Nov 2026): nothing launches itself; the video opens in front of you.** With no hand in sight, resting the ring on a thing picks it. But the tile straight ahead when the room first shows was under a ring that had never moved, and it launched itself a second later, every time; when that tile was the video screen, the home's tiles stepped aside and the video opened where its window had last been left, which on the phone was far below the view. Now a rest picks only a thing the ring was brought to (two degrees of turn in the moment before); the video always opens with its middle where you are looking; and Recenter brings it back in front.

**2.21.1 (29 Nov 2026): loading is not an advert.** Winding the video, or putting the eyes back in step, sets a player loading for a moment. 2.20.2 took that for an advert after one second, held the other eye, and on rejoining set that one loading in turn. An eye that is only loading now has two and a half seconds, and nothing is judged for three seconds after a rejoining.

**2.21.0 (29 Nov 2026): Edge, for the black strip down the video's left.** A new screenshot still showed a strip about 30 of the player's points wide after the phone's margin was taken off. The page cannot look inside YouTube's frame to measure it, so the video window gains an Edge button: each pinch slides the picture 10 more points off the left (up to 90, then back to none), kept for each picture size. It starts at 30 at high, the figure measured.

**2.20.2 (29 Nov 2026): buttons that go sooner and do not cling; a second sign of an advert.** The video's buttons now fade two seconds after last use (it was four), over a second and a half, and looking at the lower part of the picture no longer keeps them awake: only the window's own patch of the view counts as being on them. An advert in one eye is now also told by a clock that stands still while the other eye's runs, and is acted on after one second.

**2.20.1 (29 Nov 2026): the advert in one eye, second try.** A screenshot from the phone showed 2.19.0's test never firing: a player in an advert goes on reporting the video's own length. The sign used now is that it is not *playing* while the other is. After a second and a half of that, the playing eye is held and blanked, the advert stays in view in its own eye, and both go on together when it ends.

**2.20.0 (28 Nov 2026): a finer picture on the video screen.** YouTube chooses how fine a picture to send from the size of the player it is given, so the players are now larger in their own points and drawn smaller: the same size in the room, more detail. A **Picture** button steps standard (480 by 270, as before), high (854 by 480, the new default) and top (1280 by 720); the video starts again where it was. A **Sharpen** button runs a small sharpening filter over each player as the browser draws it, the nearest a page can come to a game upscaler's sharpening pass (the video's own pixels cannot be read, so nothing can be rebuilt from them). Off to begin with.

**2.19.0 (28 Nov 2026): the same picture in both eyes.** The two eyes have a player each, and YouTube gave one an advert while the other played the video. The players are now checked four times a second: if they report different lengths, one is in an advert; the eye on the video is held and blanked while the advert plays out in the other, and both then carry on from the same moment. A small drift between them is closed by running the silent eye a touch fast or slow, with no jump; only a large one is jumped. The report counts both.

**2.18.0 (28 Nov 2026): the video's buttons fade away when left alone.** With the video playing, four seconds after the ring was last near the buttons or a pinch was last made, the window of buttons (and the home page's Home button) fades out over two or three seconds and cannot be picked while gone. Look at where the buttons were, or pinch, and they are back at once. While the video is paused they stay.

**2.17.1 (28 Nov 2026): the black strip down the left of the video.** Screenshots from the phone showed a black strip on the left of the video in both eyes, the picture pushed right and cut off. Its width is the iPhone's side margin for the camera island (59 points), which YouTube's player leaves empty inside its own frame. Each player's frame is now made that much wider and slid that much left, so the strip falls outside the screen's edge.

**2.17.0 (28 Nov 2026): the video screen moves into the engine; an all-black room.** The video screen, the profile and the choosing of what plays next (some 280 lines) leave `home.html` for `VRE.video()` in the engine, unchanged in what they do; the home page gives it only its own Room choices. New: `passthrough.dark(true)` shows neither the room nor the sky, for watching with nothing else in sight. It is a fourth step of the Room button (your room, dimmed, sky, black) and a Black button in the Surroundings window, and is remembered.

**28 Nov 2026: winding through a video by pinching (home page).** A bar along the top of the video's window shows how far through the video is ("1:23 of 4:40"). Pinch on it and turn your head left or right to wind back or on; let go to stay there.

**28 Nov 2026: a Room button at the video screen (home page).** The video's window has a Room button that steps the surroundings: your own room, your room dimmed, the dusk sky.

**28 Nov 2026: a larger video screen, and buttons that keep out of the way (home page).** The screen is 58 degrees across to begin with (it was 48), with sizes of 46, 58 and 70 to choose from. The window of buttons under it is drawn at two fifths of its size while the ring is away from it and grows to full size as the ring comes within 13 degrees; it grows downwards, so the screen does not move.

**28 Nov 2026: a video profile, kept as a text file; the video screen plays on from it.** Everything watched on the video screen goes into a profile on the phone: the video, its name, who made it, whether it was watched through, and points for channels and for words in titles. The start page saves it as a plain text file (`vr-portal-video-profile.txt`) that can be read, edited and loaded back; YouTube links added at its end are lined up to play. When a video ends, the next is chosen from the profile by the rule below. This works with no key; with a YouTube key the profile is also fed with the creator's newest uploads and videos like them.

**The choosing rule, and what a key adds.** With a YouTube key pasted on the start page (the owner's own; it stays on the phone), opening a video follows its creator, lines up that creator's newest uploads and a handful of videos like it from other channels, and plays the next one when a video ends. Each unseen video is scored: 2 for a followed channel, plus what has been learned about the channel and about the words of its title, plus up to 1 for being new; the best plays, and one time in seven the second or third best. It learns from what is done: watched to the end +1, left early -1, **More like this** +2 and follows the channel, **Less like this** -3 and unfollows. A channel not yet followed that holds attention for 45 seconds is offered once. Without a key, nothing changes. The YouTube VR link-out tile is removed.

**28 Nov 2026: more to do at the video screen without leaving the viewer (home page).** Paste a playlist link once and Next and Previous work in the viewer; On 10 s beside Back 10 s; a Size button (small, medium, large, remembered); the film's name under the buttons. Choosing any video by searching, from inside the viewer, is not done: YouTube gives search only through a key tied to an account.

**2.16.0 (28 Nov 2026): a video screen in the room.** (Went live as a trial at 73%; the owner tried it on the phone and liked it, so it stays. The YouTube VR link-out tile is kept beside it.) A Video tile shows a YouTube video on a screen that stays put in the room, above a small window of buttons (Play, Sound, Back 10 s, Close); move the window and the screen goes with it. A page may not draw another site's video into its own 3D picture, so it is YouTube's own player, one for each eye, kept in step, each laid over the view where the lens will show it (`lens.place`, new: where a direction lands on the page for one eye). The link is pasted on the start page. Not done: 360 and VR videos. Not yet tried with the real YouTube (this workshop's network blocks it), so it waits for a phone trial.

**2.15.0 (28 Nov 2026): a tile that opens at once; YouTube in place of Hand training.** An entry in `apps.json` may say `"direct": true`: picking it opens the page straight away, with no card and Open button first. The Hand training tile is replaced by one that goes straight to YouTube. That leaves the home screen (YouTube is another site's page, or its own app, and is not drawn for the viewer's two lenses).

**2.14.2 and 1.7.3 (28 Nov 2026): the page is measured, not asked.** The owner added that the quarter-turned view is how the home loads when the phone is already on its side. So the browser was calling a sideways page upright, and the engine believed it. `VRE.pageSize()` now reads the size off an unseen box that fills the page, and the head part and the view's fitting use that. In both engines.

**2.14.1 and 1.7.2 (28 Nov 2026): a view left a quarter-turn round on a sideways page.** A screenshot from the phone showed the home's two eyes one above the other on a sideways screen: the view had been turned for an upright page (rotation lock), the page then went sideways, and nothing told the view to fit again. The head part now notices at its next sensor reading that the page's shape is not the one it fitted to, and has it fitted again. In both engines, so the games get it too.

**2.14.0 (28 Nov 2026): a held pinch rides through a brief loss of the hand.** One missed look used to end a drag and cancel a pick. A pinch that is being held now lasts through up to a fifth of a second without the hand (`VRE.pinch({ coast: 200 })`; 0 gives the old behaviour). From a look at how other VR kits handle tracking loss.

**28 Nov 2026: Get the newest version (home page).** A page saved to the phone's home screen has no reload button, and the phone keeps its own copies of the page and its parts. The start page now asks the site what it has, says whether a newer version is ready, and its button fetches the page, both engines, the app list and the games and atlas anew before loading again. The site itself can take up to ten minutes to hand out a new version after a change.

**2.13.0 (28 Nov 2026): how many hands are in view.** Every look for the hand, at home or for a game, now records whether it found none, one or two: `shell.hand.count` is the latest answer and `shell.hand.tally` the running count of each. The dev view shows it live and the home's report gives the shares.

**2.12.0 (28 Nov 2026): a front-camera switch, and signs of heat.** `shell.cameraFace(true)` closes the back camera and opens the one facing the player (`false` goes back; no argument says which is in use). It is a testing aid: prop the phone up, pick the new Front camera tile at home (the dev view comes on with it) and watch your own hand being found, with no viewer on. Seen from the front, left and right are swapped, and the dev view says so. Temperature: no browser tells a page how hot the phone is, and an iPhone tells it nothing at all, so the home's report now looks for the effect instead: whether a look for the hand, and a picture, take longer in the last third of a visit than in the first. Where a browser reports processor strain (not on an iPhone), the worst level seen is added.

**2.11.0 (28 Nov 2026): both hands at once.** The home screen's hand finder now finds two hands (`VRE.hands({ count: 2 })`). The ring follows one, and keeps to that one even when the finder lists them the other way round. A game is still lent a single hand, the same one from look to look; a borrower that can use two (the atlas, for its two-hand zoom) is lent both through `VRE.host.hands2`, and while it is, the search widens: the part of the picture being looked at is set to hold both hands, and every eighth look is at the whole picture so that a second hand can be noticed. Limit: through the widest lens a hand is small, and two hands far apart may not both be found.

**28 Nov 2026: the report can tell when the phone is holding the page back.** A second report off the phone showed 28 pictures a second at home, but a picture took the same 34 to 36 ms whether or not the hand was looked for in it, and 33 ms is exactly 30 a second. That is not a slow page; it is a limit. An iPhone in Low Power Mode holds every web page to 30 pictures a second (both screenshots from the phone show the yellow battery). The report now says so when it sees that pattern, and so does the start page after Exit.

**Adding an app** is a line in `apps.json`: `{ "name", "icon", "kind": "page", "url" }` for a game or page, or
`"kind": "window", "app"` for a window the home page provides.
<!-- CODELAB-SKY --> An app kept in this repo goes in `apps/<id>/` and follows [STANDARD.md](STANDARD.md) (example: `apps/sky/`).

**What v2 cannot do, by the nature of a phone in a browser.** No eye tracking: the middle of your view stands in for
where you look. No sense of where you stand: windows stay put as your head turns but cannot stay behind as you walk.
The room in see-through is one flat picture in both eyes, not 3D, and is shown a little larger than life so that it
fills the view (the Status window says by how much). Sizes are set by angle: nothing to pick is under 3 degrees across, and no word to be read under 2.3 degrees tall.

**Choices made where the brief asked** (say if you want them changed): the home screen starts with Skeet VR, Fruit
Slicer VR, the Planetary Atlas and (until 2.15.0) the hand-control training page; windows use the dark Atlas look; resting the ring
is allowed as a fallback when no hand is seen. Dragging follows your head, not your hand, so the arm never has to move.

## Using it

```html
<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>
<script src="https://tbirdpower3000.github.io/VR-Portal/v1/vr-engine.js"></script>
```

**Versions are folders.** A game loads one fixed version (`v1`). A change that could alter
how a game behaves goes into a new folder (`v2`), and each game is moved over when it has
been tried, so a mistake here cannot break every game at once. Small, safe fixes may go
into `v1` itself; they are listed below.

## Layout

- `README.md` — this file: what the repo is for, and the version list.
- `index.html` — the page that lists the games.
- `home.html` — the v2 home screen.
- `v1/vr-engine.js` — the engine the games load (1.7.3).
- `v2/vr-engine.js` — the spatial home (2.26.0).
- `apps.json` — the apps on the home screen.
- `cell.json` — what this repo is, what it uses, and the pattern it declares (version 1.7.3).
- `examples/` — live pages: `demo.html`, `v2-head.html`, `v2-pointer.html`, `v2-windows.html`.
- `tests/` — `engine.test.cjs`, `engine-v2.test.cjs`, `fixtures/hosted.html`, `hand-report.cjs`, `fake-hands-v2.mjs`.
- `.github/workflows/test.yml` — the Engine checks.
- `docs/notes.md` — the lab notebook.
- `CLAUDE.md` — the rules for working on these projects.
- `.claude/skills/` — the checklists for the bots.
- `.nojekyll` — an empty file, so GitHub Pages serves these files as they are.
- `LICENSE` — the Apache-2.0 licence.

## Checks

From this repo:

```bash
node tests/engine.test.cjs
node tests/engine-v2.test.cjs
```

The first opens `examples/demo.html` in a headless browser and checks the engine's rules and numbers. The second opens the v2 examples the same way, with a made-up camera and made-up motion.

GitHub's Engine checks (`.github/workflows/test.yml`) run both of those on every push and pull request. They then fetch Skeet VR and Fruit Slicer VR and play each against this copy of the engine, once by gaze and once by hand. Each game is run from its own folder, with this checkout beside it as `../vr-portal`, which is where the driver looks. The commands are:

```bash
node .claude/skills/run-skeet-game/driver.cjs --mode gaze
node .claude/skills/run-skeet-game/driver.cjs --mode hand --practice
node .claude/skills/run-vr-fruitslicer/driver.cjs --mode gaze
node .claude/skills/run-vr-fruitslicer/driver.cjs --mode hand
```

These checks cannot stand in for a phone: the camera, the real hand finder, the motion sensors and the lenses are not there.

## Versions

v1, which the games load, is **1.7.3**. v2 is **2.26.0**; what changed in it is the notes under "v2: the spatial home" above. Reading a playlist, which 2.26.0 adds, is unproved on the phone.

- **1.7.3** (28 Nov 2026): with v2 2.14.2, in both engines. The page is measured, not asked. The quarter-turned view is how the home loads when the phone is already on its side, so the browser was calling a sideways page upright and the engine believed it. `VRE.pageSize()` reads the size off an unseen box that fills the page, and the head part and the view's fitting use that.
- **1.7.2** (28 Nov 2026): with v2 2.14.1, in both engines, so the games get it too. A screenshot from the phone showed the home's two eyes one above the other on a sideways screen: the view had been turned for an upright page (rotation lock), the page then went sideways, and nothing told the view to fit again. The head part now notices at its next sensor reading that the page's shape is not the one it fitted to, and has it fitted again.
- **1.7.1** (28 Nov 2026): with v2 2.7.2. Leaving a game no longer switches the camera off. Confirmed on the phone: the way home works, but back at the home screen the camera was off and the phone asked for it again. Each game stops its camera when its page goes out of sight, and being taken away by the home is going out of sight; the camera it stopped was the home's. What a game is handed as the camera is a stand-in that cannot be switched off. The home puts its picture back as it was when a game leaves, and it watches its camera at all times: ended, or quiet for four seconds, and it is opened again without a word. Skeet v0.26 and Fruit Slicer v0.21 also no longer try.
- **1.7.0** (28 Nov 2026): **The games' shared code moved in.** Skeet VR and Fruit Slicer VR each carried the same text for the head (motion sensors, the rotation-lock quarter turn, dragging on a desktop, the viewer's button as a tap), for drawing the two eyes, and for starting when opened from the home screen. It is now here once: `VRE.head`, `VRE.eyes`, `VRE.homeStart`, `VRE.exitTo`. Each game is about 90 lines shorter (Skeet 1071 to about 1000 with its new reload bar, Fruit Slicer 728 to 637) and plays the same. Still each game's own: its start and stop, its page's look, its aim and its rules.
- **1.6.1, 1.6.2** (28 Nov 2026): inside the home screen a game is also lent the home's hand finder and its video element (see v2 below).
- **1.6.0** (28 Nov 2026): `VRE.host`: a game can run inside the VR Portal home screen. Where the home has left its note, `VRE.camera` takes the home's open camera and does not ask for one, and `VRE.sound` uses the home's sound. On a game's own page nothing changes. A small, listed addition to v1, so the games need not move to v2 for it.
- **1.5.0** (27 Nov 2026): Steady, continuous hand control, proved in the atlas and copied unchanged: `VRE.steady` (spike removal plus One Euro), `VRE.glide` (smooth, never-overshooting movement toward a target, for cursors and for anything the hand orders about) and `VRE.handGuard` (refuses a sighting that jumps or changes size too much, and a pinch seen only once). The idea: the hand tells the software what to do; it does not hold what it moves.
- **1.4.0** (27 Nov 2026): Two pieces proved in the atlas. `VRE.lookGate()` says when to look for the hand: never with a repeated time (MediaPipe refuses every picture after one), at most 60 times a second, and 30 while the view is running slow, so hand finding no longer takes the time the picture needs. `VRE.fileStore(name)` keeps large data files in the browser's Cache Storage after the first download, so they reopen at once, offline, and need not be held in memory.
- **1.3.0** (26 Nov 2026): `VRE.recorder()`, which keeps what the hand finder saw during play (the hand's 21 points, where the head pointed, named game moments; no picture) so tracking changes can be tried against a real hand. `tests/hand-report.cjs FILE` prints what a recording says: looks a second, how often the hand was lost, how much a still hand shakes, jumps, and the range of the thumb reading.
- **1.2.0** (26 Nov 2026): `VRE.Motion`, the Planetary Modeling Atlas's tracker for a moving hand, copied from the atlas unchanged: it leads a fast hand by up to 60 ms to cancel the camera's delay, stops leading when the hand brakes, and asks for more smoothing while a nearly still hand jitters.
- **1.1.0** (26 Nov 2026): a choice of camera lens for the player, `VRE.lensChoice()`: Auto, Fisheye (the widest) or Regular, kept for every game. `VRE.camera()` takes it as `lens`; a game that does not pass one behaves as before.
- **1.0.1** (26 Nov 2026): the widest camera is no longer given up for good after one failure to give a picture. It is tried again next time, given four seconds, and only left alone after failing twice running; a success wipes the slate.
- **1.0.0** (26 Nov 2026): first version, taken out of Skeet VR v0.13. Used by Skeet VR from v0.14 and Fruit Slicer VR from v0.13. Adds `VRE.mirror`
  (the two eyes written once) and `VRE.subdivide` (the hand search's parts from one rule).

## Credits and licence

Built with Claude by tbirdpower3000 and contributors. Hand tracking by Google MediaPipe
Tasks (Apache-2.0); 3D by three.js (MIT). Lens figures from Google's Cardboard viewer
profile. Code released under the Apache-2.0 licence (see `LICENSE`).
