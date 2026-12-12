/* Watch32 plugin for BlooBZ: movies and TV.
   Written from the logic of the CloudStream Watch32 provider by CNC Verse (NivinCNC, GPL-3.0).
   Titles come from the free Cinemeta catalogue (no key). Streams come from the scraper service the CloudStream plugin uses.
   It writes what it sees to a log, read it by searching "log" inside Watch32. */
(() => {
  const META = 'https://v3-cinemeta.strem.io';
  const SCR = 'https://providers.peestream.in';
  const UA = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';
  const LK = 'bz_watch32_log';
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
    const r = await BZ.get(url, { ua: UA, headers: { Accept: 'application/json' } });
    const body = String(r.body || '');
    log(what + ' -> ' + r.status + ', ' + body.length + ' chars');
    if (r.status < 200 || r.status >= 300) { throw new Error(what + ' answered ' + r.status); }
    try { return JSON.parse(body); } catch (e) { throw new Error(what + ' is not JSON'); }
  };
  const card = (x, type) => ({ id: (x.type || type) + '|' + x.id, title: x.name || x.title || '', poster: x.poster || '', badge: String(x.releaseInfo || x.year || '').slice(0, 9) });
  const cat = async (type, extra, what) => {
    try { const j = await getJ(META + '/catalog/' + type + '/top' + (extra ? '/' + extra : '') + '.json', what); return (j.metas || []).filter(x => x && x.id && /^tt/.test(x.id)).map(x => card(x, type)); } catch (e) { log(what + ': ' + e.message); return []; }
  };

  const b64 = s => { s = String(s || '').replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) { s += '='; } try { return decodeURIComponent(escape(atob(s))); } catch (e) { return atob(s); } };
  /* the scraper hands back its own proxy address that carries the real address and headers, take them out */
  const unproxy = u => {
    u = String(u || '');
    if (u.indexOf(SCR + '/proxy?') !== 0) { return { url: u, headers: {} }; }
    try {
      const q = {}; u.slice(u.indexOf('?') + 1).split('&').forEach(p => { const i = p.indexOf('='); q[p.slice(0, i)] = p.slice(i + 1); });
      const real = b64(decodeURIComponent(q.u || '')); const h = q.h ? JSON.parse(b64(decodeURIComponent(q.h))) : {};
      if (/^http/.test(real)) { return { url: real, headers: h }; }
    } catch (e) { log('proxy address: ' + e.message); }
    return { url: u, headers: {} };
  };
  const hdr = h => { const o = {}; Object.keys(h || {}).forEach(k => { const l = k.toLowerCase(); if (l === 'referer') { o.referer = h[k]; } else if (l === 'origin') { o.origin = h[k]; } else if (l === 'user-agent') { o.ua = h[k]; } else { o[k] = h[k]; } }); return o; };

  BZ.register({
    id: 'watch32',
    name: 'Watch32',
    version: 4,
    base: META,
    test: 'avatar',

    async home() {
      const defs = [['Popular Movies', 'movie', ''], ['Popular TV Shows', 'series', ''], ['Action', 'movie', 'genre=Action'], ['Animation', 'movie', 'genre=Animation'], ['Comedy', 'movie', 'genre=Comedy'], ['Horror', 'movie', 'genre=Horror'], ['Crime Series', 'series', 'genre=Crime']];
      const rows = await Promise.all(defs.map(async d => ({ title: d[0], items: await cat(d[1], d[2], 'home ' + d[0]) })));
      const out = rows.filter(r => r.items.length);
      log('home: ' + out.map(r => r.title + ' ' + r.items.length).join(', '));
      return { rows: out };
    },

    async search(qy, page) {
      if (String(qy).trim().toLowerCase() === 'log') { return [{ id: 'log', title: 'Watch32 log', poster: '', badge: 'LOG' }]; }
      if (page && page > 1) { return []; }
      const q = encodeURIComponent(String(qy).trim());
      const [a, b] = await Promise.all([cat('movie', 'search=' + q, 'search movies'), cat('series', 'search=' + q, 'search series')]);
      const out = a.concat(b);
      log('search "' + qy + '": ' + out.length + ' results');
      return out;
    },

    async details(id) {
      if (id === 'log') { return { title: 'Watch32 log', poster: '', description: readLog() || 'The log is empty. Open Home, a search or a title, then search "log" again.', genres: [], episodes: [] }; }
      const i = id.indexOf('|'), type = id.slice(0, i), imdb = id.slice(i + 1);
      const j = await getJ(META + '/meta/' + type + '/' + imdb + '.json', 'meta ' + imdb);
      const m = j.meta || {};
      const tmdb = m.moviedb_id || (m.moviedb && m.moviedb.id) || '';
      const fallbackId = tmdb || imdb;
      log('details: ' + (m.name || imdb) + ', type ' + type + ', tmdb id ' + (tmdb || 'MISSING') + ', fallback ' + fallbackId + ', fields: ' + Object.keys(m).slice(0, 25).join(','));
      const out = { title: m.name || '', poster: m.poster || '', description: m.description || '', genres: (m.genres || []).slice(0, 6), episodes: [] };
      if (type !== 'series') { out.episodes.push({ id: 'movie|' + fallbackId, number: '1', title: m.name || 'Movie' }); return out; }
      const vids = (m.videos || []).filter(v => v && Number(v.season) > 0 && Number(v.episode) > 0);
      vids.sort((a, b) => (a.season - b.season) || (a.episode - b.episode));
      const seasons = {}; vids.forEach(v => { seasons[v.season] = 1; });
      const multi = Object.keys(seasons).length > 1;
      vids.forEach(v => out.episodes.push({ id: 'tv|' + fallbackId + '|' + v.season + '|' + v.episode, number: multi ? 'S' + v.season + 'E' + v.episode : String(v.episode), title: String(v.name || v.title || 'Episode ' + v.episode) }));
      log('episodes: ' + out.episodes.length + ' in ' + Object.keys(seasons).length + ' seasons');
      if (!out.episodes.length) { throw new Error('No episodes found. Search "log" in Watch32 and send the log.'); }
      return out;
    },

    async streams(epId) {
      const p = epId.split('|');
      const isImdb = /^tt\d+$/.test(p[1] || '');
      let q = (isImdb ? 'imdbId=' : 'tmdbId=') + p[1] + '&type=' + (p[0] === 'tv' ? 'tv&season=' + p[2] + '&episode=' + p[3] : 'movie');
      const h = { Origin: SCR, Referer: SCR + '/embed/?' + q, Accept: 'text/event-stream' };
      const url = SCR + '/scrape/source?id=vaplayer&' + q + '&fallback=false';
      log('asking the scraper: ' + q);
      const tv = p[0] === 'tv', id = p[1], se = p[2], ep = p[3];
      /* web players that take a TMDB id, used when the scraper cannot be reached; they open in the web player, so they come last */
      const embeds = [
        ['Vidlink (works)', tv ? 'https://vidlink.pro/tv/' + id + '/' + se + '/' + ep : 'https://vidlink.pro/movie/' + id],
        ['Vidsrc (backup)', tv ? 'https://vidsrc.xyz/embed/tv?' + (isImdb ? 'imdb=' : 'tmdb=') + id + '&season=' + se + '&episode=' + ep : 'https://vidsrc.xyz/embed/movie?' + (isImdb ? 'imdb=' : 'tmdb=') + id],
        ['Vidsrc 2 (backup)', tv ? 'https://vidsrc.cc/v2/embed/tv/' + id + '/' + se + '/' + ep : 'https://vidsrc.cc/v2/embed/movie/' + id],
        ['Autoembed (backup)', tv ? 'https://player.autoembed.cc/embed/tv/' + id + '/' + se + '/' + ep : 'https://player.autoembed.cc/embed/movie/' + id],
        ['Embed.su (backup)', tv ? 'https://embed.su/embed/tv/' + id + '/' + se + '/' + ep : 'https://embed.su/embed/movie/' + id],
        ['Multiembed (backup)', 'https://multiembed.mov/directstream.php?video_id=' + id + (isImdb ? '&imdb=1' : '&tmdb=1') + (tv ? '&s=' + se + '&e=' + ep : '')]
      ].map(e => ({ name: e[0], url: e[1], type: 'embed', quality: 'Auto' }));

      /* ask from the phone and from the server at the same time, take whichever answers with a finished event */
      const done = body => /event:\s*completed\s*\r?\n\s*data:/.test(String(body || ''));
      const viaPhone = async () => {
        if (typeof BZ.nat !== 'function') { return { status: 0, body: '' }; }
        try { const to = new Promise(res => setTimeout(() => res({ status: 0, body: '' }), 20000)); const r = (await Promise.race([BZ.nat(url, { method: 'GET', headers: h, ua: UA }), to])) || { status: 0, body: '' }; log('phone request -> ' + r.status + ', ' + String(r.body || '').length + ' chars'); return r; } catch (e) { log('phone request: ' + e.message); return { status: 0, body: '' }; }
      };
      const viaServer = async () => {
        try { const r = await BZ.get(url, { ua: UA, headers: h }); log('server request -> ' + r.status + ', ' + String(r.body || '').length + ' chars'); return r; } catch (e) { log('server request: ' + e.message); return { status: 0, body: '' }; }
      };
      const first = await new Promise(resolve => {
        let n = 0; const fin = r => { if (done(r.body)) { resolve(r); } else if (++n === 2) { resolve(r); } };
        viaPhone().then(fin); viaServer().then(fin);
      });
      const body = String(first.body || '');
      const out = [];
      const m = body.match(/event:\s*completed\s*\r?\n\s*data:\s*(.*)/);
      if (m) {
        try {
          const d = JSON.parse(m[1]);
          const list = d.stream || [];
          log('streams in answer: ' + list.length + ', keys: ' + Object.keys(list[0] || {}).join(','));
          list.forEach((s, n) => {
            if (!s || !s.playlist) { return; }
            const u = unproxy(s.playlist);
            const subs = (s.captions || []).map(c => ({ lang: c.language || c.lang || 'Unknown', url: c.url })).filter(c => c.url);
            out.push({ name: 'Server ' + (n + 1), url: u.url, type: 'hls', quality: 'Auto', headers: hdr(u.headers), subs });
          });
        } catch (e) { log('completed data could not be read: ' + e.message); }
      } else { log('scraper gave no stream, answer starts: ' + body.slice(0, 120).replace(/\s+/g, ' ')); }
      const all = out.concat(embeds);
      log('streams ready: ' + out.length + ' native, ' + embeds.length + ' web');
      return all;
    }
  });
})();
