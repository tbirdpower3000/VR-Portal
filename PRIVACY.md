# Privacy Policy

**VR Portal** (the home screen, its tools, and the pages in this repository)
Effective 4 December 2026

VR Portal runs entirely in your phone's browser. It has no accounts, no analytics, no advertising and no server of
its own. This page says what the pages use, what they keep, and which outside services your browser contacts.

## Summary

- The camera picture is processed on your phone. It is never recorded or saved, and it is sent only if you start the
  Webcam tool, and then only to your own computer.
- Settings and a few results are kept in your browser on your phone, and nowhere else.
- Nothing is shared unless you copy or save it yourself.

## Camera

With your permission, the pages use the phone's rear camera to show your room behind the home screen and to find
your hand. Hand tracking, hand-shape recognition and (in the Objects and Bird tracker tools) object recognition are
done by Google's
MediaPipe library running inside your browser. Each picture is examined on the phone and then discarded. No picture
or video leaves the phone, except as described under Webcam below, and none is stored.

The Objects tool remembers the names and directions of things it recognised (for example "chair, to the left"), on
your phone only, so its labels can be shown again. It keeps no picture of them. The Bird tracker keeps nothing: where
a bird was is forgotten as soon as it is lost or the tool is closed.

## Webcam

The Webcam tool sends a live picture to a computer of your choosing, where the page `webcam.html` shows it (for use
as a webcam, for example through OBS Studio's Virtual Camera). It sends nothing until you press **Start sending**,
and it sends only what you choose: the camera's picture or what you see in the viewer. To find each other, the phone
and the computer use a public introduction service (the PeerJS server, run by the PeerJS project), which sees a random
six-figure code and the network addresses needed to connect, as any website does. The picture itself goes directly
between your phone and your computer, encrypted, and is not recorded by VR Portal. When a computer enters the code, the
phone asks you first, and nothing is sent unless you choose Allow. A Sending sign shows in the view while it sends,
you can stop at any time from the tool's window, and New code replaces the code.

## Motion sensors

With your permission, the pages read the phone's orientation to follow your head. The readings are used to draw the
view and are not stored.

## What is kept on your phone

The following are saved in your browser's local storage so the home screen opens the way you left it:

- your settings (hand control, layout, visual style, scene, camera lens, features switched on to try);
- the order of the tiles and the last app or model opened;
- Room measure's marks and eye height, and what you have built in Blocks;
- for the Video tool: the link you entered, what has been played and the channels it follows (your "video
  profile"), and a YouTube API key if you choose to enter one;
- a short technical summary of recent sessions (frame rate, how often the hand was found, which features were
  used) that makes up the on-page report.

You can remove all of it at any time by clearing this site's data in your browser. The Video tool also has a
"Forget what it has learned" button on the home page.

## The report

After a session the home page shows a technical report. It stays on the page. It leaves your phone only if you
press **Copy report** and paste it somewhere yourself. It contains no camera picture.

## Services your browser contacts

Loading the pages fetches files from these services, which see your IP address as any website does:

| Service | What is fetched |
|---|---|
| GitHub Pages | The pages themselves, the engine, fonts and models |
| cdnjs (Cloudflare) | The three.js graphics library |
| jsDelivr | The MediaPipe library |
| Google Cloud Storage | The MediaPipe recognition models |
| PeerJS (peerjs.com) | Only if you use the Webcam tool: the connection library (from jsDelivr) and the introduction service |
| YouTube (Google) | Only if you use the Video tool: the video player, thumbnails and, if you entered an API key, playlist details |

Video played in the Video tool is provided by YouTube and is subject to Google's privacy policy. If you do not open
the Video tool, YouTube is not contacted.

## Games opened from the home screen

Skeet VR, Fruit Slicer VR, Zombie Siege VR and the Planetary Modeling Atlas are separate projects with their own privacy statements
in their repositories. When opened from the home screen they use the camera the home has already opened, under the
same rule: the picture stays on the phone.

## Children

The pages are not directed at children and collect no personal information from anyone. Viewer makers publish their
own age and safety advice; please follow it.

## Changes

Changes to this policy are made in this file, with a new date at the top. The file's history is public in the
repository.

## Contact

Questions or concerns: open an issue at <https://github.com/tbirdpower3000/VR-Portal/issues>.
