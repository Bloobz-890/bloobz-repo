/* Anikoto plugin for BlooBZ. Search, details, posters, descriptions and episodes are read straight from anikoto.cz on your phone (like CloudStream).
   Only the video links still use the BlooBZ API, because the site encrypts them. */
/*HLS-START*//*HLS-END*/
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
