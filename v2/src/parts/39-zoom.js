  // ---------- the camera's zoom and focus: ask what the phone offers, and ease the zoom (2.94.0) ----------
  // (Why: a hand at arm's length is small in a wide camera picture; if the phone lets the page zoom its camera, the
  // hand finder could see more of it. Phones differ a lot, and iPhone Safari may offer neither zoom nor focus, so this
  // part first asks, reports what it was told, and never guesses. It never throws: a missing question, a missing zoom
  // or a refused request is counted and shown in the report, not raised.)
  //   const Z = VRE.camZoom(track)   track: the camera's picture track (stream.getVideoTracks()[0])
  //   Z.probe()          what the camera offers: { zoom: {min,max,step,now} | null, focus: {modes, distance} | null, label, w, h }
  //   Z.set(target, nowMs)   target is a factor (1 = fully zoomed out); eased with a 0.6 s time constant, asked for at most 4 times a second
  //   Z.factor()         the last zoom the camera accepted, as a factor (1 when no zoom is offered)
  //   Z.line()           one plain sentence for the report; Z.applied, Z.refused are the counts
  VRE.camZoom = function (track) {
    const Z = { applied: 0, refused: 0, pending: false, last: null, at: 0, want: null, wantAt: null, focusAsked: false, caps: null };
    const ask = (fn) => { try { return (track && typeof track[fn] === 'function' && track[fn]()) || {}; } catch (e) { return {}; } };
    Z.probe = () => {
      const c = ask('getCapabilities'), s = ask('getSettings'), z = c.zoom, f = c.focusDistance;
      const zoom = z && typeof z.max === 'number' && typeof z.min === 'number' ? { min: z.min, max: z.max, step: z.step > 0 ? z.step : 0.1, now: typeof s.zoom === 'number' ? s.zoom : z.min } : null;
      const modes = Array.isArray(c.focusMode) ? c.focusMode.slice() : [];
      const focus = modes.length || f ? { modes, distance: f && typeof f.min === 'number' ? { min: f.min, max: f.max } : null } : null;
      Z.caps = { zoom, focus, label: (track && track.label) || '', w: s.width || 0, h: s.height || 0 };
      return Z.caps;
    };
    const caps = () => Z.caps || Z.probe();
    // the last zoom the camera accepted (not the one wanted), so the finder knows what the picture really covers
    Z.factor = () => { const zm = caps().zoom; return zm && zm.min > 0 ? (Z.last == null ? zm.now : Z.last) / zm.min : 1; };
    Z.set = (target, nowMs) => {
      const zm = caps().zoom; if (!zm || !track || typeof track.applyConstraints !== 'function' || !(zm.min > 0)) return;
      const f = Math.max(1, Math.min(zm.max / zm.min, +target || 1)), goal = f * zm.min;
      // ease: the wanted zoom moves toward the goal, a little each look (so the picture does not jump)
      const dt = Z.wantAt != null ? Math.max(0, Math.min(1, (nowMs - Z.wantAt) / 1000)) : 0; if (Z.want == null) Z.want = Z.last == null ? zm.now : Z.last;
      Z.want += (goal - Z.want) * (1 - Math.exp(-dt / 0.6)); Z.wantAt = nowMs;
      const v = Math.max(zm.min, Math.min(zm.max, Math.round(Z.want / zm.step) * zm.step)), cur = Z.last == null ? zm.now : Z.last;
      if (Z.pending || nowMs - Z.at < 250 || Math.abs(v - cur) < 1e-6) return;
      const adv = { zoom: v }; /* (focus 'continuous' is asked for once only, with the first zoom that is sent) */
      const fm = caps().focus; if (!Z.focusAsked && fm && fm.modes.indexOf('continuous') >= 0) { adv.focusMode = 'continuous'; Z.focusAsked = true; }
      Z.pending = true; Z.at = nowMs;
      let p; try { p = track.applyConstraints({ advanced: [adv] }); } catch (e) { p = Promise.reject(e); }
      Promise.resolve(p).then(() => { Z.pending = false; Z.applied++; Z.last = v; }, () => { Z.pending = false; Z.refused++; });
    };
    Z.line = () => {
      const c = caps(), zm = c.zoom, f = c.focus;
      return 'zoom ' + (zm ? zm.min + ' to ' + zm.max + ' (now ' + +(+(Z.last == null ? zm.now : Z.last)).toFixed(2) + ')' /* (rounded: a zoom of 2.4000000000000004 is 2.4) */ : 'not offered') +
        ', focus: ' + (f ? (f.modes.length ? f.modes.join(' / ') : 'modes not listed') + (f.distance ? ', distance ' + f.distance.min + ' to ' + f.distance.max : '') : 'not offered') +
        ', lens: ' + (c.label || 'not named') + ', ' + (c.w || '?') + ' by ' + (c.h || '?') + ', refused ' + Z.refused;
    };
    return Z;
  };
