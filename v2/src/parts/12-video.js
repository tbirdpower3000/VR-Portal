  // ---------- a video screen in the room, and what plays next ----------
  // Moved here whole from the home page in 2.17.0, so any page built on the shell can have it.
  //   const video = VRE.video({ room, onFade });   room (optional): { label(), step() } for the Room button: the page's own choice of surroundings;
  //                                           onFade(shown): the video's buttons have faded away or come back, so the page can do the same with its own
  //   video.attach(shell, windows);           once the shell and its windows exist
  //   video.open() / video.close() / video.place()   place() each picture while video.VID.on
  //   video.REC: the profile and the choosing (works before attach: it needs only the phone's store)
  // Kept on the phone under: vrHomeVideo (the pasted link), vrHomeYtKey (the owner's key), vrHomeTaste (the profile), vrHomeVideoSize2.
  VRE.video = function (opts) {
    const room = (opts && opts.room) || null;
    let sh = null, wins = null;
    // ---------- what plays next: our own recommendations ----------
    // With a YouTube key (the owner's own, pasted on the start page and kept on this phone only), the video screen plays
    // on by itself. Where the videos come from: (1) the creator of the pasted video, and every channel since followed:
    // their newest uploads; (2) one search for videos like the pasted one, which brings in other channels.
    // How the next one is chosen: each video not yet seen gets a score, and the best plays (one time in seven, the
    // second or third best, so it does not get stuck in a rut):
    //     2 for a followed channel + what has been learned about that channel + half of what has been learned about
    //     each word of its title + up to 1 for being new (fading over 30 days)
    // What is learned, from what is done and not said: watched to the end (70% or more), +1 for the channel and a
    // little for the title's words; left in the first 30%, -1; "More like this" +2 and the channel is followed;
    // "Less like this" -3 and it is unfollowed. Everything learned stays on the phone (vrHomeTaste).
    // YouTube's free allowance is 10,000 points a day: a creator's uploads cost 1, a search 100. So uploads are asked
    // for again at most every 6 hours a channel, and a search at most every 12 hours unless little is lined up.
    const REC = (() => {
      const key = () => String(VRE.store.get('vrHomeYtKey', '') || '').trim();
      const T = Object.assign({ ch: {}, words: {}, seen: [], pool: [], fetched: {} }, VRE.store.get('vrHomeTaste', {}));
      let gen = 0; // (counts each forgetting: an answer from YouTube that arrives after the profile was cleared or replaced is dropped)
      const st = { calls: 0, err: '', cur: null }, session = {}; // (session: what has played in this visit, so nothing comes round twice)
      const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
      const save = () => {
        T.seen = T.seen.slice(-400); T.pool = T.pool.filter((v) => !v.bad).slice(-250);
        const w = Object.keys(T.words); if (w.length > 300) w.sort((a, b) => Math.abs(T.words[a]) - Math.abs(T.words[b])).slice(0, w.length - 300).forEach((k) => delete T.words[k]);
        VRE.store.set('vrHomeTaste', T);
      };
      const api = async (path, q) => {
        st.calls++;
        const r = await fetch('https://www.googleapis.com/youtube/v3/' + path + '?' + new URLSearchParams(Object.assign({ key: key() }, q)));
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error((j.error && j.error.message) || 'YouTube answered ' + r.status);
        return j;
      };
      const wordsOf = (title) => [...new Set(String(title || '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3))].slice(0, 12);
      const chOf = (id, name) => { const c = (T.ch[id] = T.ch[id] || { name: name || '', w: 0, follow: false }); if (name && !c.name) c.name = name; return c; };
      const add = (v) => { if (v.id && !T.pool.some((p) => p.id === v.id)) T.pool.push(v); };
      const fresh = () => T.pool.filter((v) => !v.bad && T.seen.indexOf(v.id) < 0);
      function score(v, now) {
        const c = T.ch[v.ch] || { w: 0, follow: false }, age = (now - (Date.parse(v.at || '') || 0)) / 864e5;
        let s = (c.follow ? 2 : 0) + c.w + (age >= 0 && age < 30 ? 1 - age / 30 : 0);
        wordsOf(v.title).forEach((w) => (s += (T.words[w] || 0) * 0.5));
        if (v.ord != null) s += 3 - Math.min(2.5, v.ord * 0.02); // (from the playlist the owner pasted: in its own order, and ahead of what was merely found)
        return s;
      }
      function pick(now, chance) {
        let list = fresh().map((v) => [score(v, now), v]).sort((a, b) => b[0] - a[0]);
        // nothing new is lined up (always so without a key, once the profile's own links are used up): then something
        // from the profile that went down well before and has not played in this visit
        if (!list.length) list = T.pool.filter((v) => !v.bad && !session[v.id]).map((v) => [score(v, now), v]).filter((r) => r[0] >= 0).sort((a, b) => b[0] - a[0]);
        if (!list.length) return null;
        const top = list.slice(0, 3);
        return (chance < 1 / 7 && top.length > 1 ? top[1 + Math.floor(chance * 7 * (top.length - 1))] : top[0])[1];
      }
      async function fill(seedId) {
        const now = Date.now(), g = gen, stale = () => g !== gen;
        try {
          let seed = null;
          if (seedId) {
            const known = T.pool.find((v) => v.id === seedId);
            if (known) seed = known;
            else {
              const j = await api('videos', { part: 'snippet', id: seedId }), s = j.items && j.items[0] && j.items[0].snippet;
              if (stale()) return st;
              if (s) { seed = { id: seedId, ch: s.channelId, chName: s.channelTitle, title: s.title, at: s.publishedAt }; add(seed); }
            }
            if (seed) chOf(seed.ch, seed.chName).follow = true; // the creator of a video the owner chose is followed
          }
          const follows = Object.keys(T.ch).filter((id) => T.ch[id].follow).sort((a, b) => T.ch[b].w - T.ch[a].w).slice(0, 6);
          for (const id of follows) {
            if (now - (T.fetched[id] || 0) < 6 * 36e5 || !/^UC/.test(id)) continue;
            const j = await api('playlistItems', { part: 'snippet', playlistId: 'UU' + id.slice(2), maxResults: 25 }); // (a channel's uploads list has the channel's own id with UU for UC)
            if (stale()) return st;
            (j.items || []).forEach((it) => { const s = it.snippet || {}; add({ id: s.resourceId && s.resourceId.videoId, ch: id, chName: s.channelTitle, title: s.title, at: s.publishedAt }); });
            T.fetched[id] = now;
          }
          if (seed && (now - (T.fetched.search || 0) > 12 * 36e5 || fresh().length < 8)) {
            const q = wordsOf(seed.title).slice(0, 4).join(' ') || seed.chName || '';
            if (q) {
              const j = await api('search', { part: 'snippet', type: 'video', videoEmbeddable: 'true', maxResults: 15, q });
              if (stale()) return st;
              (j.items || []).forEach((it) => { const s = it.snippet || {}; chOf(s.channelId, s.channelTitle); add({ id: it.id && it.id.videoId, ch: s.channelId, chName: s.channelTitle, title: s.title, at: s.publishedAt }); });
              T.fetched.search = now;
            }
          }
          st.err = '';
        } catch (e) { st.err = String((e && e.message) || e).slice(0, 120); }
        if (!stale()) save();
        return st;
      }
      function began(v) { st.cur = v; session[v.id] = true; add(v); v.last = new Date().toISOString().slice(0, 10); if (T.seen.indexOf(v.id) < 0) T.seen.push(v.id); save(); }
      // what the player itself says about the video now playing (its name, who made it): all there is to go on without a key
      function meta(title, author) {
        const v = st.cur; if (!v || (v.title && v.ch)) return false;
        if (!v.title && title) v.title = title;
        if (!v.ch && author) { v.ch = 'name:' + author; v.chName = author; chOf(v.ch, author); }
        save(); return true;
      }
      // ---- the profile as a text file: what has been watched, what is followed, what is lined up; plain, and editable ----
      function toText() {
        const now = Date.now(), L = ['VR Portal video profile', '# Saved ' + new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC. A plain text file: you may read and edit it.',
          '# To line up more videos, add YouTube links at the end, one to a line, and load the file again.', '#', '# channel | points | follow or - | name | id'];
        Object.keys(T.ch).sort((a, b) => (T.ch[b].follow - T.ch[a].follow) || T.ch[b].w - T.ch[a].w).forEach((id) => { const c = T.ch[id]; L.push(['channel', (+c.w.toFixed(1)), c.follow ? 'follow' : '-', (c.name || '').replace(/\|/g, '/'), id].join(' | ')); });
        L.push('#', '# What would play next, as things stand:');
        fresh().map((v) => [score(v, now), v]).sort((a, b) => b[0] - a[0]).slice(0, 8).forEach((r, i) => L.push('#   ' + (i + 1) + '. ' + (r[1].title || r[1].id) + (r[1].chName ? ' (' + r[1].chName + ')' : '') + '  [' + r[0].toFixed(1) + ' points]'));
        L.push('#', '# video | seen or new | id | channel id | date | title');
        T.pool.filter((v) => !v.bad).forEach((v) => L.push(['video', T.seen.indexOf(v.id) >= 0 ? 'seen' : 'new', v.id, v.ch || '', (v.last || v.at || '').slice(0, 10), (v.title || '').replace(/\n/g, ' ')].join(' | ')));
        L.push('#', '# word | points | word (words from the names of videos, and how they have gone down)');
        Object.keys(T.words).sort((a, b) => Math.abs(T.words[b]) - Math.abs(T.words[a])).slice(0, 60).forEach((w) => L.push(['word', +T.words[w].toFixed(1), w].join(' | ')));
        L.push('#', '# Add YouTube links below, one to a line:');
        return L.join('\n') + '\n';
      }
      function fromText(text) {
        const got = { channels: 0, videos: 0, words: 0, links: 0 };
        forget();
        String(text || '').split(/\r?\n/).forEach((line) => {
          const t = line.trim(); if (!t || t[0] === '#' || /^VR Portal video profile/i.test(t)) return;
          const p = t.split('|').map((x) => x.trim());
          if (p[0] === 'channel' && p.length >= 5 && p[4]) { T.ch[p[4]] = { name: p[3], w: clamp(+p[1] || 0, -6, 6), follow: p[2] === 'follow' }; got.channels++; }
          else if (p[0] === 'video' && p.length >= 6 && /^[\w-]{11}$/.test(p[2])) { add({ id: p[2], ch: p[3], chName: (T.ch[p[3]] || {}).name || '', at: p[4], last: p[4], title: p.slice(5).join(' | ') }); if (p[1] === 'seen') T.seen.push(p[2]); got.videos++; }
          else if (p[0] === 'word' && p.length >= 3 && p[2]) { T.words[p[2].toLowerCase()] = clamp(+p[1] || 0, -3, 3); got.words++; }
          else { const id = vidId(t); if (id && !T.pool.some((v) => v.id === id)) { add({ id, ch: '', title: '', at: '' }); got.links++; } }
        });
        save();
        return got;
      }
      // how the last one went: 'end' (it played out), 'skip' (Next), 'more', 'less', 'bad' (it would not play); frac: how much of it was watched
      function went(how, frac) {
        const v = st.cur; if (!v || !v.ch) return 0;
        if (how === 'bad') { v.bad = true; save(); return 0; }
        const c = chOf(v.ch, v.chName), d = how === 'more' ? 2 : how === 'less' ? -3 : frac >= 0.7 ? 1 : frac < 0.3 ? -1 : 0;
        c.w = clamp(c.w + d, -6, 6);
        if (how === 'more') c.follow = true; if (how === 'less') c.follow = false;
        wordsOf(v.title).forEach((w) => (T.words[w] = clamp((T.words[w] || 0) + d * 0.3, -3, 3)));
        save();
        return d;
      }
      function forget() { gen++; T.ch = {}; T.words = {}; T.seen = []; T.pool = []; T.fetched = {}; st.cur = null; Object.keys(session).forEach((k) => delete session[k]); save(); }
      const summary = () => { const f = Object.keys(T.ch).filter((id) => T.ch[id].follow).map((id) => T.ch[id].name || id); return (f.length ? 'Following: ' + f.slice(0, 8).join(', ') + '. ' : '') + fresh().length + ' videos lined up.'; };
      // the videos of a playlist, in its order (ids are all the player gives; names come as each is played)
      function addList(listId, ids) { let n = 0; (ids || []).slice(0, 200).forEach((id, i) => { if (!/^[\w-]{11}$/.test(id)) return; const had = T.pool.find((v) => v.id === id); if (had) { had.ord = i; had.list = listId; } else { T.pool.push({ id, ch: '', title: '', at: '', ord: i, list: listId }); n++; } }); T.fetched['list:' + listId] = Date.now(); save(); return n; }
      return { on: () => !!key(), T, st, fill, pick, began, went, meta, score, fresh, forget, summary, wordsOf, toText, fromText, addList };
    })();
    // ---------- a video screen in the room ----------
    // A YouTube video on a screen that stays put in the room, the way a headset's own video app shows one. A web page
    // cannot draw another site's video into its 3D picture (the browser forbids reading it), so the video is YouTube's
    // own player, laid over the view: one player for each eye, kept in step, each put where the lens will show it at
    // the same place in the room. Left alone by this: 360 and VR videos (the player shows them flat on a phone).
    // The left player carries the sound; the right one is silent. It starts silent: a phone lets a video start by
    // itself only without sound, and Sound is then tried from the window's button.
    const VID = { on: false, box: null, eyes: [], players: [], ready: 0, timer: 0, W: 480, H: 270, shrink: 1, half: +VRE.store.get('vrHomeVideoSize2', 0.56) || 0.56 /* half the screen's width as a tangent: 0.56 is 58 degrees across */, log: { opened: 0, ready: 0, played: false, sound: '', err: '' } };
    const vidId = (text) => { const t = String(text || '').trim(), m = /(?:[?&]v=|youtu\.be\/|\/embed\/|\/shorts\/|\/live\/)([\w-]{11})/.exec(t); return m ? m[1] : /^[\w-]{11}$/.test(t) ? t : ''; };
    const vidList = (text) => { const m = /[?&]list=([\w-]{10,})/.exec(String(text || '')); return m ? m[1] : ''; }; // a playlist link: Next and Previous then work in the viewer
    const VID_FIRST = 'aqz-KE-bpKQ'; // a free film (Big Buck Bunny, from the Blender Foundation), until the owner pastes a link
    function closeVideo(stay) {
      if (!VID.on) return;
      const back = VID.fromWall && !stay; VID.fromWall = false;
      VID.out = ''; VID.apart = false; VID.offAt = 0; VID.grace = 0; VID.mv = null; VID.userPaused = false; VID.rate = 1; // (nothing of one video's troubles is carried to the next)
      VID.inFront = null; VID.fade = null; VID.busyAt = null; VID.dim = false; if (VID.btns === false && opts && opts.onFade) opts.onFade(true); VID.btns = true;
      VID.on = false; VID.closedAt = performance.now(); clearInterval(VID.timer);
      VID.players.forEach((p) => { try { p.destroy(); } catch (e) {} });
      VID.players = []; VID.eyes = []; VID.ready = 0;
      if (VID.box) { VID.box.remove(); VID.box = null; }
      const w = wins.get('video'); if (w) w.close();
      if (back && sh && sh.S.on && !sh.S.game) setTimeout(() => { if (!VID.on && !wins.get('wall') && sh.S.on && !sh.S.game) openWall(); }, 60); // (back to the wall it was chosen from)
    }
    // How fine a picture YouTube sends is its own choice, made from the size of the player it is given. So a finer
    // picture is asked for by making each player larger (in its own points) and drawing it smaller: the same size in
    // the room, more detail in it. Three steps; the larger ones take more of the connection and of the phone.
    const QUAL = [['standard', 480, 270], ['high', 854, 480], ['top', 1280, 720]];
    const SHARP = 'vreSharp';
    const EDGE0 = [17, 30, 45], EDGE_STEP = 10, EDGE_MAX = 90; // (the starting Edge for each picture size: 30 measured at high, the others scaled to their width, unmeasured)
    function openVideo() {
      if (VID.on) { closeVideo(); sh.note('Video closed', 1200); return; }
      VID.q = Math.max(0, Math.min(2, Math.round(+store.get('vrHomeVideoQ', 1)) || 0)); VID.W = QUAL[VID.q][1]; VID.H = QUAL[VID.q][2];
      VID.sharp = !!store.get('vrHomeVideoSharp', false);
      // "Edge": how much more of the player's left side to slide off the screen, on top of the phone's margin, in the
      // player's own points. The phone (29 Nov 2026, Picture: high) still showed a black strip of about 30 points after
      // the margin was taken off, so the margin alone is not the whole of it. The page cannot see inside YouTube's frame
      // to measure the strip, so the owner steps it from the window until the strip is gone; kept for each picture size.
      VID.edge = Math.max(0, Math.min(EDGE_MAX, Math.round(+store.get('vrHomeVideoEdge' + VID.q, EDGE0[VID.q])) || 0));
      // "Sharpen": the nearest a page can come to the sharpening pass of a game upscaler. The video's own pixels cannot
      // be read (it is another site's), so nothing can be rebuilt from them; but the browser can be asked to run a
      // small sharpening filter over the player as it draws it, at the player's full size, before it is scaled down.
      if (!document.getElementById(SHARP)) { const d = document.createElement('div'); d.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden'; d.innerHTML = '<svg width="0" height="0"><filter id="' + SHARP + '" x="0" y="0" width="100%" height="100%"><feConvolveMatrix order="3" preserveAlpha="true" kernelMatrix="0 -0.6 0 -0.6 3.4 -0.6 0 -0.6 0"/></filter></svg>'; document.body.appendChild(d); }
      const sharpen = () => VID.eyes.forEach((E) => { const f = VID.sharp && VID.sharpNow !== false ? 'url(#' + SHARP + ') contrast(1.04) saturate(1.06)' : ''; if (E.hold.style.filter !== f) E.hold.style.filter = f; }); /* (sharpNow: the sharpening rests while the screen is off towards the edge of the view; see placeVideo) */
      VID.sharpen = sharpen; VID.sharpNow = true; VID.sharpAt = 0;
      const resume = VID.resume; VID.resume = null;
      const link = VRE.store.get('vrHomeVideo', ''), list = resume && resume.single ? '' : vidList(link), auto = !list; // (a card picked on the wall plays that one video: the pasted playlist is not handed to YouTube, which would start wherever it had last got to)
      // // (resume: reopened at another quality: the same video, from where it was) // (it plays on by itself unless a playlist was pasted, which runs its own order)
      const lined = auto && !vidId(link) ? REC.pick(Date.now(), 1) : null; // (no link, but things are lined up from before: start with the best of them)
      const id = (resume && resume.id) || vidId(link) || (list ? '' : lined ? lined.id : VID_FIRST);
      VID.list = list; VID.title = ''; VID.auto = auto; VID.asked = {};
      // on to the next video, chosen by REC; how: why this one is being left
      const advance = (how) => {
        const a = VID.players[0]; if (!a || !a.loadVideoById) return;
        let frac = 0; try { const d = a.getDuration ? a.getDuration() : 0; frac = how === 'end' ? 1 : d > 0 ? a.getCurrentTime() / d : 0; } catch (e) {}
        REC.went(how, frac);
        const v = REC.pick(Date.now(), Math.random());
        if (!v) { sh.note(['Nothing more is lined up', REC.st.err || (REC.on() ? 'Paste another link to start from' : 'Add links to your video profile')], 2800); return; }
        VID.players.forEach((p) => { try { p.loadVideoById(v.id); } catch (e) {} });
        REC.began(v); VID.log.auto = (VID.log.auto || 0) + 1;
        if (REC.on() && REC.fresh().length < 5) REC.fill(v.id); // (little left: ask for more, starting from this one)
      };
      VID.advance = advance;
      // The black strip down the left of the video (the phone, 28 Nov 2026: a strip about 59 points wide in both eyes, the
      // picture pushed right by as much and cut off at the right). On an iPhone held sideways the screen has a margin kept
      // clear of the camera island, and a page that draws under it (as this one must) can read its width. YouTube's
      // player reads the same figure from inside its frame and leaves that much of its own left edge empty, though the
      // frame is nowhere near the island. So the frame is made that much wider and slid that much to the left: the empty
      // strip falls outside the screen's edge, where it is cut off, and the picture fills the screen.
      const notch = () => {
        if (typeof window.__notch === 'number') return window.__notch; // (for the checks)
        if (!VID.probe) { VID.probe = document.createElement('div'); VID.probe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)'; document.body.appendChild(VID.probe); }
        try { const cs = getComputedStyle(VID.probe); VID.margins = [cs.paddingLeft, cs.paddingRight, cs.paddingTop, cs.paddingBottom].map((v) => Math.round(parseFloat(v) || 0)); } catch (err) {} // (all four, for the report)
        return Math.max(0, Math.round(parseFloat(getComputedStyle(VID.probe).paddingLeft) || 0));
      };
      const fitNotch = () => {
        VID.notch = notch(); const n = VID.notch + (VID.edge || 0);
        VID.players.forEach((p) => { try { const f = p.getIframe && p.getIframe(); if (!f || f.__notch === n) return; f.__notch = n; f.style.display = 'block'; f.style.maxWidth = 'none'; f.style.width = VID.W + n + 'px'; f.style.height = VID.H + 'px'; f.style.marginLeft = -n + 'px'; if (p.setSize) p.setSize(VID.W + n, VID.H); } catch (e) {} });
      };
      VID.on = true; VID.log.opened++; VID.log.err = '';
      const box = (VID.box = document.createElement('div'));
      box.id = 'vidBox'; box.style.cssText = 'position:absolute;left:0;top:0;right:0;bottom:0;pointer-events:none;overflow:hidden;z-index:1';
      const n = sh.STEREO ? 2 : 1;
      for (let i = 0; i < n; i++) {
        const eye = document.createElement('div'), hold = document.createElement('div'), slot = document.createElement('div');
        eye.style.cssText = 'position:absolute;top:0;bottom:0;overflow:hidden;' + (n === 2 ? 'width:50%;left:' + (i ? '50%' : '0') : 'left:0;right:0');
        hold.style.cssText = 'position:absolute;left:0;top:0;width:' + VID.W + 'px;height:' + VID.H + 'px;transform-origin:50% 50%;visibility:hidden;background:#000;border-radius:6px;overflow:hidden;will-change:transform';
        hold.appendChild(slot); eye.appendChild(hold); box.appendChild(eye); VID.eyes.push({ eye, hold, slot });
      }
      document.getElementById('vreView').appendChild(box);
      sharpen();
      const P0 = () => { const a = VID.players[0]; return a && a.playVideo ? a : null; };
      const B = (id, col, row, label, select) => ({ id, x: 30 + col * 312, y: 125 + row * 120, w: 290, h: 100, label, select });
      // the bar along the top: how far through the video is; pinch on it and turn your head to wind through it
      const clock = (s) => { s = Math.max(0, Math.round(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
      const span = () => { const a = P0(); let d = 0, t = 0; try { d = a && a.getDuration ? a.getDuration() || 0 : 0; t = a ? a.getCurrentTime() || 0 : 0; } catch (e) {} return [VID.windTo != null && performance.now() - VID.windAt < 1500 ? VID.windTo : t, d]; };
      const bar = { id: 'wind', x: 30, y: 30, w: 1226, h: 75, label: () => { const s = span(); return s[1] ? clock(s[0]) + ' of ' + clock(s[1]) : 'Pinch here and turn your head to wind'; }, value: () => { const s = span(); return s[1] ? Math.max(0, Math.min(1, s[0] / s[1])) : 0; },
        slide(f) { const a = P0(), s = span(); if (!a || !s[1]) return; VID.windTo = Math.max(0, Math.min(s[1] - 1, f * s[1])); VID.windAt = performance.now(); if (VID.windAt - (VID.windSent || 0) > 220) { VID.windSent = VID.windAt; a.seekTo(VID.windTo, true); } clearTimeout(VID.windT); VID.windT = setTimeout(() => { const p = P0(); if (p && VID.windTo != null) p.seekTo(VID.windTo, true); }, 260); } }; // (the player is told at most four times a second while winding, and once more where the winding stopped)
      const from = () => { const v = REC.st.cur, c = v && REC.T.ch[v.ch]; return VID.auto && c ? 'From ' + (c.name || 'this channel') + (c.follow ? ' (following)' : '') : ''; };
      const win = wins.open({ id: 'video', title: 'Video', w: 1.3, h: 0.8,
        draw(x, W) { wins.text(x, W, [VID.log.err || (VID.ready < VID.eyes.length ? 'Loading the video' : VID.title || ''), from()], { px: 44, y: 610 }); },
        spots: [bar,
          B('play', 0, 0, () => (VID.playing ? 'Pause' : 'Play'), () => { const a = P0(); if (!a) return; VID.userPaused = !!VID.playing; if (VID.playing) a.pauseVideo(); else { // Play also clears whatever the eyes were doing: both shown, both asked to play, five seconds before anything is judged
            VID.apart = false; VID.offAt = 0; VID.out = ''; VID.grace = performance.now() + 5000; VID.eyes.forEach((E) => { E.blank = false; }); VID.players.forEach((pl) => { try { pl.playVideo(); } catch (err) {} }); } }), // (userPaused: paused by the owner, not held for an advert)
          B('back', 1, 0, 'Back 10 s', () => { const a = P0(); if (a) a.seekTo(Math.max(0, a.getCurrentTime() - 10), true); }),
          B('fwd', 2, 0, 'On 10 s', () => { const a = P0(); if (a) a.seekTo(a.getCurrentTime() + 10, true); }),
          B('sound', 3, 0, () => (VID.sound ? 'Sound off' : 'Sound on'), () => { const a = P0(); if (!a) return; VID.sound = !VID.sound; if (VID.sound) { a.unMute(); a.setVolume(100); a.playVideo(); VID.log.sound = 'asked'; } else a.mute(); }),
          B('prev', 0, 1, 'Previous', () => { const a = P0(); if (!a) return; if (VID.list) a.previousVideo(); else a.seekTo(0, true); }),
          B('next', 1, 1, 'Next', () => { const a = P0(); if (!a) return; if (VID.list) a.nextVideo(); else if (VID.auto) advance('skip'); else sh.note(['One video only', 'Paste a playlist link, or add a', 'YouTube key for auto-play'], 2600); }),
          B('size', 2, 1, () => 'Size ' + (VID.half < 0.5 ? 'S' : VID.half < 0.65 ? 'M' : 'L'), () => { VID.half = VID.half < 0.5 ? 0.56 : VID.half < 0.65 ? 0.7 : 0.42; VRE.store.set('vrHomeVideoSize2', VID.half); }),
          B('close', 3, 1, 'Close', () => closeVideo()),
        ].concat(auto ? [
          Object.assign(B('more', 0, 2, 'More like this', () => { const v = REC.st.cur; REC.went('more', 1); sh.note(v && v.chName ? ['Following', v.chName] : 'Noted', 1800); win.redraw(); }), { w: 446 }),
          Object.assign(B('less', 2, 2, 'Less like this', () => { sh.note('Noted: less of that', 1500); advance('less'); }), { x: 498, w: 446 }),
        ] : []).concat([
          // the room round the screen, changed from here: your own room, your room dimmed, or the dusk sky (the Surroundings window has the fine dial)
          B('room', 3, 2, () => 'Room: ' + (room ? room.label() : '-'), () => { const said = room && room.step(); if (said) sh.note(said, 1300); win.redraw(); }),
          Object.assign(B('qual', 0, 3, () => 'Picture: ' + QUAL[VID.q][0], () => { const a = P0(); let t = 0; try { t = a ? a.getCurrentTime() || 0 : 0; } catch (err) {} const nq = (VID.q + 1) % 3; store.set('vrHomeVideoQ', nq); VID.resume = { id: (REC.st.cur && REC.st.cur.id) || '', t }; sh.note(['Picture: ' + QUAL[nq][0], 'Loading it again'], 2200); const fw = VID.fromWall; closeVideo(true); VID.fromWall = fw; openVideo(); }), { w: 394 }),
          Object.assign(B('sharp', 2, 3, () => 'Sharpen: ' + (VID.sharp ? 'on' : 'off'), () => { VID.sharp = !VID.sharp; store.set('vrHomeVideoSharp', VID.sharp); sharpen(); win.redraw(); }), { x: 438, w: 394 }),
          // a black strip down the video's left: each pinch slides the picture 10 more of its points to the left, then round to none
          Object.assign(B('edge', 3, 3, () => 'Edge: ' + VID.edge, () => { VID.edge = VID.edge + EDGE_STEP > EDGE_MAX ? 0 : VID.edge + EDGE_STEP; store.set('vrHomeVideoEdge' + VID.q, VID.edge); fitNotch(); sh.note(VID.edge ? ['Edge ' + VID.edge, 'Pinch again if the black strip is still there'] : 'Edge: none', 1600); win.redraw(); }), { x: 846, w: 380 }),
        ]) });
      VID.win = win;
      // The screen opens in front of you, its middle where you are looking (kept between a little below and a little
      // above level), not where its window was last left: on the phone (29 Nov 2026) it had been left far down, opened
      // there by itself, and could not be found. Setting straight ahead again (Recenter) brings it back in front too.
      const inFront = () => {
        const f = new THREE.Vector3(); sh.camera.getWorldDirection(f);
        const up = Math.max(-8, Math.min(18, Math.asin(Math.max(-1, Math.min(1, f.y))) * 180 / Math.PI)) * Math.PI / 180;
        win.yaw = Math.atan2(f.x, -f.z);
        win.pitch = up - (Math.atan((0.8 * (win.s || 1) * 0.4) / 2 / 1.5) + Math.atan(VID.half * 0.5625) + 0.035);
      };
      inFront(); VID.inFront = inFront;
      // An iPhone in Low Power Mode draws 30 pictures a second and will not start a video by itself: said here, where it matters
      if (sh.perf && sh.perf.ft > 30 && sh.perf.ft < 37) setTimeout(() => { if (VID.on) sh.note(['Low Power Mode looks to be on', 'Videos may not start: switch it off'], 5000); }, 1200);
      const make = () => {
        if (!VID.on) return;
        VID.eyes.forEach((E, i) => {
          const vars = { playsinline: 1, controls: 0, rel: 0, fs: 0, disablekb: 1, mute: 1, autoplay: 1, iv_load_policy: 3 };
          if (list) { vars.listType = 'playlist'; vars.list = list; }
          if (resume && resume.t > 3) vars.start = Math.floor(resume.t);
          const opts = { width: VID.W + notch() + (VID.edge || 0), height: VID.H, playerVars: vars }; if (id) opts.videoId = id;
          VID.players[i] = new YT.Player(E.slot, Object.assign(opts, {
            events: {
              onReady(ev) { VID.ready++; VID.log.ready++; fitNotch(); try { ev.target.mute(); ev.target.playVideo(); } catch (e) {} if (win.redraw) win.redraw(); },
              onStateChange(ev) { if (i === 0) { VID.playing = ev.data === 1; if (ev.data === 1) VID.userPaused = false; if (VID.playing) VID.log.played = true; if (ev.data === 0 && VID.auto) advance('end'); if (win.redraw) win.redraw(); } }, // (0: the video played out: on to the next)
              onError(ev) { VID.log.err = ev.data === 101 || ev.data === 150 ? 'This video may only be played on YouTube itself' : ev.data === 100 ? 'This video was not found' : 'The video did not play (' + ev.data + ')'; if (win.redraw) win.redraw(); if (i === 0 && VID.auto) { clearTimeout(VID.badT); VID.badT = setTimeout(() => { if (VID.on) advance('bad'); }, 1200); } }, // (auto-play: one that will not play is set aside and the next tried)
            } }));
        });
        // the right-hand player follows the left: same state, and pulled back in step when it drifts a quarter of a second
        VID.timer = setInterval(() => {
          fitNotch(); // (the phone may have been turned the other way up since)
          const a = VID.players[0], b = VID.players[1];
          if (!a || !a.getPlayerState) return;
          const st = a.getPlayerState();
          if (st === 1 && VID.near && win.redraw) win.redraw(); // (the bar moves on while the buttons are in use)
          if (VID.sound && VID.log.sound === 'asked' && st === 1) VID.log.sound = a.isMuted && a.isMuted() ? 'refused' : 'on';
          try { const d = a.getVideoData ? a.getVideoData() || {} : {}, t = d.title || ''; if (t !== VID.title) { VID.title = t; VID.log.err = ''; if (win.redraw) win.redraw(); }
            if (VID.auto && t && REC.st.cur && (!d.video_id || d.video_id === REC.st.cur.id) && REC.meta(t, d.author || '') && win.redraw) win.redraw(); } catch (e) {} // (the film's name, under the buttons; and into the profile, when that is all that is known of it)
          // "channels like it": a video from a channel not yet followed that has held attention for 45 seconds is offered, once
          if (VID.auto && st === 1) { const v = REC.st.cur, c = v && REC.T.ch[v.ch]; if (c && !c.follow && !VID.asked[v.ch] && a.getCurrentTime() > 45) { VID.asked[v.ch] = true; sh.note(['This is from ' + (c.name || 'a new channel'), 'Pick More like this to follow it'], 4500); } }
          if (!b || !b.getPlayerState) return;
          if (VID.list && a.getPlaylistIndex && b.playVideoAt && a.getPlaylistIndex() >= 0 && a.getPlaylistIndex() !== b.getPlaylistIndex()) { b.playVideoAt(a.getPlaylistIndex()); return; } // (the same film of the list in both eyes)
          // ---- the same picture in both eyes ----
          // The two players are separate, and YouTube may give one of them an advert and not the other; or one may
          // simply fail to start (an iPhone in Low Power Mode will not start a video by itself). The player does not
          // say which. An earlier version paused the good eye to wait for the other; on the phone (29 Nov 2026, Low
          // Power Mode, after an advert) that left one eye on a still picture and the other blank for good, and no
          // button helped. So now NOTHING IS PAUSED here, and nothing can be left waiting:
          //   - an eye is "out" when it is not playing (unstarted, loading, cued, or the left one paused by nobody
          //     here), or says it is playing while its clock stands still and the other's runs;
          //   - one eye out, for a second (two and a half if it is only loading): for the first 20 seconds the eye
          //     that is out is the one shown and the playing eye is hidden, since it is most likely an advert, which
          //     should be seen; after 20 seconds it is taken to be stuck, and the playing eye is shown instead;
          //   - both out: the left eye, which has the sound, is shown;
          //   - an eye that is out is asked to play every two seconds;
          //   - when neither is out, both are shown and the right is brought to the left's moment.
          const now2 = performance.now(), tA = a.getCurrentTime() || 0, tB = b.getCurrentTime() || 0, sB = b.getPlayerState(), E0 = VID.eyes[0], E1 = VID.eyes[1];
          const mv = (VID.mv = VID.mv || [{ t: -1, at: 0, run: 0 }, { t: -1, at: 0, run: 0 }]);
          [tA, tB].forEach((t, i) => { const m = mv[i], d = t - m.t; if (d > 0.04 && d < 1.5) { if (++m.run >= 2) m.at = now2; } else m.run = 0; m.t = t; }); // (a clock "runs" when it has gone forward by small steps twice in a row; a jump is not running)
          const movA = now2 - mv[0].at < 1000, movB = now2 - mv[1].at < 1000, idle = (s) => s === -1 || s === 3 || s === 5;
          const aOut = idle(st) || st === 2 || (st === 1 && !movA && movB), bOut = idle(sB) || (sB === 1 && !movB && movA); // (the right eye paused is no sign: only the follower below pauses it, and starts it again)
          const slow = !aOut ? sB === 3 : !bOut ? st === 3 : false; // (only loading: given longer before anything is done)
          const off = !VID.userPaused && now2 > (VID.grace || 0) && (aOut || bOut);
          if (off) VID.offAt = VID.offAt || now2; else VID.offAt = 0;
          const since = off ? now2 - VID.offAt : 0;
          if (off && since > (slow ? 2500 : 900)) {
            if (!VID.apart) { VID.apart = true; VID.log.adverts = (VID.log.adverts || 0) + 1; VID.told = false; }
            const stuck = since > (VID.switchMs || 20000);
            VID.out = aOut && bOut ? 'ab' : aOut ? 'a' : 'b';
            if (aOut && bOut) { E0.blank = false; E1.blank = true; }
            else if (aOut) { E0.blank = stuck; E1.blank = !stuck; }
            else { E1.blank = stuck; E0.blank = !stuck; }
            if (stuck && !VID.told) { VID.told = true; VID.log.stuck = (VID.log.stuck || 0) + 1; sh.note(aOut && bOut ? ['The video has not started', 'Low Power Mode stops it: switch it off'] : ['One eye has not started', 'Showing the other'], 4000); }
            if (now2 - (VID.nudgeAt || 0) > 2000) { VID.nudgeAt = now2; try { if (aOut) a.playVideo(); if (bOut) b.playVideo(); } catch (err) {} }
            return;
          }
          if (VID.apart && !off) { // neither is out: together again
            VID.apart = false; VID.out = ''; E0.blank = false; E1.blank = false; mv[0].at = mv[1].at = now2; VID.grace = now2 + 3000; // (three seconds before anything is judged again: the jump below sets a player loading)
            if (Math.abs(tA - tB) > 0.6) b.seekTo(tA + 0.05, true);
            if (b.getPlayerState() !== 1 && st === 1) b.playVideo();
            return;
          }
          if (!VID.apart) { VID.out = ''; if (E0) E0.blank = false; if (E1) E1.blank = false; }
          if (off) return; // (not yet a second: wait and see)
          // In step to a sixteenth of a second. A small drift is closed by running the right eye a little fast or
          // slow (it is silent, so that cannot be heard, and nothing stops to reload); only a large one is jumped.
          const rate = (r) => { if (VID.rate !== r && b.setPlaybackRate) { try { b.setPlaybackRate(r); } catch (err) {} VID.rate = r; } };
          if (st === 1) {
            if (sB !== 1) b.playVideo();
            const d = tA - tB;
            if (Math.abs(d) > 0.6) { b.seekTo(tA + 0.05, true); rate(1); VID.log.jumps = (VID.log.jumps || 0) + 1; }
            else if (Math.abs(d) > 0.06) rate(d > 0 ? 1.25 : 0.75);
            else rate(1);
          } else if (st === 2 && sB === 1) b.pauseVideo();
        }, 250);
      };
      if (auto) (REC.on() ? REC.fill(id === VID_FIRST ? '' : id) : Promise.resolve()).then(() => { const v = REC.T.pool.find((p) => p.id === id); REC.began(v || { id }); if (VID.on && win.redraw) win.redraw(); if (REC.st.err) VID.log.err = 'Auto-play: ' + REC.st.err; });
      withYT(make, () => { VID.log.err = 'YouTube could not be reached'; if (win.redraw) win.redraw(); });
    }
    // YouTube's player library, loaded once; then(fn) when it is there
    function withYT(fn, fail) {
      if (window.YT && window.YT.Player) { fn(); return; }
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => { if (prev) prev(); fn(); };
      if (!document.getElementById('ytApi')) { const s = document.createElement('script'); s.id = 'ytApi'; s.src = 'https://www.youtube.com/iframe_api'; s.onerror = () => { if (fail) fail(); }; document.head.appendChild(s); }
    }
    // A pasted playlist, turned into cards. Without a key the only thing that will say what is in a playlist is the
    // player itself: a small one is made out of sight with the list cued (not played), asked for the list's video
    // ids, and thrown away. Asked again for the same list at most every six hours.
    function fetchList(listId, done) {
      if (!listId || VID.listBusy || Date.now() - (REC.T.fetched['list:' + listId] || 0) < 6 * 36e5) return false;
      VID.listBusy = true;
      const box = document.createElement('div'); box.style.cssText = 'position:fixed;left:-4000px;top:0;width:200px;height:113px;overflow:hidden;visibility:hidden;pointer-events:none';
      const slot = document.createElement('div'); box.appendChild(slot); document.body.appendChild(box);
      let pl = null, tries = 0;
      const end = (ids) => { VID.listBusy = false; try { if (pl && pl.destroy) pl.destroy(); } catch (err) {} box.remove(); const n = ids ? REC.addList(listId, ids) : 0; VID.log.list = (ids ? ids.length : 0) + ' videos read from the playlist, ' + n + ' new'; if (!ids) VID.log.list = 'the playlist could not be read'; if (done) done(n); };
      withYT(() => {
        pl = new YT.Player(slot, { width: 200, height: 113, playerVars: { listType: 'playlist', list: listId, playsinline: 1, mute: 1, autoplay: 0 }, events: {
          onReady() { const poll = setInterval(() => { let ids = null; try { ids = pl.getPlaylist && pl.getPlaylist(); } catch (err) {} if (ids && ids.length) { clearInterval(poll); end(ids); } else if (++tries > 24) { clearInterval(poll); end(null); } }, 300); },
          onError() { end(null); } } });
      }, () => end(null));
      return true;
    }
    // ---------- the wall: videos to choose from, as a wall of pictures ----------
    // Three shelves: Up next (what the choosing rule would play, best first), Watch again (what has been watched,
    // latest first) and Following (videos of followed channels, newest first), six to a page. A card is the video's
    // picture, its name and its maker; pinch it and it plays on the screen. Closing the screen comes back here.
    // The pictures are YouTube's own small ones (i.ytimg.com), drawn into the window; if the phone will not let a
    // page use them, a card shows a plain panel with the name instead. What is on the shelves is the profile: with
    // no key, only what has been watched or added by link; with a key, the makers' newest and videos like them.
    const thumbs = {};
    const thumb = (id, again) => {
      let t = thumbs[id];
      if (!t) {
        t = thumbs[id] = { img: new Image(), ok: false, bad: false };
        t.img.crossOrigin = 'anonymous';
        t.img.onload = () => { t.ok = true; VID.log.thumbs = (VID.log.thumbs || 0) + 1; again(); };
        t.img.onerror = () => { t.bad = true; VID.log.thumbsBad = (VID.log.thumbsBad || 0) + 1; };
        t.img.src = 'https://i.ytimg.com/vi/' + id + '/mqdefault.jpg';
      }
      return t;
    };
    const WALL = { tab: 'next', page: 0 };
    const shelf = (tab) => {
      const now = Date.now(), T = REC.T, seen = (v) => T.seen.indexOf(v.id) >= 0, ok = T.pool.filter((v) => !v.bad);
      let list = tab === 'again' ? ok.filter(seen).sort((a, b) => String(b.last || '').localeCompare(String(a.last || '')))
        : tab === 'follow' ? ok.filter((v) => T.ch[v.ch] && T.ch[v.ch].follow).sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')))
        : REC.fresh().map((v) => [REC.score(v, now), v]).sort((a, b) => b[0] - a[0]).map((r) => r[1]);
      if (tab === 'next') { // the link pasted on the start page comes first, and a free film when there is nothing at all
        const pasted = vidId(store.get('vrHomeVideo', ''));
        if (pasted && !list.some((v) => v.id === pasted)) list = [T.pool.find((v) => v.id === pasted) || { id: pasted, title: 'The video you pasted' }].concat(list);
        if (!list.length && !ok.length) list = [{ id: VID_FIRST, title: 'Big Buck Bunny (a free film, to try the screen)', chName: 'Blender Foundation' }];
      }
      return list;
    };
    function playFromWall(id) {
      const w = wins.get('wall'); if (w) w.close();
      if (VID.on) closeVideo(true);
      VID.resume = { id, t: 0, single: true }; VID.fromWall = true; openVideo();
    }
    function openWall() {
      const had = wins.get('wall'); if (had) { had.close(); return null; }
      const PER = 6, pages = () => Math.max(1, Math.ceil(shelf(WALL.tab).length / PER));
      const tab = (id, x, w, label) => ({ id: 'tab-' + id, x, y: 20, w, h: 78, label: () => label, select() { WALL.tab = id; WALL.page = 0; win.redraw(); }, paint(c, sp) { if (WALL.tab === id) { c.fillStyle = 'rgba(255,216,138,0.9)'; c.fillRect(sp.x + 18, sp.y + sp.h - 9, sp.w - 36, 5); } } });
      const lines = (c, text, max, n) => { const words = String(text || '').split(/\s+/), out = []; let cur = ''; words.forEach((wd) => { const t = cur ? cur + ' ' + wd : wd; if (c.measureText(t).width > max && cur) { out.push(cur); cur = wd; } else cur = t; }); if (cur) out.push(cur); if (out.length > n) { out.length = n; out[n - 1] = out[n - 1].replace(/.{0,3}$/, '') + '...'; } return out; };
      const card = (i) => ({ id: 'card' + i, x: 30 + (i % 3) * 515, y: 118 + Math.floor(i / 3) * 400, w: 495, h: 384,
        select() { const v = shelf(WALL.tab)[WALL.page * PER + i]; if (v) playFromWall(v.id); },
        paint(c, sp, hot) {
          const v = shelf(WALL.tab)[WALL.page * PER + i];
          if (!v) { c.clearRect(sp.x - 3, sp.y - 3, sp.w + 6, sp.h + 6); c.fillStyle = 'rgba(8,13,26,0.92)'; c.fillRect(sp.x - 3, sp.y - 3, sp.w + 6, sp.h + 6); return; } // (an empty place on the shelf: no card)
          const t = thumb(v.id, () => { const w = wins.get('wall'); if (w) w.redraw(); }), px = sp.x + 8, py = sp.y + 8, pw = sp.w - 16, ph = Math.round(pw * 9 / 16);
          if (t.ok) { try { c.drawImage(t.img, px, py, pw, ph); } catch (err) { t.ok = false; t.bad = true; } }
          if (!t.ok) { c.fillStyle = 'rgba(127,200,255,0.16)'; c.fillRect(px, py, pw, ph); c.fillStyle = INK2; c.font = (VRE.type ? VRE.type.font(700, 90) : '700 90px system-ui, sans-serif'); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('▶', px + pw / 2, py + ph / 2); }
          if (REC.T.seen.indexOf(v.id) >= 0) { c.fillStyle = 'rgba(8,13,26,0.78)'; c.fillRect(px, py + ph - 44, 170, 44); c.fillStyle = INK2; c.font = (VRE.type ? VRE.type.font(600, 36) : '600 36px system-ui, sans-serif'); c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText('Watched', px + 12, py + ph - 21); }
          // (words: 44 points on a wall drawn a quarter larger than its canvas, about 2.1 degrees: near the 2.3 that reads easily, the most that fits two lines to a card)
          c.fillStyle = INK2; c.font = (VRE.type ? VRE.type.font(600, 44) : '600 44px system-ui, sans-serif'); c.textAlign = 'left'; c.textBaseline = 'top';
          const tl = lines(c, v.title || 'A video (named when it plays)', pw - 8, 2);
          tl.forEach((ln, k) => c.fillText(ln, px + 4, py + ph + 6 + k * 48));
          if (v.chName && tl.length < 2) { c.fillStyle = 'rgba(233,238,245,0.66)'; c.font = (VRE.type ? VRE.type.font(500, 38) : '500 38px system-ui, sans-serif'); c.fillText(lines(c, v.chName, pw - 8, 1)[0] || '', px + 4, py + ph + 6 + 50); }
        } });
      const INK2 = '#e9eef5';
      const win = wins.open({ id: 'wall', title: 'Videos', w: 2.0, h: 1.275, px: 800,
        draw(c, W) {
          const n = shelf(WALL.tab).length;
          c.fillStyle = 'rgba(233,238,245,0.7)'; c.font = (VRE.type ? VRE.type.font(500, 40) : '500 40px system-ui, sans-serif'); c.textAlign = 'right'; c.textBaseline = 'middle';
          c.fillText(n ? (WALL.page + 1) + ' of ' + pages() : '', 1240, 59);
          if (!n) wins.text(c, W, WALL.tab === 'again' ? ['Nothing watched yet.'] : WALL.tab === 'follow' ? ['No channels followed yet.', 'Pick More like this while a video plays.'] : ['Nothing is lined up.', 'Add links to your profile file, or a', 'YouTube key, on the start page.'], { px: 50, y: 330 });
        },
        spots: [tab('next', 30, 300, 'Up next'), tab('again', 345, 360, 'Watch again'), tab('follow', 720, 300, 'Following'),
          { id: 'prev', x: 1260, y: 20, w: 150, h: 78, label: '‹', select() { WALL.page = (WALL.page - 1 + pages()) % pages(); win.redraw(); } },
          { id: 'next', x: 1420, y: 20, w: 150, h: 78, label: '›', select() { WALL.page = (WALL.page + 1) % pages(); win.redraw(); } },
        ].concat([0, 1, 2, 3, 4, 5].map(card)) });
      VID.log.wall = (VID.log.wall || 0) + 1;
      fetchList(vidList(store.get('vrHomeVideo', '')), () => { const w = wins.get('wall'); if (w) w.redraw(); }); // (a pasted playlist's videos become cards, in its order)
      if (REC.on() && REC.fresh().length < 6) REC.fill('').then(() => { const w = wins.get('wall'); if (w) w.redraw(); }); // (with a key: the followed makers' newest are fetched as the wall opens)
      return win;
    }
    // each picture: where the screen is in the room (above its window, so moving the window moves the screen), and so where each eye's player goes
    const vq = new THREE.Quaternion(), vc = new THREE.Vector3(), vu = new THREE.Vector3();
    function placeVideo() {
      const w = wins.get('video');
      if (!w) { closeVideo(true); return; } // (its window was closed from outside, by its own dot or by Home: no going back to the wall)
      if (sh.head.jumped && VID.inFront) VID.inFront(); // (straight ahead was set again: the screen comes with it)
      // The window of buttons is small while it is not being used, so the screen has the room, and grows to full size as
      // the ring comes near it (within 13 degrees; it stays grown until the ring is 20 degrees off). It grows downwards:
      // its top edge stays where it was, so the screen above it never moves.
      const halfH = (k) => Math.atan(((w.h || 0.45) * (w.s || 1) * k) / 2 / 1.5), pd = w.pitch - (halfH(VID.shrink) - halfH(0.4)); // (pd: where the window is drawn)
      sh.camera.getWorldDirection(vu);
      // "Near" is the window's own patch of the view, with a little to spare at the sides and below, and nothing to
      // spare above: above its top edge is the screen, and looking at the lower part of the picture (the captions)
      // must not keep the buttons awake (the phone, 29 Nov: "the buttons still stay when focusing just on the video").
      { const D2 = Math.PI / 180, cy = Math.atan2(vu.x, -vu.z), cp = Math.asin(Math.max(-1, Math.min(1, vu.y))), dy = Math.abs(((cy - w.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
        const halfW = Math.atan((1.3 * (w.s || 1) * VID.shrink) / 2 / 1.5), top = w.pitch + halfH(0.4), bottom = pd - halfH(VID.shrink), slack = (VID.near ? 5 : 2) * D2;
        VID.near = dy < halfW + slack && cp < top + (VID.near ? 1 : -0.5) * D2 && cp > bottom - slack - 3 * D2; }
      { const tn = performance.now(), dt = Math.min(200, tn - (VID.lastT || tn)); VID.lastT = tn; VID.shrink += ((VID.near ? 1 : 0.4) - VID.shrink) * (1 - Math.exp(-dt / 80)); } // (eased by the clock, not by the picture count: the same third of a second on a slow phone as on a fast one)
      if (w.g) { w.g.position.set(Math.sin(w.yaw) * Math.cos(pd) * 1.5, Math.sin(pd) * 1.5, -Math.cos(w.yaw) * Math.cos(pd) * 1.5); w.g.lookAt(0, 0, 0); w.g.scale.setScalar((w.s || 1) * VID.shrink); w.g.updateMatrixWorld(true); }
      // The buttons go away when left alone: two seconds after the ring was last on them or a pinch was last made,
      // with the video playing, they fade out over a second and a half, and cannot be picked once gone. Looking at where
      // they were, or pinching, brings them back at once. While the video is paused they stay.
      {
        const tf = performance.now(), dtf = Math.min(200, tf - (VID.lastF || tf)); VID.lastF = tf;
        if (VID.near || sh.hand.pinch || !VID.playing || VID.busyAt == null) VID.busyAt = tf;
        const want = tf - VID.busyAt > 2000 ? 0 : 1;
        VID.fade = VID.fade == null ? 1 : VID.fade + (want - VID.fade) * (1 - Math.exp(-dtf / (want ? 70 : 450))); // (back in a blink; away in a second and a half)
        if (want && VID.fade > 0.995) VID.fade = 1; if (!want && VID.fade < 0.02) VID.fade = 0;
        if (w.g) {
          const each = (fn) => w.g.traverse((o) => { const m = o.material; if (m && m.opacity != null) fn(m); });
          if (VID.fade < 1) { if (!VID.dim) { each((m) => { m.userData.op = m.opacity; m.userData.tr = m.transparent; m.transparent = true; }); VID.dim = true; } each((m) => { m.opacity = (m.userData.op == null ? 1 : m.userData.op) * VID.fade; }); }
          else if (VID.dim) { each((m) => { if (m.userData.op != null) { m.opacity = m.userData.op; m.transparent = !!m.userData.tr; m.needsUpdate = true; } }); VID.dim = false; }
          w.g.visible = VID.fade > 0;
        }
        const shownNow = VID.fade > 0; if (shownNow !== VID.btns) { VID.btns = shownNow; if (opts && opts.onFade) opts.onFade(shownNow); } // (the page hides its own buttons with them)
      }
      VID.off = halfH(0.4) + Math.atan(VID.half * 0.5625) + 0.035; // (the small window's half, half the screen, and a gap: fixed, whatever the window is doing)
      const yaw = w.yaw, pitch = w.pitch + VID.off, dir = (p, out) => out.set(Math.sin(yaw) * Math.cos(p), Math.sin(p), -Math.cos(yaw) * Math.cos(p));
      vq.copy(sh.camera.quaternion).invert();
      dir(pitch, vc).applyQuaternion(vq); dir(pitch + 0.05, vu).applyQuaternion(vq);
      const front = vc.z < -0.25 && vu.z < -0.2, vx = front ? vc.x / -vc.z : 0, vy = front ? vc.y / -vc.z : 0;
      const roll = front ? Math.atan2(vu.x / -vu.z - vx, vu.y / -vu.z - vy) : 0, L = sh.lens, S = sh.S;
      // Smooth before sharp (the phone, 29 Nov 2026: with Sharpen on, the view "stays slow" for as long as the screen is
      // near the edge of it). The sharpening is worked out by the browser over the whole player, again whenever the
      // player is drawn at a new size, and towards the edge of a lens the size changes with every small movement of the
      // head; at the middle it hardly changes at all. So it is on only while the screen is being looked at: it rests
      // once the middle of the screen is 23 degrees from the middle of the view, and comes back, after four tenths of a
      // second, within 18. One switch each way, not one at every picture.
      { const r = front ? Math.hypot(vx, vy) : 9, tn = performance.now(), want = r < (VID.sharpNow ? 0.42 : 0.32);
        if (want === VID.sharpNow) VID.sharpAt = tn; else if (!want || tn - VID.sharpAt > 400) { VID.sharpNow = want; VID.sharpAt = tn; VID.log.rests = (VID.log.rests || 0) + (want ? 0 : 1); if (VID.sharpen) VID.sharpen(); } }
      VID.eyes.forEach((E, i) => {
        const side = VID.eyes.length === 2 ? (i ? 1 : -1) : 0, vxe = vx - side * (0.032 / 2.2); // (each eye sees a screen 2.2 m off a little to its own side)
        let x, y, unit, s = 1, off = 0;
        if (side && L.on && L.place && L.unit) { const p = L.place(vxe, vy, side); x = p.x; y = p.y; s = p.s; unit = L.unit; off = i ? S.w / 2 : 0; }
        else { const tanH = Math.tan((sh.camera.fov * Math.PI) / 360), ew = side ? S.w / 2 : S.w; unit = S.h / 2 / tanH; x = ew / 2 + vxe * unit; y = S.h / 2 - vy * unit; }
        // (in: once shown, a screen stays shown a little further out than where it comes back, so a head held at the limit does not switch it on and off at every picture)
        const k = (2 * VID.half * unit * s) / VID.W, show = front && Math.hypot(vxe, vy) < (E.in ? 1.0 : 0.93) && VID.ready > i && !E.blank; // (blank: this eye is held back while the other plays out an advert)
        E.in = show;
        const vis = show ? 'visible' : 'hidden'; if (E.hold.style.visibility !== vis) E.hold.style.visibility = vis;
        if (show) E.hold.style.transform = 'translate(' + (x - off - VID.W / 2).toFixed(1) + 'px,' + (y - VID.H / 2).toFixed(1) + 'px) rotate(' + roll.toFixed(4) + 'rad) scale(' + k.toFixed(4) + ')';
        E.at = show ? { x: x, y: y, k: k } : null;
      });
    }
    return { VID, REC, WALL, shelf, fetchList, vidId, vidList, open: openVideo, close: closeVideo, place: placeVideo, wall: openWall, attach(s, w) { sh = s; wins = w; } };
  };
