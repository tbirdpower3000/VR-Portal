---
name: camera-handoff-bot
description: Run the camera hand-off bot: makes sure the camera (and with it the hand finder, sound and motion) passes cleanly from the VR Portal home screen to a game and back, and between pages, with nothing asked twice and nothing switched off. Use for any change that opens, lends, shares, stops or restarts a camera; when a game asks for the camera again, shows a black or frozen picture, loses the hand after a switch, or the home screen loses its camera after a game; and before adding a new game or page to the home screen. It researches the web for current browser behaviour before trusting what is written here.
---

# Camera Hand-off Bot

One job: the camera is opened once and stays open, and everything that needs it is lent it. A hand-off is right when
the player notices nothing: no question from the phone, no black frame, no "hold a hand out" that never ends.

## Method

1. **Research first, every time.** Browsers change this behaviour between versions, and iPhone Safari is the strict
   one. Search the web for the current state before changing or trusting anything below: WebKit's bug tracker
   (bugs.webkit.org), webrtchacks.com, MDN, Apple's developer forums. Search for the symptom in plain words plus
   "iOS Safari getUserMedia". Note the iOS version each report is about, and whether it is fixed. Add what is new to
   "What is known" with its link and the date, and say plainly when a search found nothing on the point.
2. **Draw the chain.** Who opens the camera, who holds the stream, which video element plays it, who reads that
   element (the hand finder, the game's timing, the see-through picture), and who is allowed to stop it. There should
   be exactly one of each of the first three.
3. **Check the rules** (below) against the code, one by one, with file and line.
4. **Break it on purpose.** In the test rig: a game that stops every track it can reach and empties the video element
   as it leaves; a game taken away while still running; two looks for the hand in one millisecond; the camera's track
   ended or muted under the home screen. The home must come through each with the same live camera and no second ask.
5. **Prove each check.** Take the protection out, see the check fail, put it back. A check that passes either way is not a check.
6. **Say what only the phone can show**, and give the owner two or three things to try, in order, with what each result would mean. Ask for the home screen's Copy report.

## The rules

1. **One camera, opened once.** Only the home screen calls `getUserMedia`. A second call can black out, mute or end
   the first camera on an iPhone.
2. **One video element.** Lend the element (`VRE.host.video`), not only the stream. A second element showing the same
   camera can sit frozen on a phone, and then nothing that reads it ever sees a new picture.
3. **One hand finder, one clock.** Lend the finder. Give it time from one clock that never repeats or runs back; a
   frame's own clock starts again from nothing.
4. **A borrower cannot switch off what it was lent.** What a game is handed as "the stream" is a stand-in whose
   `stop()` does nothing. Games stop their camera when their page goes out of sight, and being taken away is going out of sight.
5. **The lender checks its camera afterwards**, and at all times: ended, or muted for more than a few seconds, means
   play again, then open again, quietly. Within one visit the phone does not ask twice.
6. **Motion is passed on**, not assumed: the home hands each motion reading to the game's window.
7. **Sound is lent** (the home's audio is already awake; a new one stays silent until a press).
8. **No page changes while the camera is on.** No navigation, no `history.pushState`: both have cut the camera on iPhones.
9. **Permissions cannot be passed between pages.** What a phone remembers for a site, it remembers by itself; keep
   everything on one site and in one page, and ask from a press.

## What is known (add to this; check dates)

From the phone, 28 Nov 2026 (iPhone 15 Pro, Safari):
- A frame of the same site may use a camera opened by the page that holds it. Confirmed.
- A game's own second hand finder, and a second video element with the lent stream, did not see the hand; using the
  home's one element and one finder did. Confirmed by the fix working; the mechanism was not observed directly.
- A game's "stop when the page goes out of sight" rule fired when the home took the frame away, and switched off the
  home's camera, so the phone asked for it again. Fixed on both sides (rules 4 and 5).

From the web, searched 28 Nov 2026 (older reports; versions noted where given; re-check before relying on any):
- Attaching one stream to a second video element froze the first; calling `play()` on the elements was a reported
  workaround. [WebKit 194802](https://bugs.webkit.org/show_bug.cgi?id=194802)
- On iOS a second `getUserMedia()` call killed the display of the first stream; a later change made a request for the
  *same* camera keep both, while switching cameras stops the previous one. [WebKit 179363](https://bugs.webkit.org/show_bug.cgi?id=179363)
- On iOS, capturing with a second camera ends the first camera's track (filed Nov 2023, Safari 16). [WebKit 264288](https://bugs.webkit.org/show_bug.cgi?id=264288)
- Calling `getUserMedia` several times in one tab could give NotReadableError. [WebKit 204106](https://bugs.webkit.org/show_bug.cgi?id=204106)
- A held stream could be bound to new video elements only about 10 to 13 times before it stopped loading. [WebKit 210285](https://bugs.webkit.org/show_bug.cgi?id=210285)
- `history.pushState()` cut the camera to black (iOS 17.4); a single-page app's route change did the same. [WebKit 271127](https://bugs.webkit.org/show_bug.cgi?id=271127), [Apple forum](https://developer.apple.com/forums/thread/750254)
- An autoplaying, muted, inline video on a camera stream froze or went black (iOS 15). [WebKit 230922](https://bugs.webkit.org/show_bug.cgi?id=230922)
- Out of sight, capture is muted or ended; it does not always come back by itself. The advised pattern: watch `mute`
  and `ended`, check when the page is seen again, and call `getUserMedia` again if still muted or ended. [WebKit 204681](https://bugs.webkit.org/show_bug.cgi?id=204681), [WebKit 215383](https://bugs.webkit.org/show_bug.cgi?id=215383)
- Permission: asked again on reload; not kept between sessions (request to keep it, Sept 2024, still new); the owner
  can set a site's camera to "Allow" in Safari's settings for the site, which stops the asking.
  [WebKit 220416](https://bugs.webkit.org/show_bug.cgi?id=220416), [WebKit 280394](https://lists.webkit.org/pipermail/webkit-unassigned/2024-September/1186698.html), [Scandit note](https://support.scandit.com/hc/en-us/articles/360008443011)
- A grant to a page did not carry to a frame of *another* site, which asked again. (Ours are the same site.) [WebKit 210104](https://lists.webkit.org/pipermail/webkit-unassigned/2020-April/919096.html)
- Only one capture at a time; a later request can mute an earlier track with no way to unmute it from code.
  [webrtchacks guide to Safari](https://webrtchacks.com/guide-to-safari-webrtc/)
- Not found by searching: anything written about sharing one camera between a page and a same-site frame on iPhone.
  What we know of that is our own.

## Where it lives

- `VR-Portal/v2/vr-engine.js`: `shell.play` (the frame, `VRE_HOST`, the stand-in stream, the lent finder and its clock,
  putting the picture back, the way home), the camera watchdog in the frame loop.
- `VR-Portal/v1/vr-engine.js`: `VRE.host`, the lent path in `VRE.camera` and `VRE.hands`, `VRE.homeStart`, `VRE.exitTo`.
- Each game: `const LENT`, `const vid = (VRE.host && VRE.host.video) || …`, and `stop()`.
- Checks: `tests/engine-v2.test.cjs` (the block "a game run inside the home screen") with `tests/fixtures/hosted.html`, a stand-in game that behaves as badly as a game can.

## Rules for the bot

Never mention defence or military agencies. Refer to the project as tbirdpower3000's. Never claim a hand-off works on a phone until the owner has said so.
