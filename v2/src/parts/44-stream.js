  // ---------- webcam: sending the phone's camera or its view to a PC (2.98.0) ----------
  // The phone sends a live picture straight to a PC on the same network (WebRTC, peer to peer), where webcam.html shows
  // it; on the PC, OBS's Virtual Camera turns that page into a webcam other programs can choose. To find each other, the
  // two use PeerJS's public introduction service with a six-figure code (kept, so a PC set up once finds the phone again);
  // the picture itself goes between the two directly, not through that service. Nothing is fetched until Start.
  //   const s = VRE.streamer({ camera: () => mediaStream, canvas: () => drawingCanvas, stereo: () => bool, turn: () => degrees })
  //   canvas() may name a different canvas from one moment to the next (2.99.14: a game's own, while it plays inside the
  //   home): within a second, what is sent follows it.
  //   s.start()  s.stop()  s.setShow('camera' | 'view')   view: what the wearer sees (both eyes; the PC shows the left one)
  //   s.newCode() (a fresh code, kept)   s.allow() / s.refuse() (a PC that asks to watch waits until the phone says which)   s.asking ({ id, at } or null)   s.onAsk(asking)
  //   s.state: 'off' | 'loading' | 'waiting' | 'sending' | 'error'   s.code ('123456')   s.show   s.err   s.viewers (how many times a PC joined)
  {
    const LIB = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js', PREFIX = 'vrportal-cam-', VIEW_FPS = 12, SRI = 'sha384-nlUQ8ZqCbvStErob+biJNzSgltf6urV3VGqhfIfzhmg9RXmpeRm76ELw0pYnKlTR'; /* (the library is checked against this fingerprint: a changed file is refused) */ /* (the view is read back from the drawing each time it is taken: 24 a second cost the home a third of its pictures in the test browser) */
    let loading = null;
    const load = () => loading || (loading = window.Peer ? Promise.resolve() : new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = LIB; sc.integrity = SRI; sc.crossOrigin = 'anonymous'; sc.onload = () => (window.Peer ? res() : rej(new Error('the connection library did not load'))); sc.onerror = () => { loading = null; rej(new Error('the connection library could not be fetched (no internet?)')); }; document.head.appendChild(sc); }));
    const makeCode = () => { let v; do { v = crypto.getRandomValues(new Uint32Array(1))[0]; } while (v >= 4294800000); return String(100000 + v % 900000); }; // (the browser secure random, not a guessable one; the values thrown away keep every code equally likely)
    VRE.streamer = function (o) {
      const get = (k, d) => { try { return VRE.store.get(k, d); } catch (e) { return d; } }, set = (k, v) => { try { VRE.store.set(k, v); } catch (e) {} };
      let code = String(get('vrStreamCode', '') || ''); if (!/^\d{6}$/.test(code)) { code = makeCode(); set('vrStreamCode', code); }
      const s = { state: 'off', code, show: get('vrStreamShow', 'camera') === 'view' ? 'view' : 'camera', err: '', viewers: 0, onChange: null, asking: null, onAsk: null, asks: 0, allows: 0, refuses: 0 }; // (2.99.7: asks, allows, refuses: counted for the report)
      let peer = null, conn = null, pending = null, refused = new Set(), allowed = new Set(), call = null, viewTrack = null, viewFrom = null, retry = 0;
      const changed = () => { if (s.onChange) try { s.onChange(s); } catch (e) {} };
      const closeAsk = () => { if (pending) try { pending.close(); } catch (e) {} pending = null; s.asking = null; refused.clear(); allowed.clear(); };
      const fail = (m) => { s.state = 'error'; s.err = m; changed(); };
      const trackFor = (show) => {
        if (show === 'view') { const cv = o.canvas && o.canvas(); if (!cv || !cv.captureStream) return null; if (!viewTrack || viewTrack.readyState === 'ended' || viewFrom !== cv) { viewTrack = cv.captureStream(VIEW_FPS).getVideoTracks()[0] || null; viewFrom = cv; } return viewTrack; }
        const st = o.camera && o.camera(); return (st && st.getVideoTracks()[0]) || null;
      };
      const info = () => ({ show: s.show, stereo: s.show === 'view' && !!(o.stereo && o.stereo()), turn: (o.turn && +o.turn()) || 0 }); // (2.98.1, turn: how far the camera's picture is turned from the room, in degrees, so the PC can turn it upright)
      let lastInfo = '', watch = 0;
      const send = (pc) => { // a PC has joined: call it with the picture
        const tr = trackFor(s.show); if (!tr) { conn.send({ note: s.show === 'view' ? 'The view cannot be sent from this browser.' : 'The camera is off on the phone.' }); return; }
        if (call) try { call.close(); } catch (e) {}
        call = peer.call(pc, new MediaStream([tr]), { metadata: info() });
        call.on('close', () => { if (s.state === 'sending') { s.state = 'waiting'; changed(); } });
        call.on('error', () => {});
        // keep the picture's full size and let the frame rate give way instead (a webcam that goes blurry is worse than one that is a little slower); up to 4 Mbit/s
        setTimeout(() => { try { const sd = call && call.peerConnection && call.peerConnection.getSenders().find((x) => x.track && x.track.kind === 'video'); if (!sd) return; const p = sd.getParameters(); p.degradationPreference = 'maintain-resolution'; if (p.encodings && p.encodings[0]) { p.encodings[0].maxBitrate = 4e6; p.encodings[0].maxFramerate = 15; } /* (15 a second is plenty for a webcam, and half the work of 30 for the phone) */ sd.setParameters(p).catch(() => {}); } catch (e) {} }, 500);
        s.state = 'sending'; s.viewers++; changed();
        lastInfo = JSON.stringify(info()); clearInterval(watch); watch = setInterval(() => { const i = JSON.stringify(info()); if (i !== lastInfo && conn && conn.open) { lastInfo = i; conn.send(info()); }
          if (s.show === 'view' && call && call.peerConnection) { const cv = o.canvas && o.canvas(); if (cv && cv !== viewFrom) { const old = viewTrack, tr = trackFor('view'), sd = call.peerConnection.getSenders().find((x) => x.track && x.track.kind === 'video'); if (tr && sd) sd.replaceTrack(tr).then(() => { if (old && old !== tr) old.stop(); }, () => {}); } } /* (2.99.14) the canvas changed (a game started or ended): the PC is sent the new one */
        }, 1000); // (the phone turned round: the PC is told)
      };
      const open = () => {
        peer = new window.Peer(PREFIX + code, { debug: 0 });
        peer.on('open', () => { retry = 0; s.state = 'waiting'; s.err = ''; changed(); });
        peer.on('connection', (c) => {
          if (refused.has(c.peer)) { c.on('open', () => { try { c.send({ note: 'The phone refused this PC.', refused: true }); } catch (e) {} setTimeout(() => { try { c.close(); } catch (e) {} }, 500); }); return; } // (a PC the phone refused: shut out until the next start or new code)
          // (2.99.1) a PC already allowed that comes back (its connection dropped and it joined again) is let straight in: it is
          // not asked about again until sending is stopped or the code changed. On the phone a dropped connection had made the
          // same PC ask again and again.
          if (allowed.has(c.peer)) { if (pending && pending.peer === c.peer) { try { pending.close(); } catch (e) {} pending = null; s.asking = null; } c.on('open', () => { const old = conn; conn = c; if (old && old !== c) try { old.close(); } catch (e) {} attach(c); try { c.send(info()); send(c.peer); } catch (e) {} changed(); }); return; }
          const again = !!(pending && pending.peer === c.peer); // (the same PC asking again while still waiting: the question is kept, not asked a second time)
          if (pending) try { pending.close(); } catch (e) {} // (a newer asker replaces an older one)
          pending = c; const mine = c;
          c.on('open', () => { if (pending !== mine) return; try { c.send({ note: 'Waiting for the phone to allow this PC.' }); } catch (e) {} if (again && s.asking) { s.asking.id = c.peer; return; } s.asking = { id: c.peer, at: Date.now() }; s.asks++; changed(); if (s.onAsk) try { s.onAsk(s.asking); } catch (e) {} });
          c.on('close', () => { if (pending === mine) { pending = null; s.asking = null; changed(); } });
        });
        peer.on('disconnected', () => { if (s.state !== 'off') try { peer.reconnect(); } catch (e) {} });
        peer.on('error', (e) => {
          if (e && e.type === 'unavailable-id' && retry < 5) { retry++; try { peer.destroy(); } catch (x) {} setTimeout(() => { if (s.state !== 'off') open(); }, 3000); return; } // (the last start still holds the code for a few seconds)
          if (e && e.type === 'peer-unavailable') return; // (a PC asked for a phone that was not there: not this phone's fault)
          fail('The connection failed: ' + ((e && (e.message || e.type)) || 'unknown'));
        });
      };
      const attach = (c) => c.on('close', () => { if (conn === c) { conn = null; if (call) try { call.close(); } catch (e) {} call = null; if (s.state === 'sending') { s.state = 'waiting'; changed(); } } });
      s.allow = () => { if (!pending) return; s.allows++; const c = pending; pending = null; s.asking = null; allowed.add(c.peer); if (conn) try { conn.close(); } catch (e) {} /* (one PC at a time) */ conn = c; attach(c); try { c.send(info()); send(c.peer); } catch (e) {} changed(); };
      s.refuse = () => { if (!pending) return; s.refuses++; const c = pending; pending = null; s.asking = null; refused.add(c.peer); try { c.send({ note: 'The phone refused this PC.', refused: true }); } catch (e) {} setTimeout(() => { try { c.close(); } catch (e) {} }, 500); changed(); }; /* (told first, so the PC page says so and stops trying) */
      s.newCode = () => { let n; do { n = makeCode(); } while (n === code); code = n; s.code = n; set('vrStreamCode', n); closeAsk(); if (s.state !== 'off' && s.state !== 'error') { s.stop(); s.start(); } else changed(); return n; };
      s.start = () => {
        if (s.state !== 'off' && s.state !== 'error') return Promise.resolve(s.state);
        s.state = 'loading'; s.err = ''; changed();
        return load().then(() => { if (s.state === 'loading') open(); return s.state; }, (e) => { fail(e.message); return s.state; });
      };
      s.stop = () => {
        s.state = 'off'; s.err = ''; clearInterval(watch); closeAsk();
        [call, conn].forEach((x) => { if (x) try { x.close(); } catch (e) {} }); call = conn = null;
        if (peer) try { peer.destroy(); } catch (e) {} peer = null;
        if (viewTrack) { viewTrack.stop(); viewTrack = null; } viewFrom = null; // (the view's own track; the camera's is the home's and is never stopped here)
        changed();
      };
      s.setShow = (v) => {
        s.show = v === 'view' ? 'view' : 'camera'; set('vrStreamShow', s.show);
        if (call && call.peerConnection) { const tr = trackFor(s.show), sd = call.peerConnection.getSenders().find((x) => x.track && x.track.kind === 'video'); if (tr && sd) sd.replaceTrack(tr).catch(() => {}); }
        if (conn && conn.open) conn.send(info());
        if (s.show === 'camera' && viewTrack) { viewTrack.stop(); viewTrack = null; }
        changed(); return s.show;
      };
      s.address = () => { const u = new URL('webcam.html', location.href); u.search = '?code=' + code; return u.href; };
      return s;
    };
  }
