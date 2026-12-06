/* Anikoto plugin for BlooBZ. Uses the BlooBZ API (anikoto.cz scraper) for search, episodes and direct M3U8 streams, Sub and Dub together. */
/*HLS-START*//*HLS-END*/
BZ.register({
  id: 'anikoto',
  name: 'Anikoto',
  version: 2,
  base: 'https://anikoto.cz',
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

  /* Posters: read straight from the Anikoto search page on the phone (no server needed). Same page and selectors the API reads. */
  async pics(q) {
    const out = {};
    try {
      const r = await BZ.get('https://anikoto.cz/filter?keyword=' + encodeURIComponent(q), { referer: 'https://anikoto.cz/' });
      const doc = BZ.html(r && r.body);
      doc.querySelectorAll('#list-items .item').forEach(el => {
        const t = ((el.querySelector('.name, .d-title') || {}).textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
        const im = el.querySelector('img');
        let u = im ? (im.getAttribute('data-src') || im.getAttribute('data-original') || im.getAttribute('data-lazy-src') || im.getAttribute('src') || '') : '';
        if (u && !/^data:/.test(u)) { u = BZ.abs(u, 'https://anikoto.cz/'); if (/^https:/.test(u) && t) { out[t] = u; } }
      });
    } catch (e) { BZ.log('poster lookup failed: ' + (e && e.message)); }
    return out;
  },

  async search(q) {
    const [j, pm] = await Promise.all([BZ.api('/search?q=' + encodeURIComponent(q) + '&type=sub&provider=anikoto2'), this.pics(q)]);
    return (j.results || []).map(r => ({ id: r.id, title: r.name, poster: r.poster || r.image || r.thumbnail || pm[String(r.name || '').replace(/\s+/g, ' ').trim().toLowerCase()] || '', badge: r.episodes ? Math.round(r.episodes) + ' eps' : '' }));
  },

  async details(id) {
    let real = id, title = '', pic = '';
    if (id.indexOf('q:') === 0) {
      title = id.slice(2);
      const r = await this.search(title);
      if (!r.length) { throw new Error('Not found on Anikoto: ' + title); }
      real = r[0].id; title = r[0].title; pic = r[0].poster || '';
    }
    const get = t => BZ.api('/episodes?id=' + encodeURIComponent(real) + '&type=' + t).catch(() => null);
    const [sub, dub] = await Promise.all([get('sub'), get('dub')]);
    const list = (sub && sub.episodes && sub.episodes.length ? sub : dub) || { episodes: [] };
    return {
      title: title || 'Anime',
      poster: pic,
      description: '',
      genres: [],
      episodes: list.episodes.map(e => ({ id: real + '|' + e.episode, number: e.episode, title: 'Episode ' + e.episode }))
    };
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
      return {
        name, url: s.url, type: s.hls === false ? 'mp4' : 'hls', quality: s.resolution || '',
        headers: { referer: h.referer || '', origin: h.origin || '' },
        subs: (s.subtitles || []).map(x => ({ lang: x.label, url: x.url }))
      };
    });
    return await HLSQ.all(list);
  }
});
