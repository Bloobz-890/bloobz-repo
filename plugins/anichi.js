/* AniChi plugin for BlooBZ: anime and donghua from the AllAnime / AllManga catalogue.
   Written from the logic of the CloudStream Anichi provider (Hexated, Phisher98, GPL-3.0).
   Only the plain API calls are used. It does NOT solve Turnstile or any other human check: if the server asks for one,
   the plugin says so in its log and stops. Read the log by searching "log" inside AniChi.
   First version, not tested against the live site. */
(() => {
  const SITE = 'https://allmanga.to';
  const API = 'https://api.allanime.day/api';
  const CLOCK = 'https://allanime.day';
  const IMG = 'https://wp.youtube-anime.com/aln.youtube-anime.com/';
  const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
  const H_LIST = 'a24c500a1b765c68ae1d8dd85174931f661c71369c89b92b88b75a725afc471c';
  const H_SHOW = 'bb263f91e5bdd048c1c978f324613aeccdfe2cbc694a419466a31edb58c0cc0b';
  const H_EP = 'd405d0edd690624b66baba3068e0edc3ac90f1597d898a1ec8db4e5c43c00fec';
  const LK = 'bz_anichi_log';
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

  const HDR = { Referer: SITE + '/', Origin: SITE, Accept: 'application/json, */*' };
  const fetchText = async (url, o) => {
    o = o || {};
    const headers = Object.assign({}, HDR, o.headers || {});
    if (typeof BZ.nat === 'function') {
      try {
        const r = await BZ.nat(url, { method: o.method || 'GET', headers, ua: UA, body: o.body });
        if (r && r.status) { return { status: r.status, body: String(r.body || '') }; }
      } catch (e) { /* fall back to the server */ }
    }
    try {
      const r2 = await BZ.get(url, { ua: UA, method: o.method || 'GET', body: o.body, headers, referer: SITE + '/' });
      return { status: r2.status, body: String(r2.body || '') };
    } catch (e) { return { status: 0, body: String(e && e.message || e) }; }
  };
  /* The server knows each query by its hash (persisted query). If it refuses that form, send the plain query text instead. */
  const Q_LIST = 'query($search:SearchInput,$limit:Int,$page:Int,$translationType:VaildTranslationTypeEnumType,$countryOrigin:VaildCountryOriginEnumType){shows(search:$search,limit:$limit,page:$page,translationType:$translationType,countryOrigin:$countryOrigin){edges{_id name englishName nativeName thumbnail availableEpisodes}}}';
  const Q_SHOW = 'query($_id:String!){show(_id:$_id){_id name englishName nativeName thumbnail description genres availableEpisodesDetail}}';
  const Q_EP = 'query($showId:String!,$translationType:VaildTranslationTypeEnumType!,$episodeString:String!){episode(showId:$showId,translationType:$translationType,episodeString:$episodeString){episodeString sourceUrls}}';
  const tryUrl = async url => {
    const r = await fetchText(url);
    let j = null; try { j = JSON.parse(r.body); } catch (e) { /* not json */ }
    return { r, j };
  };
  const api = async (variables, hash, what, gql) => {
    const v = encodeURIComponent(JSON.stringify(variables));
    let t = await tryUrl(API + '?variables=' + v + '&extensions=' + encodeURIComponent(JSON.stringify({ persistedQuery: { version: 1, sha256Hash: hash } })));
    if (t.j && t.j.data) { return t.j; }
    log(what + ' (stored query) -> ' + t.r.status + ': ' + t.r.body.slice(0, 100).replace(/\s+/g, ' '));
    if (gql) {
      t = await tryUrl(API + '?variables=' + v + '&query=' + encodeURIComponent(gql));
      if (t.j && t.j.data) { log(what + ': plain query worked'); return t.j; }
      log(what + ' (plain query) -> ' + t.r.status + ': ' + t.r.body.slice(0, 100).replace(/\s+/g, ' '));
    }
    if (t.j && t.j.errors) { throw new Error(what + ' was refused: ' + JSON.stringify(t.j.errors).slice(0, 140)); }
    throw new Error(what + ' answered ' + t.r.status + ' with something unreadable. Search "log" in AniChi.');
  };
  const img = u => { u = String(u || ''); if (!u) { return ''; } return /^https?:/.test(u) ? u : IMG + u.replace(/^\//, ''); };
  const nm = x => x.englishName || x.name || x.nativeName || '';
  const card = x => ({ id: String(x._id), title: nm(x), poster: img(x.thumbnail), badge: x.availableEpisodes ? ((x.availableEpisodes.sub || x.availableEpisodes.dub || 0) + ' ep') : '' });
  const list = async (search, page, what) => {
    const j = await api({ search, limit: 26, page: page || 1, translationType: 'sub', countryOrigin: search.countryOrigin || 'ALL' }, H_LIST, what, Q_LIST);
    const e = (((j.data || {}).shows || {}).edges) || [];
    log(what + ': ' + e.length + ' items' + (e[0] ? ', fields: ' + Object.keys(e[0]).join(',') : ''));
    return e.filter(x => x && x._id).map(card);
  };

  /* source links come hex-coded: every byte is the character XOR 56, written as two hex digits */
  const unhex = s => { let o = ''; for (let i = 0; i + 1 < s.length; i += 2) { o += String.fromCharCode(parseInt(s.substr(i, 2), 16) ^ 56); } return o; };
  const decode = u => { u = String(u || ''); if (u.indexOf('--') === 0) { return unhex(u.replace(/^-+/, '')); } return u; };
  const numSort = (a, b) => (parseFloat(a) || 0) - (parseFloat(b) || 0);

  BZ.register({
    id: 'anichi',
    name: 'AniChi',
    version: 10,
    base: SITE,
    test: 'naruto',

    async home() {
      const defs = [
        ['Latest anime', {}, 'ALL'],
        ['Latest donghua', {}, 'CN'],
        ['Latest movies', { types: ['Movie'] }, 'ALL']
      ];
      const rows = [];
      for (const d of defs) {
        try {
          const s = Object.assign({}, d[1]); s.countryOrigin = d[2];
          const j = await api({ search: d[1], limit: 26, page: 1, translationType: 'sub', countryOrigin: d[2] }, H_LIST, 'home ' + d[0], Q_LIST);
          const e = (((j.data || {}).shows || {}).edges) || [];
          log('home ' + d[0] + ': ' + e.length + ' items' + (e[0] ? ', fields: ' + Object.keys(e[0]).join(',') : ''));
          const items = e.filter(x => x && x._id).map(card);
          if (items.length) { rows.push({ title: d[0], items }); }
        } catch (e) { log('home ' + d[0] + ': ' + e.message); }
      }
      return { rows };
    },

    async search(qy, page) {
      if (String(qy).trim().toLowerCase() === 'log') { return [{ id: 'log', title: 'AniChi log', poster: '', badge: 'LOG' }]; }
      const j = await api({ search: { query: String(qy), allowAdult: false, allowUnknown: false }, limit: 26, page: page || 1, translationType: 'sub', countryOrigin: 'ALL' }, H_LIST, 'search "' + qy + '"', Q_LIST);
      const e = (((j.data || {}).shows || {}).edges) || [];
      log('search "' + qy + '": ' + e.length + ' results');
      return e.filter(x => x && x._id).map(card);
    },

    async details(id) {
      if (id === 'log') { return { title: 'AniChi log', poster: '', description: readLog() || 'The log is empty. Open Home, a search or a title, then search "log" again.', genres: [], episodes: [] }; }
      const j = await api({ _id: String(id) }, H_SHOW, 'details ' + id, Q_SHOW);
      const s = ((j.data || {}).show) || {};
      const det = s.availableEpisodesDetail || {};
      const subs = (det.sub || []).map(String), dubs = (det.dub || []).map(String);
      const all = {}; subs.concat(dubs).forEach(e => { all[e] = 1; });
      const nums = Object.keys(all).sort(numSort);
      log('details ' + id + ': ' + nums.length + ' episodes (sub ' + subs.length + ', dub ' + dubs.length + ')');
      if (!nums.length) { throw new Error('No episodes found. Search "log" in AniChi and send the log.'); }
      const desc = String(s.description || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '');
      return {
        title: nm(s), poster: img(s.thumbnail), description: desc, genres: (s.genres || []).map(String),
        episodes: nums.map(n => ({ id: id + '|' + n, number: n, title: 'Episode ' + n + (dubs.indexOf(n) >= 0 && subs.indexOf(n) >= 0 ? ' (sub, dub)' : dubs.indexOf(n) >= 0 ? ' (dub)' : '') }))
      };
    },

    async streams(epId) {
      const p = String(epId).split('|'); const show = p[0], ep = p.slice(1).join('|');
      const out = []; let gated = false;
      for (const tt of ['sub', 'dub']) {
        let j;
        try { j = await api({ showId: show, translationType: tt, episodeString: ep }, H_EP, 'episode ' + ep + ' ' + tt, Q_EP); } catch (e) { log(e.message); continue; }
        const d = j.data || {};
        const raw = JSON.stringify(j);
        if (/tobeparsed|need_captcha|captcha|turnstile|challenge/i.test(raw)) { gated = true; log('episode ' + ep + ': the server asked for a human check (NEED_CAPTCHA). BlooBZ does not do that, so no streams here.'); break; }
        if (!(((d.episode || {}).sourceUrls) || []).length) { log('episode ' + ep + ' ' + tt + ' raw answer: ' + raw.slice(0, 260)); }
        if (d.tobeparsed) { gated = true; log('episode ' + ep + ' ' + tt + ': the server sent the sources in a protected form (needs a browser check). Stopping here.'); continue; }
        const src = ((d.episode || {}).sourceUrls) || [];
        log('episode ' + ep + ' ' + tt + ': ' + src.length + ' sources: ' + src.map(x => x.sourceName).join(', '));
        src.sort((a, b) => (b.priority || 0) - (a.priority || 0));
        const jobs = src.slice(0, 10).map(async s => {
          const url = decode(s.sourceUrl);
          const label = (s.sourceName || 'Server') + ' ' + tt.toUpperCase();
          if (/^\/apivtwo\//.test(url) || /\/apivtwo\//.test(url)) {
            const path = url.replace(/^https?:\/\/[^/]+/, '').replace(/\/clock\?/, '/clock.json?');
            const r = await fetchText(CLOCK + path, { headers: { Referer: SITE + '/' } });
            let c = null; try { c = JSON.parse(r.body); } catch (e) { /* ignore */ }
            if (!c || !c.links) { log(label + ': ' + r.status + ' ' + r.body.slice(0, 80).replace(/\s+/g, ' ')); return; }
            c.links.forEach(l => {
              if (!l || !l.link) { return; }
              const hls = l.hls === true || /\.m3u8/.test(l.link);
              const subsL = (l.subtitles || []).filter(x => x && x.src).map(x => ({ lang: x.label || x.lang || 'Subtitle', url: x.src }));
              const h = Object.assign({ referer: SITE + '/', ua: UA }, (l.headers && l.headers.Referer) ? { referer: l.headers.Referer } : {});
              out.push({ name: label, url: l.link, type: hls ? 'hls' : 'mp4', quality: l.resolutionStr || 'Auto', headers: h, subs: subsL });
            });
          } else if (/^https?:\/\//.test(url)) {
            out.push({ name: label + ' (web)', url, type: 'embed', quality: 'Auto' });
          }
        });
        await Promise.all(jobs.map(x => x.catch(e => log('source error: ' + e.message))));
      }
      out.sort((a, b) => (a.type === 'embed' ? 1 : 0) - (b.type === 'embed' ? 1 : 0));
      log('streams ready: ' + out.length);
      if (gated) {
        /* The site wants a person to pass its check. Load its own episode page the normal way: the app shows its "tap the check" screen,
           you tap it yourself, and we read whatever links the page then shows. Nothing is solved for you. */
        const pageUrl = 'https://mkissa.to/anime/' + show + '/p-' + ep + '-sub';
        try {
          log('opening the site episode page, tap its check if the app shows one');
          if (typeof BZ.web === 'function' || typeof BZ.browse === 'function') {
            /* the app's browser watches every request the page makes (also inside frames); once you pass the site's check we read the video link it loads */
            try {
              const WIDE = /\.(m3u8|mp4|mpd|m4s)(\?|#|$)|\/(clock|apivtwo|sources?|playlist|master|stream|hls|embed|player)[\/.?]/i;
              let hh = '', urls = [], pg = pageUrl;
              if (typeof BZ.web === 'function') {
                const w = await BZ.web(pageUrl, { capture: WIDE, wait: 90000, referer: SITE + '/' });
                hh = String(w.html || ''); urls = w.urls || []; pg = w.url || pageUrl;
                log('browser -> ' + (hh ? 'ok' : 'no page') + ', ' + urls.length + ' requests matched');
              } else {
                const bb = await BZ.browse(pageUrl, { until: 'media', sniff: ['m3u8', 'mp4'], timeout: 90000, referer: SITE + '/' });
                hh = String((bb && bb.html) || ''); urls = ((bb && bb.media) || []).map(m => m.url);
                log('browser -> ' + (bb && bb.ok ? 'ok' : 'no page') + ', ' + urls.length + ' media links');
              }
              log('page hints: ' + hh.length + ' chars; ' + ['turnstile', 'cf-chl', 'captcha', '<iframe', '<video', 'm3u8', 'Just a moment'].filter(k => hh.toLowerCase().indexOf(k.toLowerCase()) >= 0).join(', ') + '; title: ' + ((hh.match(/<title[^>]*>([^<]*)/i) || [])[1] || '-').trim().slice(0, 40));
              log('page start: ' + hh.replace(/\s+/g, ' ').slice(0, 260));
              log('scripts: ' + (hh.match(/<script[^>]+src=["'][^"']+/gi) || []).slice(0, 4).map(x => x.replace(/^.*src=["']/i, '').slice(0, 70)).join(' , ') + ' | links: ' + (hh.match(/<a[^>]+href=["'][^"']+/gi) || []).slice(0, 3).map(x => x.replace(/^.*href=["']/i, '').slice(0, 60)).join(' , '));
              urls.slice(0, 10).forEach(u => log('request: ' + String(u).slice(0, 110)));
              const sn = {};
              urls.forEach(u => {
                if (!u || sn[u] || !/\.(m3u8|mp4)(\?|#|$)/i.test(u)) { return; } sn[u] = 1;
                const hls = /m3u8/i.test(u);
                out.push({ name: 'AniChi site ' + (hls ? 'HLS' : 'MP4'), url: u, type: hls ? 'hls' : 'mp4', quality: 'Auto', headers: { referer: 'https://mkissa.to/', origin: 'https://mkissa.to', ua: UA } });
              });
            } catch (e) { log('browser failed: ' + String(e && e.message || e).slice(0, 80)); }
          }
          if (out.some(x => x.type !== 'embed')) { log('links found on the page: ' + out.length); throw new Error('__done'); }
          const r = await BZ.get(pageUrl, { referer: SITE + '/' });
          const body = String(r.body || '').replace(/\\\//g, '/').replace(/\\u0026/g, '&').replace(/&amp;/g, '&');
          log('site page -> ' + r.status + ', ' + body.length + ' chars, title: ' + ((body.match(/<title[^>]*>([^<]*)/i) || [])[1] || '-').trim().slice(0, 50));
          const seen = {};
          (body.match(/https?:\/\/[^'"\s<>\\)]+\.(?:m3u8|mp4)[^'"\s<>\\)]*/gi) || []).forEach(u => {
            if (seen[u]) { return; } seen[u] = 1;
            out.push({ name: 'AniChi site ' + (/\.m3u8/i.test(u) ? 'HLS' : 'MP4'), url: u, type: /\.m3u8/i.test(u) ? 'hls' : 'mp4', quality: 'Auto', headers: { referer: 'https://mkissa.to/', origin: 'https://mkissa.to', ua: UA } });
          });
          log('links found on the page: ' + out.length);
        } catch (e) { if (!(e && e.message === '__done')) { log('site page failed: ' + String(e && e.message || e).slice(0, 80)); } }
      }
      if (gated || !out.length) {
        /* the site wants a person to pass its check: hand over its own episode page so the web player shows it and you tap it yourself */
        ['sub', 'dub'].forEach(tt => { out.push({ name: 'AniChi site ' + tt.toUpperCase() + ' (web, may ask you to tap a check)', url: 'https://mkissa.to/anime/' + show + '/p-' + ep + '-' + tt, type: 'embed', quality: 'Auto' }); });
        log('gave the site episode page as a web player (you pass its check yourself)');
      }
      if (!out.length) {
        throw new Error(gated ? 'AniChi only plays after a human check (captcha) on its website, and BlooBZ does not do that. You can browse titles here, but episodes will not play.' : 'No playable link found. Search "log" in AniChi and send the log.');
      }
      return out;
    }
  });
})();
