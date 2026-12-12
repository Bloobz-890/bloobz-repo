/* StreamFlix plugin for BlooBZ (api.streamflix.app, movies and TV, many languages).
   Written from the logic of the CloudStream StreamFlix provider by CNC Verse (NivinCNC, GPL-3.0).
   Writes what it sees to a log, read it by searching "log" inside StreamFlix. */
(() => {
  const API = 'https://api.streamflix.app';
  const FB = 'https://chilflix-410be-default-rtdb.asia-southeast1.firebasedatabase.app';
  const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36';
  const LK = 'bz_streamflix_log';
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

  const getJ = async (url, what) => {
    const r = await BZ.get(url, { referer: API + '/', ua: UA, headers: { Accept: 'application/json, text/plain, */*' } });
    const body = String(r.body || '');
    log(what + ' -> ' + r.status + ', ' + body.length + ' chars');
    if (r.status < 200 || r.status >= 300) { throw new Error(what + ' answered ' + r.status); }
    try { return JSON.parse(body); } catch (e) { throw new Error(what + ' is not JSON'); }
  };

  /* the whole catalogue is one list, keep it 30 minutes */
  let CAT = null, CATT = 0;
  const catalogue = async () => {
    if (CAT && Date.now() - CATT < 1800000) { return CAT; }
    const j = await getJ(API + '/data.json', 'data.json');
    const a = Array.isArray(j) ? j : (j.data || j.movies || []);
    /* the service writes the field names in lower case (moviekey), read them either way */
    const norm = x => {
      if (!x || typeof x !== 'object') { return null; }
      const l = {}; Object.keys(x).forEach(k => { l[k.toLowerCase()] = x[k]; });
      return { movieKey: l.moviekey, movieName: l.moviename, moviePoster: l.movieposter, movieBanner: l.moviebanner, movieDesc: l.moviedesc, movieDuration: l.movieduration, movieInfo: l.movieinfo, movieLink: l.movielink, movieType: l.movietype, movieYear: l.movieyear };
    };
    CAT = a.map(norm).filter(x => x && x.movieKey && x.movieName); CATT = Date.now();
    log('catalogue: ' + CAT.length + ' of ' + a.length + ' entries readable' + (a[0] && typeof a[0] === 'object' ? ', fields: ' + Object.keys(a[0]).join(',') : ', first entry is ' + typeof a[0] + ', top level keys: ' + Object.keys(j || {}).slice(0, 8).join(',')));
    return CAT;
  };
  const isTv = it => /tv|series|show/i.test(String(it.movieType || '')) || /\d+\s+Season/i.test(String(it.movieDuration || ''));
  const img = p => { p = String(p || '').trim(); if (!p) { return ''; } if (/^https?:/.test(p)) { return p; } return 'https://image.tmdb.org/t/p/w500/' + p.replace(/^\/+/, ''); };
  const card = it => ({ id: it.movieKey + '|' + (isTv(it) ? 'tv' : 'movie'), title: it.movieName, poster: img(it.moviePoster), badge: it.movieYear ? String(it.movieYear) : '' });

  /* where the video files live: a config lists base addresses for movies, tv and premium */
  let CFG = null;
  const config = async () => {
    if (CFG) { return CFG; }
    for (let t = 1; t <= 3; t++) {
      try {
        const r = await BZ.get(API + '/config/config-streamflixapp.json', { referer: API + '/', ua: UA, headers: { Accept: 'application/json, text/plain, */*' } });
        let body = String(r.body || '').replace(/^﻿/, '').trim();
        log('config try ' + t + ' -> ' + r.status + ', ' + body.length + ' chars');
        log('config text: ' + body.slice(0, 700));
        const a = body.indexOf('{'), z = body.lastIndexOf('}');
        if (a >= 0 && z > a) { body = body.slice(a, z + 1); }
        const j = JSON.parse(body);
        log('config lists: movies ' + (j.movies || []).length + ', tv ' + (j.tv || []).length + ', premium ' + (j.premium || []).length);
        return (CFG = j);
      } catch (e) { log('config try ' + t + ': ' + e.message); }
    }
    return {};
  };
  const bases = (list, tag) => (list || []).map((x, i) => {
    const u = typeof x === 'string' ? x : (x && (x.url || x.link || x.base || x.host)) || '';
    const n = typeof x === 'string' ? '' : (x && x.name) || '';
    return u ? { url: String(u).replace(/\/*$/, '/'), name: (n || 'Server ' + (i + 1)) + (tag ? ' - ' + tag : '') } : null;
  }).filter(Boolean);

  /* episode lists: the CloudStream plugin asks the Firebase realtime database over a websocket, the plain web address answers 401 */
  const wsSeasons = (key, seasons) => new Promise(resolve => {
    const out = {}; let ws = null, done = false, s = 1, rid = 1, pend = null, want = 0, frames = 0;
    const fin = why => { if (done) { return; } done = true; clearTimeout(tm); try { ws && ws.close(); } catch (e) { /* ignore */ } log('websocket finished: ' + why + ', seasons with data ' + Object.keys(out).length); resolve(out); };
    const tm = setTimeout(() => fin('timeout'), 25000);
    const ask = () => { rid++; ws.send(JSON.stringify({ t: 'd', d: { r: rid, a: 'q', b: { p: 'Data/' + key + '/seasons/' + s + '/episodes', h: '' } } })); };
    const next = () => { if (s >= seasons) { fin('all seasons'); } else { s++; ask(); } };
    const handle = m => {
      if (!m || m.t !== 'd' || !m.d) { return; }
      const b = m.d.b;
      if (m.d.r && b && b.s) {
        if (b.s !== 'ok') { log('season ' + s + ' refused: ' + b.s + (b.d ? ' (' + String(b.d).slice(0, 60) + ')' : '')); }
        next(); return;
      }
      if (b && b.d && typeof b.d === 'object') {
        const mm = String(b.p || '').match(/seasons\/(\d+)\/episodes/); const sn = mm ? parseInt(mm[1], 10) : s;
        out[sn] = Object.assign(out[sn] || {}, b.d);
      }
    };
    try {
      ws = new WebSocket('wss://chilflix-410be-default-rtdb.asia-southeast1.firebasedatabase.app/.ws?ns=chilflix-410be-default-rtdb&v=5');
      ws.onopen = () => { log('websocket open, asking for ' + seasons + ' seasons'); ask(); };
      ws.onerror = () => fin('error');
      ws.onclose = () => fin('closed');
      ws.onmessage = ev => {
        const txt = String(ev.data || '');
        if (++frames <= 4) { log('frame ' + frames + ': ' + txt.slice(0, 160)); }
        if (pend) { pend.push(txt); if (pend.length >= want) { const all = pend.join(''); pend = null; try { handle(JSON.parse(all)); } catch (e) { log('bad frame: ' + e.message); } } return; }
        if (/^\d+$/.test(txt)) { want = parseInt(txt, 10); pend = []; return; }
        try { handle(JSON.parse(txt)); } catch (e) { log('bad frame: ' + e.message); }
      };
    } catch (e) { log('websocket: ' + e.message); fin('not available'); }
  });

  const phoneGet = async (url, extra) => {
    let r = { status: 0, body: '' };
    if (typeof BZ.nat === 'function') {
      try {
        const to = new Promise(res => setTimeout(() => res({ status: 0, body: 'phone request timed out after 15 s' }), 15000));
        r = (await Promise.race([BZ.nat(url, { method: 'GET', headers: Object.assign({ referer: API + '/' }, extra || {}), ua: UA }), to])) || r;
      } catch (e) { r = { status: 0, body: String(e && e.message || e) }; }
      if (r.status) { return r; }
    }
    try { const r2 = await BZ.get(url, { referer: API + '/', ua: UA, headers: extra || {} }); r2.note = 'phone gave nothing' + (r.body ? ' (' + String(r.body).slice(0, 60) + ')' : ''); return r2; } catch (e) { return { status: -1, body: String(e && e.message || e), note: 'phone gave nothing' + (r.body ? ' (' + String(r.body).slice(0, 60) + ')' : '') }; }
  };

  BZ.register({
    id: 'streamflix',
    name: 'StreamFlix',
    version: 4,
    base: API,
    test: 'avatar',

    async home() {
      const cat = await catalogue();
      const rev = cat.slice().reverse();
      const movies = rev.filter(x => !isTv(x)).slice(0, 30).map(card);
      const shows = rev.filter(isTv).slice(0, 30).map(card);
      log('home: ' + movies.length + ' movies, ' + shows.length + ' shows');
      return { rows: [{ title: 'Latest Movies', items: movies }, { title: 'Latest TV Shows', items: shows }].filter(r => r.items.length) };
    },

    async search(qy, page) {
      if (String(qy).trim().toLowerCase() === 'log') { return [{ id: 'log', title: 'StreamFlix log', poster: '', badge: 'LOG' }]; }
      if (page && page > 1) { return []; }
      const q = String(qy).trim().toLowerCase();
      const cat = await catalogue();
      const list = cat.filter(x => String(x.movieName).toLowerCase().indexOf(q) >= 0 || String(x.movieType || '').toLowerCase() === q).slice(0, 60).map(card);
      log('search "' + qy + '": ' + list.length + ' results');
      return list;
    },

    async details(id) {
      if (id === 'log') { return { title: 'StreamFlix log', poster: '', description: readLog() || 'The log is empty. Open Home, a search or a title, then search "log" again.', genres: [], episodes: [] }; }
      const key = id.split('|')[0];
      const cat = await catalogue();
      const it = cat.find(x => String(x.movieKey) === key);
      if (!it) { throw new Error('Title not found in the catalogue'); }
      const genres = String(it.movieInfo || '').split(/[,/|]/).map(x => x.trim()).filter(x => x && x.length < 24).slice(0, 6);
      const out = { title: it.movieName, poster: img(it.moviePoster), description: String(it.movieDesc || ''), genres, episodes: [] };
      if (!isTv(it)) {
        out.episodes.push({ id: 'movie|' + String(it.movieLink || ''), number: '1', title: it.movieName });
        log('details: movie ' + it.movieName + ', link "' + String(it.movieLink || '').slice(0, 60) + '"');
        return out;
      }
      const sm = String(it.movieDuration || '').match(/(\d+)\s+Season/i);
      const seasons = sm ? parseInt(sm[1], 10) : 1;
      const multi = seasons > 1;
      let ws = {};
      try { ws = await wsSeasons(key, seasons); } catch (e) { ws = {}; }
      for (let s = 1; s <= seasons; s++) {
        let j = ws[s] || null, how = 'websocket';
        if (!j) {
          how = 'web address';
          try {
            const r = await BZ.get(FB + '/Data/' + encodeURIComponent(key) + '/seasons/' + s + '/episodes.json', { referer: API + '/', ua: UA });
            if (r.status === 200) { try { j = JSON.parse(String(r.body || 'null')); } catch (e) { j = null; } } else { log('season ' + s + ' web address -> ' + r.status); }
          } catch (e) { log('season ' + s + ': ' + e.message); }
        }
        const arr = Array.isArray(j) ? j.map((v, i) => [String(i), v]) : Object.keys(j || {}).map(k => [k, j[k]]);
        log('season ' + s + ' via ' + how + ': ' + arr.length + ' episodes' + (arr[0] && arr[0][1] && typeof arr[0][1] === 'object' ? ', fields: ' + Object.keys(arr[0][1]).join(',') : ''));
        arr.filter(e => e[1] && typeof e[1] === 'object').sort((a, b) => parseInt(a[0], 10) - parseInt(b[0], 10)).forEach((e, idx) => {
          const n = idx + 1;
          const link = e[1].link || 'tv/' + key + '/s' + s + '/episode' + n + '.mkv';
          out.episodes.push({ id: 'tv|' + link, number: multi ? 'S' + s + 'E' + n : String(n), title: String(e[1].name || 'Episode ' + n) });
        });
      }
      log('details: ' + it.movieName + ', ' + seasons + ' seasons, ' + out.episodes.length + ' episodes');
      if (!out.episodes.length) { throw new Error('No episodes found. Search "log" in StreamFlix and send the log.'); }
      return out;
    },

    async streams(epId) {
      const i = epId.indexOf('|');
      const kind = epId.slice(0, i), path = epId.slice(i + 1).replace(/^https?:\/\/[^/]+\//, '').replace(/^\/+/, '');
      if (!path) { throw new Error('This title has no video link'); }
      const c = await config();
      const list = kind === 'tv' ? bases(c.tv, '').concat(bases(c.premium, 'Premium')) : bases(c.movies, '').concat(bases(c.premium, 'Premium'));
      log('stream path "' + path.slice(0, 70) + '", ' + list.length + ' servers to try');
      const checked = await Promise.all(list.map(async b => {
        const url = b.url + path;
        const r = await phoneGet(url, { Range: 'bytes=0-1' });
        log('server ' + b.name + ' (' + b.url.replace(/^https?:\/\//, '').slice(0, 40) + ') -> ' + r.status + (r.note ? ', ' + r.note : '') + (r.status >= 400 || r.status <= 0 ? ', body: ' + String(r.body || '').slice(0, 80) : ''));
        return { name: b.name, url, type: 'mp4', quality: 'Auto', headers: { referer: API + '/', ua: UA }, ok: r.status === 200 || r.status === 206 };
      }));
      const good = checked.filter(x => x.ok), rest = checked.filter(x => !x.ok);
      /* CloudStream hands every address to the player without testing, so keep the untested-looking ones too, after the good ones */
      const out = good.concat(rest).map(x => ({ name: x.ok ? x.name : x.name + ' (unchecked)', url: x.url, type: x.type, quality: x.quality, headers: x.headers }));
      log('streams ready: ' + good.length + ' checked, ' + rest.length + ' unchecked');
      if (!out.length) { throw new Error('No server address in the config. Search "log" in StreamFlix and send the log.'); }
      return out;
    }
  });
})();
