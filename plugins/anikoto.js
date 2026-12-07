/* Anikoto plugin for BlooBZ. Search, details, posters, descriptions and episodes are read straight from anikoto.cz on your phone (like CloudStream).
   Only the video links still use the BlooBZ API, because the site encrypts them. */
/*HLS-START*/
const HLSQ = (() => {
  const abs = (u, base) => { try { return new URL(u, base).href; } catch (e) { return u; } };
  const attrs = s => { const o = {}; const re = /([A-Z0-9-]+)=("[^"]*"|[^,]*)/g; let m; while ((m = re.exec(s))) { o[m[1]] = m[2].replace(/^"|"$/g, ''); } return o; };
  const timed = (p, ms) => Promise.race([p, new Promise(res => setTimeout(() => res({ status: 0, body: '' }), ms))]);
  /* A stream that points at an HLS master playlist hides its picture sizes. Read the playlist and give back one stream per size
     (best first) plus an "Auto" one, the way CloudStream lists 1080p / 720p / 480p. If the sound is a separate file, or the playlist
     cannot be read, the stream is kept whole and only labelled with its best size. */
  async function expand(st) {
    if (!st || st.type !== 'hls' || /\d{3,4}p/i.test(st.quality || '')) { return [st]; }
    let body = '';
    try {
      const h = st.headers || {}, hd = { accept: '*/*' };
      if (h.referer) { hd.referer = h.referer; } if (h.origin) { hd.origin = h.origin; } if (st.cookie) { hd.cookie = st.cookie; }
      const r = await timed(BZ.nat(st.url, { method: 'GET', headers: hd, ua: h.ua || '' }), 8000);
      if (r.status === 200) { body = String(r.body || ''); }
    } catch (e) { }
    if (!/#EXT-X-STREAM-INF/.test(body)) { return [st]; }
    const lines = body.split(/\r?\n/).map(x => x.trim()), vs = [];
    let separateAudio = false;
    for (let i = 0; i < lines.length; i++) {
      if (/^#EXT-X-MEDIA:/.test(lines[i]) && /TYPE=AUDIO/.test(lines[i]) && /URI=/.test(lines[i])) { separateAudio = true; }
      if (!/^#EXT-X-STREAM-INF:/.test(lines[i])) { continue; }
      const a = attrs(lines[i].slice(18)), m = /(\d+)x(\d+)/.exec(a.RESOLUTION || '');
      let j = i + 1; while (j < lines.length && (!lines[j] || lines[j][0] === '#')) { j++; }
      if (j >= lines.length) { break; }
      vs.push({ h: m ? +m[2] : 0, bw: +a.BANDWIDTH || 0, url: abs(lines[j], st.url) });
    }
    if (!vs.length) { return [st]; }
    const best = {}; vs.forEach(v => { if (!best[v.h] || v.bw > best[v.h].bw) { best[v.h] = v; } });
    const list = Object.keys(best).map(k => best[k]).sort((a, b) => b.h - a.h);
    const top = list[0].h;
    if (separateAudio || list.length < 2 || !top) { return [Object.assign({}, st, top ? { quality: top + 'p', h: top } : {})]; }
    const base = st.name;
    return list.map(v => Object.assign({}, st, { name: base + ' ' + (v.h ? v.h + 'p' : Math.round(v.bw / 1000) + 'k'), url: v.url, quality: v.h ? v.h + 'p' : '', h: v.h }))
      .concat([Object.assign({}, st, { name: base + ' Auto', quality: 'Auto', h: top - 1 })]);
  }
  /* expand every stream, then order: highest picture first, web players last, unknown sizes before them */
  async function all(streams) {
    const parts = await Promise.all((streams || []).map(s => expand(s).catch(() => [s])));
    const flat = [].concat(...parts);
    const key = s => s.type === 'embed' ? -2 : (s.h || parseInt(s.quality, 10) || -1);
    return flat.map((s, i) => [s, i]).sort((a, b) => (key(b[0]) - key(a[0])) || (a[1] - b[1])).map(x => x[0]);
  }
  return { expand, all, attrs };
})();
/*HLS-END*/
(() => {
  const B = 'https://anikoto.cz';
  const AJAX = { 'X-Requested-With': 'XMLHttpRequest', 'Accept': 'application/json, text/javascript, */*; q=0.01', 'Accept-Language': 'en-US,en;q=0.9' };
  const tx = e => ((e && e.textContent) || '').replace(/\s+/g, ' ').trim();
  const q1 = (d, s) => { try { return d.querySelector(s); } catch (e) { return null; } };
  const qa = (d, s) => { try { return [].slice.call(d.querySelectorAll(s)); } catch (e) { return []; } };
  const slugOf = h => { const m = String(h || '').match(/\/watch\/([^\/?#]+)/); return m ? m[1] : ''; };
  const img = e => { if (!e) { return ''; } const u = e.getAttribute('src') || e.getAttribute('data-src') || ''; return /^https?:/.test(u) && !/logo\.png/.test(u) ? u : ''; };

  function parseList(html) {
    const d = BZ.html(html), out = [], seen = {};
    qa(d, '#list-items .item, .item').forEach(it => {
      const a = q1(it, '.name') || q1(it, 'a[href*="/watch/"]');
      const slug = slugOf((a && a.getAttribute('href')) || (q1(it, 'a[href*="/watch/"]') || { getAttribute: () => '' }).getAttribute('href'));
      const title = tx(q1(it, '.name')) || (q1(it, 'img') && q1(it, 'img').getAttribute('alt')) || '';
      if (!slug || !title || seen[slug]) { return; }
      seen[slug] = 1;
      const eps = tx(q1(it, '.ep-status.total')) || tx(q1(it, '.ep-status.sub'));
      out.push({ id: slug, title, poster: img(q1(it, 'img')), badge: eps ? eps + ' eps' : '' });
    });
    return out;
  }

  function parseShow(html) {
    const d = BZ.html(html), w = q1(d, '#watch-main');
    const syn = q1(d, '.synopsis .content') || q1(d, '.synopsis');
    return {
      showId: w ? w.getAttribute('data-id') || '' : '',
      canon: w ? w.getAttribute('data-url') || '' : '',
      title: tx(q1(d, '.binfo h1.title') || q1(d, 'h1.title') || q1(d, 'h1')),
      poster: img(q1(d, '.binfo .poster img')) || img(q1(d, '[itemprop=image]')) || ((q1(d, 'meta[property="og:image"]') || { getAttribute: () => '' }).getAttribute('content') || ''),
      description: tx(syn).replace(/\s*\[more\]\s*$/i, ''),
      genres: qa(d, '.bmeta a[href*="/genre/"], .binfo a[href*="/genre/"]').map(tx).filter(Boolean).filter((g, i, a) => a.indexOf(g) === i)
    };
  }

  function parseEpisodes(res) {
    let html = '';
    try { const j = JSON.parse(res); html = typeof j.result === 'string' ? j.result : ''; } catch (e) { html = res; }
    const d = BZ.html(html), seen = {}, out = [];
    qa(d, 'a[data-num][data-ids]').forEach(a => {
      const n = a.getAttribute('data-num');
      if (!n || seen[n]) { return; }
      seen[n] = 1; out.push(n);
    });
    return out.sort((a, b) => parseFloat(a) - parseFloat(b));
  }

  async function phoneSearch(q) {
    const r = await BZ.get(B + '/filter?keyword=' + encodeURIComponent(q), { referer: B + '/' });
    if (r.status !== 200) { throw new Error('Anikoto ' + r.status); }
    return parseList(r.body);
  }

  async function apiSearch(q) {
    const j = await BZ.api('/search?q=' + encodeURIComponent(q) + '&type=sub&provider=anikoto2');
    return (j.results || []).map(r => ({ id: r.id, title: r.name, poster: '', badge: r.episodes ? Math.round(r.episodes) + ' eps' : '' }));
  }

  async function phoneDetails(slug) {
    const r = await BZ.get(B + '/watch/' + slug, { referer: B + '/' });
    if (r.status !== 200) { throw new Error('Anikoto ' + r.status); }
    const s = parseShow(r.body);
    if (!s.showId) { throw new Error('Anikoto page changed'); }
    const l = await BZ.get(B + '/ajax/episode/list/' + s.showId + '?style=grid&vrf=', { referer: s.canon || (B + '/watch/' + slug), headers: AJAX });
    const nums = parseEpisodes(l.body);
    if (!nums.length) { throw new Error('No episodes'); }
    return { title: s.title, poster: s.poster, description: s.description, genres: s.genres, episodes: nums.map(n => ({ id: slug + '|' + n, number: n, title: 'Episode ' + n })) };
  }

  async function apiDetails(real, title) {
    const get = t => BZ.api('/episodes?id=' + encodeURIComponent(real) + '&type=' + t).catch(() => null);
    const [sub, dub] = await Promise.all([get('sub'), get('dub')]);
    const list = (sub && sub.episodes && sub.episodes.length ? sub : dub) || { episodes: [] };
    return { title: title || 'Anime', poster: '', description: '', genres: [], episodes: list.episodes.map(e => ({ id: real + '|' + e.episode, number: e.episode, title: 'Episode ' + e.episode })) };
  }

  BZ.register({
    id: 'anikoto',
    name: 'Anikoto',
    version: 7,
    base: B,
    test: 'one piece',

    async home() {
      const j = await BZ.api('/home');
      const mk = l => (l || []).slice(0, 18).map(a => ({ id: 'q:' + (a.title || a.romaji || ''), title: a.title || a.romaji || '', poster: a.poster || a.poster_small || '', badge: a.episodes ? a.episodes + ' eps' : '' })).filter(x => x.title);
      return { rows: [
        { title: 'Trending', items: mk(j.trending) },
        { title: 'Recent episodes', items: mk(j.recent) },
        { title: 'Popular', items: mk(j.popular) },
        { title: 'Airing now', items: mk(j.airing) }
      ] };
    },

    async search(q) {
      try { const r = await phoneSearch(q); if (r.length) { return r; } } catch (e) { BZ.log('Anikoto phone search failed: ' + (e && e.message)); }
      return apiSearch(q);
    },

    async details(id) {
      let real = id, title = '';
      if (id.indexOf('q:') === 0) {
        title = id.slice(2);
        const r = await this.search(title);
        if (!r.length) { throw new Error('Not found on Anikoto: ' + title); }
        real = r[0].id; title = r[0].title;
      }
      try { const d = await phoneDetails(real); if (!d.title) { d.title = title; } return d; } catch (e) { BZ.log('Anikoto phone details failed: ' + (e && e.message)); }
      return apiDetails(real, title);
    },

    async streams(epId) {
      const k = epId.lastIndexOf('|');
      const id = epId.slice(0, k), ep = epId.slice(k + 1);
      const get = t => BZ.api('/stream?id=' + encodeURIComponent(id) + '&ep=' + encodeURIComponent(ep) + '&type=' + t).then(j => (j.streams || []).map(s => [t, s])).catch(() => []);
      const all = (await Promise.all([get('sub'), get('dub')])).flat();
      const seen = {};
      const list = all.map(([t, s]) => {
        let name = t.toUpperCase() + ' - ' + (s.provider || 'Server');
        seen[name] = (seen[name] || 0) + 1;
        if (seen[name] > 1) { name += ' ' + seen[name]; }
        const h = s.headers || {};
        return { name, url: s.url, type: s.hls === false ? 'mp4' : 'hls', quality: s.resolution || '', headers: { referer: h.referer || '', origin: h.origin || '' }, subs: (s.subtitles || []).map(x => ({ lang: x.label, url: x.url })) };
      });
      return await HLSQ.all(list);
    }
  });
  window.__anikotoTest = { parseList, parseShow, parseEpisodes };
})();
