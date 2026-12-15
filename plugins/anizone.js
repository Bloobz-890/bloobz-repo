/*XTRA-START*/
/* Extra details for the anime page tabs (Overview, Relations, Characters, Staff). Reads the labels and sections a show page already has.
   Everything is optional: whatever is not found is left out and the app shows "Not found". Never throws. */
function bzXtra(d, base, idOf, picOf) {
  const o = {};
  try {
    const T = e => ((e && e.textContent) || '').replace(/\s+/g, ' ').trim();
    const pic = im => {
      if (!im) { return ''; }
      if (picOf) { try { const r = picOf(im); if (r) { return r; } } catch (e) { /* fall through */ } }
      for (const a of ['data-src', 'data-lazy-src', 'data-original', 'src']) { const v = (im.getAttribute(a) || '').trim(); if (v && !/^data:/i.test(v)) { try { return BZ.abs(v, base); } catch (e) { return v; } } }
      return '';
    };
    const want = [['type', /^(type|format)$/i], ['status', /^status$/i], ['studio', /^studios?$/i], ['aired', /^(aired|released|premiered|release date|year)$/i], ['season', /^season$/i], ['duration', /^duration$/i], ['source', /^source$/i], ['rating', /^(mal score|score|rating)$/i]];
    d.querySelectorAll('b, strong, dt, th, .item-head, .name-head, .label').forEach(h => {
      const raw = T(h), lab = raw.replace(/:$/, '').trim();
      if (!lab || lab.length > 14) { return; }
      const tag = (h.tagName || '').toLowerCase();
      if (!/:$/.test(raw) && tag !== 'dt' && tag !== 'th') { return; }
      const w = want.find(x => x[1].test(lab)); if (!w || o[w[0]]) { return; }
      let v = '';
      if (tag === 'dt' || tag === 'th') { v = T(h.nextElementSibling); }
      else { const p = h.parentElement; v = T(p); if (v.toLowerCase().indexOf(raw.toLowerCase()) === 0) { v = v.slice(raw.length).trim(); } }
      v = v.replace(/^[:\-\s]+/, '').trim();
      if (!v || v.length > 120 || /^(\?|n\/a|-)$/i.test(v)) { return; }
      o[w[0]] = v;
    });
    if (o.aired) { const y = o.aired.match(/\b(19|20)\d{2}\b/); if (y) { o.year = y[0]; } delete o.aired; }
    if (o.studio) { o.studios = o.studio.split(/\s*,\s*/).filter(Boolean); delete o.studio; }
    const secs = [['related', /related|sequel|prequel|franchise|other seasons/i], ['similar', /recommend|similar|you may also|more like|like this/i], ['characters', /character|voice actor|cast/i], ['staff', /^staff|staff$|crew/i]];
    const done = {};
    d.querySelectorAll('h1, h2, h3, h4, .cat-heading, .block-title, .widget-title').forEach(h => {
      const t = T(h); if (!t || t.length > 40) { return; }
      const s = secs.find(x => x[1].test(t)); if (!s || done[s[0]]) { return; }
      const box = h.closest('.bixbox, section, .block_area, .widget, .block, aside') || h.parentElement; if (!box) { return; }
      const list = [], seen = {};
      box.querySelectorAll('a[href]').forEach(a => {
        const im = a.querySelector('img') || (a.closest('article, .bs, .item, .flw-item, li') || {}).querySelector && a.closest('article, .bs, .item, .flw-item, li').querySelector('img');
        if (!im) { return; }
        const title = (a.getAttribute('title') || im.getAttribute('alt') || T(a.closest('article, .bs, .item, .flw-item, li') || a)).trim();
        if (!title || title.length > 90) { return; }
        if (s[0] === 'characters' || s[0] === 'staff') { if (!seen[title]) { seen[title] = 1; list.push({ name: title, role: '', image: pic(im) }); } return; }
        let id = ''; try { id = idOf ? idOf(a.getAttribute('href')) : ''; } catch (e) { id = ''; }
        if (!id || seen[id]) { return; }
        seen[id] = 1; list.push({ id, title, poster: pic(im), badge: '' });
      });
      if (list.length) { done[s[0]] = 1; o[s[0]] = list.slice(0, 24); }
    });
  } catch (e) { /* leave what we have */ }
  return o;
}
/*XTRA-END*/
/* AniZone plugin for BlooBZ (anizone.to): anime with English subtitles.
   Written from the logic of the CloudStream AniZone provider by ycngmn, shipped in phisher98's repo (GPL-3.0).
   The site is a Livewire app: lists come from its own "update" calls, not from plain page HTML.
   First version, not tested against the live site: it writes what it sees to a log, read it by searching "log" inside AniZone. */
(() => {
  const BASE = 'https://anizone.to';
  const UA = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';
  const LK = 'bz_anizone_log';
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

  /* cookies: the site ties its form token to a session cookie, so keep the cookies from the first page and send them back */
  const jar = {};
  const eat = h => {
    if (!h) { return; }
    let v = ''; Object.keys(h).forEach(k => { if (/^set-cookie$/i.test(k)) { v += '\n' + (Array.isArray(h[k]) ? h[k].join('\n') : h[k]); } });
    const re = /(?:^|\n|,\s*)([A-Za-z0-9_.\-]+)=([^;\n]*)/g; let m;
    while ((m = re.exec(v))) { if (!/^(expires|path|domain|max-age|samesite|secure|httponly)$/i.test(m[1])) { jar[m[1]] = m[2]; } }
  };
  const cookie = () => Object.keys(jar).map(k => k + '=' + jar[k]).join('; ');

  const req = async (url, o) => {
    o = o || {};
    const headers = Object.assign({ Accept: o.accept || 'text/html,application/xhtml+xml,*/*' }, o.headers || {});
    if (Object.keys(jar).length) { headers.Cookie = cookie(); }
    if (typeof BZ.nat === 'function') {
      try {
        const to = new Promise(res => setTimeout(() => res({ status: 0, body: '', headers: {} }), 15000));
        const r = await Promise.race([BZ.nat(url, { method: o.method || 'GET', headers, ua: UA, body: o.body }), to]);
        if (r && r.status) { eat(r.headers); return r; }
      } catch (e) { /* fall back */ }
    }
    const r2 = await BZ.get(url, { ua: UA, method: o.method || 'GET', body: o.body, headers, referer: BASE + '/' });
    return r2;
  };

  /* Livewire state of the /anime page */
  const W = { token: '', snap: '', ready: false };
  const un = s => String(s || '').replace(/&quot;/g, '"').replace(/&#039;/g, "'").replace(/&amp;/g, '&');
  const pageState = body => {
    const doc = BZ.html(body);
    const m = doc.querySelector('meta[name=csrf-token]'); let tok = m ? m.getAttribute('content') : '';
    if (!tok) { const s = doc.querySelector('script[data-csrf]'); tok = s ? s.getAttribute('data-csrf') : ''; }
    const snaps = [...doc.querySelectorAll('div[wire\\:snapshot]')].map(e => un(e.getAttribute('wire:snapshot')));
    const snap = snaps.filter(x => /"name":"pages\./.test(x))[0] || snaps[snaps.length - 1] || '';
    return { token: tok || '', snap, doc };
  };
  const wire = async (state, updates, calls, referer) => {
    const payload = { _token: state.token, components: [{ snapshot: state.snap, updates: updates || {}, calls: calls || [] }] };
    const r = await req(BASE + '/livewire/update', { method: 'POST', body: JSON.stringify(payload), accept: 'application/json', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest', 'X-Livewire': 'true', 'X-CSRF-TOKEN': state.token, Origin: BASE, Referer: referer || BASE + '/anime' } });
    let j; try { j = JSON.parse(String(r.body || '')); } catch (e) { throw new Error('livewire answered ' + r.status + ' with something that is not JSON: ' + String(r.body || '').slice(0, 80).replace(/\s+/g, ' ')); }
    if (!j.components) { throw new Error('livewire error: ' + String(r.body || '').slice(0, 120)); }
    return j;
  };
  let initP = null;
  const init = () => {
    if (W.ready) { return Promise.resolve(); }
    if (!initP) { initP = init1().then(() => { initP = null; }, e => { initP = null; throw e; }); }
    return initP;
  };
  /* wire on the main /anime state; if the site says the token is wrong (another page changed the cookie) start a fresh session and try once more */
  const wireW = async (updates, calls) => {
    await init();
    try { return await wire(W, updates, calls, BASE + '/anime'); } catch (e) {
      if (!/csrf|419|mismatch|expired/i.test(e.message)) { throw e; }
      log('token rejected, starting a new session');
      W.ready = false; Object.keys(jar).forEach(k => { delete jar[k]; });
      await init();
      return await wire(W, updates, calls, BASE + '/anime');
    }
  };
  const init1 = async () => {
    const r = await req(BASE + '/anime'); eat(r.headers);
    const st = pageState(String(r.body || ''));
    log('anime page -> ' + r.status + ', csrf ' + (st.token ? 'yes' : 'NO') + ', snapshot ' + st.snap.length + ' chars, cookies ' + Object.keys(jar).join(','));
    if (!st.token || !st.snap) { throw new Error('Could not read the AniZone page (status ' + r.status + '). Search "log" in AniZone and send the log.'); }
    W.token = st.token; W.snap = st.snap;
    try { const j = await wire(W, { sort: 'release-desc' }, [], BASE + '/anime'); W.snap = j.components[0].snapshot || W.snap; log('sort set'); } catch (e) { log('sort: ' + e.message); }
    W.ready = true;
  };
  const items = j => {
    const out = []; let cursor = '';
    try {
      const ds = (((j.components || [])[0] || {}).effects || {}).dispatches || [];
      ds.forEach(d => { if (d.name === 'items-loaded' || d.name === 'filters-reset') { const p = d.params || {}; if (p.nextCursor && p.nextCursor !== 'null') { cursor = p.nextCursor; } (p.items || []).forEach(x => out.push(x)); } });
    } catch (e) { /* ignore */ }
    return { list: out, cursor };
  };
  const title = x => { const t = x.title_list || {}; return t['1'] || t['5'] || x.main_title || x.title || ''; };
  const card = x => ({ id: '/anime/' + x.slug, title: title(x), poster: x.cover || '', badge: x.episode_count ? x.episode_count + ' ep' : '' });

  BZ.register({
    id: 'anizone',
    name: 'AniZone',
    version: 4,
    base: BASE,
    test: 'naruto',

    async home() {
      const defs = [['Latest TV Series', '2'], ['Latest Movies', '4'], ['Latest Web', '6']];
      const rows = [];
      for (const d of defs) {
        try {
          const j = await wireW({ type: d[1], search: '' }, []);
          W.snap = j.components[0].snapshot || W.snap;
          const it = items(j);
          log('home ' + d[0] + ': ' + it.list.length + ' items' + (it.list[0] ? ', fields: ' + Object.keys(it.list[0]).join(',') : ''));
          if (it.list.length) { rows.push({ title: d[0], items: it.list.filter(x => x.slug).map(card) }); }
        } catch (e) { log('home ' + d[0] + ': ' + e.message); }
      }
      return { rows };
    },

    async search(qy, page) {
      if (String(qy).trim().toLowerCase() === 'log') { return [{ id: 'log', title: 'AniZone log', poster: '', badge: 'LOG' }]; }
      if (page && page > 1) { return []; }
      const j = await wireW({ search: String(qy), type: '0' }, []);
      const it = items(j);
      log('search "' + qy + '": ' + it.list.length + ' results');
      return it.list.filter(x => x.slug).map(card);
    },

    async details(id) {
      if (id === 'log') { return { title: 'AniZone log', poster: '', description: readLog() || 'The log is empty. Open Home, a search or a title, then search "log" again.', genres: [], episodes: [] }; }
      id = '/' + String(id).replace(/^https?:\/\/[^/]+/, '').replace(/\/{2,}/g, '/').replace(/^\//, '');
      const url = BASE + id;
      const r = await req(url);
      const body = String(r.body || '');
      const st = pageState(body), doc = st.doc;
      log('details page ' + id + ' -> ' + r.status + ', ' + body.length + ' chars, snapshot ' + st.snap.length);
      const unesc = s => String(s || '').replace(/\\u0022/g, '"').replace(/\\\\/g, '\\').replace(/\\'/g, "'").replace(/&quot;/g, '"');
      const parseBlob = () => { const m = body.match(/items:\s*JSON\.parse\(\s*['"](.*?)['"]\s*\)/); if (!m) { return []; } try { return JSON.parse(unesc(m[1])); } catch (e) { log('episode list blob: ' + e.message); return []; } };
      let eps = parseBlob(), cur = ((body.match(/nextCursor\s*:\s*['"]([a-zA-Z0-9+\/=]+)['"]/) || [])[1]) || '';
      log('episodes in page: ' + eps.length + (eps[0] ? ', fields: ' + Object.keys(eps[0]).join(',') : '') + ', next cursor ' + (cur ? 'yes' : 'no'));
      const state = { token: st.token, snap: st.snap };
      let guard = 0;
      while (cur && guard++ < 40) {
        try {
          const j = await wire(state, {}, [{ path: '', method: 'loadPage', params: [cur] }], url);
          state.snap = j.components[0].snapshot || state.snap;
          const it = items(j); eps = eps.concat(it.list); cur = it.cursor;
        } catch (e) { log('more episodes: ' + e.message); break; }
      }
      const seen = {}; const out = [];
      eps.forEach((x, i) => {
        const u = String(x.url || ''); if (!u || seen[u]) { return; } seen[u] = 1;
        let path = u; try { path = new URL(u, BASE).pathname; } catch (e) { /* keep */ }
        const n = x.number || x.episode_number || x.episode || x.sn || (path.match(/\/(\d+)\/?$/) || [])[1] || String(i + 1);
        out.push({ id: path, number: String(n), title: title(x) });
      });
      out.sort((a, b) => (parseFloat(a.number) || 0) - (parseFloat(b.number) || 0));
      log('episodes ready: ' + out.length);
      const xd = doc.querySelector('[x-data*="displayAnimeTitle"]');
      let t = ''; if (xd) { const m = (xd.getAttribute('x-data') || '').match(/JSON\.parse\(['"](.+?)['"]\)/); if (m) { try { const o = JSON.parse(unesc(m[1])); t = o['1'] || o[Object.keys(o)[0]] || ''; } catch (e) { /* ignore */ } } }
      if (!t) { const og = doc.querySelector('meta[property="og:title"]'); t = og ? og.getAttribute('content') : (doc.title || '').replace(/\s*[-|].*$/, ''); }
      const img = doc.querySelector('div.mx-auto img') || doc.querySelector('main img');
      const desc = doc.querySelector('.sr-only + div');
      if (!out.length) { throw new Error('No episodes found. Search "log" in AniZone and send the log.'); }
      return { title: String(t || '').trim(), poster: img ? BZ.abs(img.getAttribute('src') || '', BASE) : '', description: desc ? desc.textContent.trim() : '', genres: [], ...bzXtra(doc, BASE, h => { try { return new URL(h, BASE).pathname; } catch (e) { return ''; } }, null), episodes: out };
    },

    async streams(epId) {
      epId = '/' + String(epId).replace(/^https?:\/\/[^/]+/, '').replace(/\/{2,}/g, '/').replace(/^\//, '');
      const r = await req(BASE + epId);
      const body = String(r.body || '');
      log('episode page ' + epId + ' -> ' + r.status + ', ' + body.length + ' chars');
      let src = '', subs = [];
      const m = body.match(/JSON\.parse\(\s*['"](\{.*?\.m3u8.*?\})['"]\s*\)/);
      if (m) {
        try {
          const o = JSON.parse(m[1].replace(/\\u0022/g, '"').replace(/\\\\/g, '\\').replace(/\\\//g, '/'));
          src = o.src || '';
          (o.subtitles || []).forEach(s => { if (s && s.file) { subs.push({ lang: s.title || 'Subtitle', url: BZ.abs(s.file, BASE) }); } });
        } catch (e) { log('player data: ' + e.message); }
      }
      if (!src) { const m2 = body.replace(/\\\//g, '/').match(/https?:\/\/[^'"\s<>\\]+\.m3u8[^'"\s<>\\]*/); if (m2) { src = m2[0]; log('found the playlist by scanning the page'); } }
      log('playlist: ' + (src ? src.slice(0, 80) : 'NONE') + ', subtitles: ' + subs.length);
      if (!src) { throw new Error('No video found on this episode page. Search "log" in AniZone and send the log.'); }
      return [{ name: 'AniZone', url: src, type: 'hls', quality: 'Auto', headers: { referer: BASE + '/', origin: BASE, ua: UA }, subs }];
    }
  });
})();
