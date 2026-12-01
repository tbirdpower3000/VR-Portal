  // ---------- the list of apps ----------
  // apps.json is a list of { name, icon, kind, url or app, color }: kind "page" opens a web page (a game), kind "window"
  // opens a window that the page itself provides, named by `app`. An entry that is not right is left out with a warning,
  // and the rest still load: adding an app never needs a change to the code.
  VRE.readApps = function (json) {
    const apps = [], skipped = [];
    (Array.isArray(json) ? json : json && Array.isArray(json.apps) ? json.apps : []).forEach((e, i) => {
      const why = !e || typeof e !== 'object' ? 'not an entry'
        : typeof e.name !== 'string' || !e.name.trim() ? 'no name'
        : e.kind !== 'page' && e.kind !== 'window' ? 'kind must be "page" or "window"'
        : e.kind === 'page' && (typeof e.url !== 'string' || !/^(https:\/\/|\.{0,2}\/|[\w-]+[\w./-]*(\?|#|$))/.test(e.url) || /^\s*javascript:/i.test(e.url)) ? 'a page needs a url (https, or a path on this site)'
        : e.kind === 'window' && (typeof e.app !== 'string' || !e.app) ? 'a window needs an app name'
        : '';
      if (why) { skipped.push({ index: i, name: e && e.name, why }); try { console.warn('apps.json: entry ' + i + ' left out (' + why + ')'); } catch (x) {} return; }
      // options (2.76.0): a game's own choices, shown on its card so they are made before it starts. Each is kept in the phone's storage under
      // the name the game itself reads: { key, label, default } is a switch (on or off); with choices: [[value, words], ...] it is one of a few.
      const options = (Array.isArray(e.options) ? e.options : []).filter((q) => q && typeof q.key === 'string' && /^[A-Za-z][A-Za-z0-9]{2,40}$/.test(q.key) && typeof q.label === 'string' && q.label.trim()).slice(0, 6).map((q) => { /* (at most six: three rows of two; four until 2.80.0) */
        const choices = Array.isArray(q.choices) ? q.choices.filter((c) => Array.isArray(c) && typeof c[0] === 'string' && c[0].length <= 20 && typeof c[1] === 'string' && c[1].trim()).slice(0, 4).map((c) => [c[0], c[1].trim().slice(0, 18)]) : null;
        return choices && choices.length > 1 ? { key: q.key, label: q.label.trim().slice(0, 14), choices, def: choices.some((c) => c[0] === q.default) ? q.default : choices[0][0] } : { key: q.key, label: q.label.trim().slice(0, 18), def: q.default === true }; });
      apps.push({ options, direct: e.direct === true, /* direct: picked, it opens at once, with no card first */ inside: e.inside === true, about: typeof e.about === 'string' ? e.about.trim().slice(0, 90) : '', name: e.name.trim().slice(0, 24), icon: typeof e.icon === 'string' && e.icon ? [...e.icon].slice(0, 2).join('') : e.name.trim()[0].toUpperCase(), kind: e.kind, url: e.url, app: e.app, color: /^#[0-9a-f]{6}$/i.test(e.color || '') ? e.color : '#35507a', group: typeof e.group === 'string' && /^[a-z]{1,12}$/.test(e.group) ? e.group : '' /* (group: which set of tiles it sits with on a home that groups them; left out, a page goes with the games and a window with the tools) */ });
    });
    return { apps, skipped };
  };
  VRE.loadApps = async function (url) {
    try { const r = await fetch(url, { cache: 'no-cache' }); if (!r.ok) throw new Error(r.status); return VRE.readApps(await r.json()); }
    catch (e) { try { console.warn('apps.json could not be read: ' + (e && e.message)); } catch (x) {} return { apps: [], skipped: [], failed: true }; }
  };
  // the address a game is opened at from the home screen: it is told where it was opened from, so it can offer the way back
  VRE.fromHome = (url) => url + (url.includes('?') ? '&' : '?') + 'from=home';

