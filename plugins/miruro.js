/* Miruro metadata catalog for BlooBZ. Playback routes are intentionally not implemented. */
BZ.register({
  id: 'miruro',
  name: 'Miruro',
  version: 1,
  base: 'https://www.miruro.to',

  apiHosts: [
    'https://api.hiyori.tv',
    'https://miruro.zenos.my.id',
    'https://www.neoanime.tv'
  ],

  async api(path) {
    let lastError;
    for (const host of this.apiHosts) {
      try {
        const origin = new URL(host).origin;
        const r = await BZ.get(host + '/' + String(path || '').replace(/^\/+/, ''), {
          referer: this.base + '/',
          origin,
          ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          headers: { Accept: 'application/json' }
        });
        if (r.status < 200 || r.status >= 300) {
          throw new Error('Miruro API answered ' + r.status);
        }
        const data = BZ.json(r.body);
        if (!data || typeof data !== 'object') { throw new Error('Miruro API returned invalid JSON'); }
        if (data.success === false) { throw new Error(String(data.message || data.error || 'Miruro API reported failure')); }
        return data.results && typeof data.results === 'object' ? data.results : data;
      } catch (e) {
        lastError = e;
        BZ.log('Miruro API ' + host + ': ' + e.message);
      }
    }
    throw new Error('All Miruro metadata API hosts failed: ' + (lastError ? lastError.message : 'unknown error'));
  },

  title(value) {
    if (typeof value === 'string') { return value.trim(); }
    if (!value || typeof value !== 'object') { return ''; }
    return String(value.english || value.romaji || value.native || '').trim();
  },

  card(item) {
    if (!item || item.id == null) { return null; }
    const title = this.title(item.title || item.name || item.title_romaji || item.romaji);
    const id = Number(item.id);
    if (!title || !Number.isSafeInteger(id) || id < 1 || item.isAdult === true || item.is_adult === true) { return null; }
    const cover = item.coverImage || item.cover || item.poster || {};
    const poster = typeof cover === 'string' ? cover : (cover.extraLarge || cover.large || cover.medium || '');
    const year = item.seasonYear || item.year || '';
    const format = item.format || '';
    return {
      id: String(id),
      title: title + (year ? ' (' + year + ')' : ''),
      poster: poster ? BZ.abs(poster, this.base + '/') : '',
      badge: [format, item.status].filter(Boolean).join(' - ')
    };
  },

  items(payload) {
    let rows = Array.isArray(payload) ? payload :
      (payload && (payload.results || payload.suggestions || payload.items || payload.anime || payload.data)) || [];
    if (!Array.isArray(rows) && rows && Array.isArray(rows.data)) { rows = rows.data; }
    if (!Array.isArray(rows)) { return []; }
    const result = [], seen = {};
    rows.forEach(item => {
      const card = this.card(item);
      if (card && !seen[card.id]) { seen[card.id] = 1; result.push(card); }
    });
    return result;
  },

  async home(page) {
    const p = Math.max(1, parseInt(page, 10) || 1);
    const sections = [
      ['spotlight', 'Spotlight'],
      ['trending', 'Trending'],
      ['recent', 'Recently Updated'],
      ['popular', 'Popular'],
      ['upcoming', 'Upcoming']
    ];
    const rows = await Promise.all(sections.map(async section => {
      try {
        const items = this.items(await this.api(section[0] + '?page=' + p + '&per_page=20'));
        return items.length ? { title: section[1], items } : null;
      } catch (e) {
        BZ.log('Miruro ' + section[0] + ': ' + e.message);
        return null;
      }
    }));
    return { rows: rows.filter(Boolean) };
  },

  async search(query, page) {
    const q = String(query || '').trim();
    if (!q) { return []; }
    const p = Math.max(1, parseInt(page, 10) || 1);
    return this.items(await this.api('search?query=' + encodeURIComponent(q) + '&page=' + p + '&per_page=20'));
  },

  animeId(id) {
    const m = String(id || '').match(/(?:miruro:\/\/anime\/|\/info\/|\/)?(\d+)(?:[/?#]|$)/i);
    if (!m || !Number.isSafeInteger(Number(m[1])) || Number(m[1]) < 1) {
      throw new Error('Invalid Miruro anime id.');
    }
    return Number(m[1]);
  },

  episodeItems(payload, animeId) {
    if (payload && payload.results && payload.results.providers) { payload = payload.results; }
    const providers = payload && payload.providers || {};
    const episodes = Array.isArray(payload && payload.episodes) ? payload.episodes : [];
    Object.keys(providers).forEach(name => {
      const entry = providers[name] || {};
      const lists = entry.episodes || entry;
      ['sub', 'dub'].forEach(category => {
        if (!Array.isArray(lists[category])) { return; }
        lists[category].forEach(ep => {
          if (ep) { episodes.push(Object.assign({ category }, ep)); }
        });
      });
    });

    const byNumber = {};
    episodes.forEach(ep => {
      const number = Number(ep && (ep.number || ep.episode || ep.ep));
      if (!(number > 0) || !Number.isFinite(number)) { return; }
      const key = String(number);
      if (!byNumber[key]) {
        byNumber[key] = {
          id: 'miruro://episode/' + animeId + '/' + key,
          number: key,
          title: String(ep.title || ('Episode ' + key)),
          poster: ep.image || ep.thumbnail ? BZ.abs(ep.image || ep.thumbnail, this.base + '/') : ''
        };
      }
    });
    return Object.keys(byNumber).sort((a, b) => Number(a) - Number(b)).map(n => byNumber[n]);
  },

  async details(id) {
    const animeId = this.animeId(id);
    const results = await Promise.all([
      this.api('info/' + animeId),
      this.api('episodes/' + animeId)
    ]);
    let meta = results[0] && results[0].data ? results[0].data : results[0];
    if (meta && meta.results && typeof meta.results === 'object') { meta = meta.results; }
    const title = this.title(meta && (meta.title || meta.name)) || 'Anime ' + animeId;
    const cover = meta && (meta.coverImage || meta.cover || meta.poster);
    const poster = typeof cover === 'string' ? cover : cover && (cover.extraLarge || cover.large || cover.medium) || '';
    const description = String((meta && meta.description) || '').replace(/<[^>]*>/g, '').trim();
    const genres = meta && Array.isArray(meta.genres) ? meta.genres.filter(g => typeof g === 'string') : [];
    return {
      title,
      poster: poster ? BZ.abs(poster, this.base + '/') : '',
      description,
      genres,
      episodes: this.episodeItems(results[1], animeId)
    };
  },

  async streams() {
    throw new Error('Miruro is metadata-only in BlooBZ; playback is not supported.');
  }
});
