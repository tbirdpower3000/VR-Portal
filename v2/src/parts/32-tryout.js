  // ---------- try-out: going through what is new, one thing at a time ----------
  // (2.75.0.) New things are shipped to be tried on the phone, and by 1 Dec 2026 over forty were waiting, none of
  // them judged: each new one was being built on others nobody had looked at. This keeps the list where the owner
  // is, in the viewer. One thing is shown at a time: what it is, how to turn it on, what to look for. The owner goes
  // and tries it, comes back, and answers Good, Needs work or Remove; the next unanswered thing comes up. The
  // answers are kept on the phone and go out as one line of the report, which is read back into the project's
  // memory (`node .claude/skills/project-state/state.cjs answers "<that line>"`).
  // The list is tryout.json, written from STATE.md by the same tool, so the two cannot drift apart.
  //   const t = VRE.tryout();            t.load(list) with [{ id, thing, how, look }]; answers for things no longer listed are dropped
  //   t.now()        the thing in front: { id, thing, how, look, n, of, said } (said: 'keep' | 'tune' | 'remove' | '')
  //   t.say(v)       answer for the thing in front, and on to the next unanswered one
  //   t.step(by)     to the next or the one before, answered or not
  //   t.left, t.done, t.line()           how many are left, how many answered, and the report's line
  // It only keeps the list and the answers: it switches nothing on, for the things are too various.
  VRE.tryout = function (o) {
    o = o || {};
    const KEY = o.key || 'vrTryout', ok = { keep: 1, tune: 1, remove: 1 };
    const T = { list: [], i: 0, said: {}, answered: 0 };
    const keep = () => { try { store.set(KEY, { said: T.said, at: T.list[T.i] ? T.list[T.i].id : '' }); } catch (e) {} };
    const count = () => { T.done = T.list.filter((x) => ok[T.said[x.id]]).length; T.left = T.list.length - T.done; };
    T.load = (list) => {
      T.list = (Array.isArray(list) ? list : []).filter((x) => x && typeof x.id === 'string' && x.id && typeof x.thing === 'string').map((x) => ({ id: x.id, thing: x.thing, how: String(x.how || ''), look: String(x.look || '') }));
      let was = null; try { was = store.get(KEY, null); } catch (e) {}
      T.said = {}; if (was && was.said && typeof was.said === 'object') T.list.forEach((x) => { if (ok[was.said[x.id]]) T.said[x.id] = was.said[x.id]; }); /* (an answer for a thing that is no longer waiting has been taken into the project's memory, and is let go) */
      const at = was && was.at ? T.list.findIndex((x) => x.id === was.at) : -1, first = T.list.findIndex((x) => !T.said[x.id]);
      T.i = at >= 0 ? at : first >= 0 ? first : 0; count(); return T.list.length;
    };
    T.now = () => { const x = T.list[T.i]; return x ? { id: x.id, thing: x.thing, how: x.how, look: x.look, n: T.i + 1, of: T.list.length, said: T.said[x.id] || '' } : null; };
    T.step = (by) => { const n = T.list.length; if (!n) return null; T.i = (((T.i + (by < 0 ? -1 : 1)) % n) + n) % n; keep(); return T.now(); };
    T.say = (v) => { const x = T.list[T.i]; if (!x || !ok[v]) return null; T.said[x.id] = v; T.answered++; count();
      for (let k = 1; k <= T.list.length; k++) { const j = (T.i + k) % T.list.length; if (!T.said[T.list[j].id]) { T.i = j; break; } } /* (on to the next one not yet answered; when all are, it stays) */
      keep(); return T.now(); };
    T.line = () => { count(); const by = { keep: [], tune: [], remove: [] }; T.list.forEach((x) => { const v = T.said[x.id]; if (by[v]) by[v].push(x.id); });
      return 'Try-out: answered ' + T.done + ' of ' + T.list.length + (T.done ? ' :: ' + ['keep', 'tune', 'remove'].filter((k) => by[k].length).map((k) => k + ': ' + by[k].join('; ')).join(' | ') : ''); };
    count();
    return T;
  };
