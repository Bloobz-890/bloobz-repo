/* GoTaku plugin for BlooBZ (gotaku.to): anime with hardsub and dub.
   Written from the logic of the CloudStream GoTaku provider by raghav (KSHITIJ8473/raghav).
   Lists, titles and episodes come from the site's JSON API. The video itself is encrypted per segment and the CloudStream plugin
   decrypts it through a small local server, which BlooBZ cannot run, so episodes open the site's own embedded player instead
   (it decrypts by itself). First version, not tested against the live site: search "log" inside GoTaku to read what it saw. */
(() => {
  const SITE = 'https://gotaku.to';
  const API = SITE + '/api/v1';
  const UA = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';
  const LK = 'bz_gotaku_log';
  const log = m => {
    try { BZ.log(m); } catch (e) { /* ignore */ }
    try {
      const d = new Date(), z = n => (n < 10 ? '0' : '') + n;
      let l = []; try { l = JSON.parse(localStorage.getItem(LK) || '[]'); } catch (e) { l = []; }
      l.push(z(d.getHours()) + ':' + z(d.getMinutes()) + ':' + z(d.getSeconds()) + ' ' + String(m));
      if (l.length > 150) { l = l.slice(-150); }
      localStorage.setItem(LK, JSON.stringify(l));
    } catch (e) { /* storage not available */ }
  };
  const readLog = () => { try { const l = JSON.parse(localStorage.getItem(LK) || '[]'); return l.length ? '(newest first)\n' + l.slice().reverse().join('\n') : ''; } catch (e) { return ''; } };

  const HDR = { Accept: 'application/json', Referer: SITE + '/', 'Sec-Fetch-Site': 'same-origin' };
  const fetchText = async url => {
    if (typeof BZ.nat === 'function') {
      try {
        const r = await BZ.nat(url, { headers: HDR, ua: UA });
        if (r && r.status) { return { status: r.status, body: String(r.body || '') }; }
      } catch (e) { /* fall back to the server */ }
    }
    try {
      const r2 = await BZ.get(url, { ua: UA, headers: HDR, referer: SITE + '/' });
      return { status: r2.status, body: String(r2.body || '') };
    } catch (e) { return { status: 0, body: String(e && e.message || e) }; }
  };
  const api = async (path, what) => {
    const r = await fetchText(API + path);
    let j = null; try { j = JSON.parse(r.body); } catch (e) { /* not json */ }
    if (!j) { log(what + ' -> ' + r.status + ', not JSON: ' + r.body.slice(0, 90).replace(/\s+/g, ' ')); throw new Error(what + ' answered ' + r.status + ' with something unreadable. Search "log" in GoTaku.'); }
    return j;
  };
  const q = o => Object.keys(o).filter(k => o[k] !== '' && o[k] != null).map(k => k + '=' + encodeURIComponent(o[k])).join('&');
  const img = u => { u = String(u || ''); return u ? BZ.abs(u, SITE + '/') : ''; };
  const card = t => ({ id: String(t.id), title: String(t.name || ''), poster: img(t.poster_url), badge: t.episodes ? t.episodes + ' ep' : (t.format || '') });
  const titles = async (params, what) => {
    const j = await api('/titles?' + q(params), what);
    const list = Array.isArray(j.data) ? j.data : [];
    log(what + ': ' + list.length + ' items' + (list[0] ? ', fields: ' + Object.keys(list[0]).join(',') : ''));
    return list.filter(t => t && t.id).map(card);
  };

  BZ.register({
    id: 'gotaku',
    name: 'GoTaku',
    version: 3,
    base: SITE,
    test: 'naruto',

    async home() {
      const defs = [
        ['Trending today', { sort: 'trending_day' }],
        ['Trending this week', { sort: 'trending_week' }],
        ['Latest sub', { sort: 'latest', track: 'sub' }],
        ['Latest dub', { sort: 'latest', track: 'dub' }],
        ['Anime movies', { sort: 'latest', type: 'MOVIE' }],
        ['ONA', { sort: 'latest', type: 'ONA' }]
      ];
      const rows = [];
      for (const d of defs) {
        try {
          const items = await titles(Object.assign({ limit: 28, page: 1 }, d[1]), 'home ' + d[0]);
          if (items.length) { rows.push({ title: d[0], items }); }
        } catch (e) { log('home ' + d[0] + ': ' + e.message); }
      }
      return { rows };
    },

    async search(qy, page) {
      if (String(qy).trim().toLowerCase() === 'log') { return [{ id: 'log', title: 'GoTaku log', poster: '', badge: 'LOG' }]; }
      return titles({ q: String(qy), limit: 28, page: page || 1 }, 'search "' + qy + '"');
    },

    async details(id) {
      if (id === 'log') { return { title: 'GoTaku log', poster: '', description: readLog() || 'The log is empty. Open Home, a search or a title, then search "log" again.', genres: [], episodes: [] }; }
      const j = await api('/titles/' + encodeURIComponent(id), 'details ' + id);
      const t = ((j.data || {}).title) || j.data || {};
      let eps = [], page = 1, guard = 0, more = true;
      const pick = e => (Array.isArray(e.data) ? e.data : (e.data && Array.isArray(e.data.episodes) ? e.data.episodes : (Array.isArray(e.episodes) ? e.episodes : [])));
      while (more && guard++ < 30) {
        /* the site's own client adds k=10 to this call; without it the server says "a new version of the site is available" */
        const e = await api('/titles/' + encodeURIComponent(id) + '/episodes?' + q(page > 1 ? { k: 10, page } : { k: 10 }), 'episodes ' + id + ' p' + page);
        const list = pick(e);
        if (!list.length && page === 1) { log('episodes ' + id + ' raw answer: ' + JSON.stringify(e).slice(0, 260)); }
        eps = eps.concat(list);
        const m = e.meta || {};
        more = !!m.has_more && list.length > 0; page++;
      }
      const seen = {}; const out = [];
      eps.forEach((x, i) => {
        if (!x || !x.id || seen[x.id]) { return; } seen[x.id] = 1;
        const n = x.number != null ? String(x.number) : String(i + 1);
        const tags = (x.sub ? 'sub' : '') + (x.sub && x.dub ? ', ' : '') + (x.dub ? 'dub' : '');
        out.push({ id: String(x.id), number: n, title: (x.label || x.name || ('Episode ' + n)) + (tags ? ' (' + tags + ')' : '') });
      });
      out.sort((a, b) => (parseFloat(a.number) || 0) - (parseFloat(b.number) || 0));
      log('details ' + id + ': ' + out.length + ' episodes');
      if (!out.length) { throw new Error('No episodes found. Search "log" in GoTaku and send the log.'); }
      const genres = (t.genres || []).map(g => (g && g.name) ? g.name : g).filter(Boolean).map(String);
      return { title: String(t.name || ''), poster: img(t.poster_url), description: String(t.synopsis || ''), genres, episodes: out };
    },

    async streams(epId) {
      const out = [];
      for (const tt of ['sub', 'dub']) {
        try {
          const j = await api('/episodes/' + encodeURIComponent(epId) + '/embed?' + q({ type: tt, k: 10 }), 'embed ' + tt);
          const u = (j.data || {}).url || '';
          log('embed ' + tt + ': ' + (u ? u.slice(0, 90) : 'NONE'));
          if (u) { out.push({ name: 'GoTaku ' + (tt === 'sub' ? 'Hardsub' : 'Dub') + ' (web)', url: BZ.abs(u, SITE + '/'), type: 'embed', quality: 'Auto' }); }
        } catch (e) { log('embed ' + tt + ': ' + e.message); }
      }
      if (!out.length) { throw new Error('No player link for this episode. Search "log" in GoTaku and send the log.'); }
      return out;
    }
  });
})();
