/* ReAnime plugin for BlooBZ (reanime.to). */
(() => {
  const BASE = 'https://reanime.to';
  const UA = 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';
  const unesc = s => String(s || '').replace(/\\u0026/g, '&').replace(/\\u002F/g, '/').replace(/\\\//g, '/').replace(/&amp;/g, '&');
  const text = el => String((el && el.textContent) || '').replace(/\s+/g, ' ').trim();
  const abs = u => { u = unesc(u).trim(); if (!u) { return ''; } return BZ.abs(u, BASE + '/'); };
  const directMedia = (body, page) => {
    const source = unesc(body).replace(/&amp;/g, '&');
    const re = /((?:https?:)?\/\/[^"'<>\\\s`]+?\.(?:m3u8|mp4)(?:\?[^"'<>\\\s`]*)?|\/[^"'<>\\\s`]*?\.(?:m3u8|mp4)(?:\?[^"'<>\\\s`]*)?)/gi;
    const out = [], seen = {};
    let m;
    while ((m = re.exec(source))) {
      const url = BZ.abs(m[1].replace(/[),;]+$/, ''), page);
      if (!url || seen[url]) { continue; }
      seen[url] = 1;
      out.push({ url, type: /\.m3u8(?:[?#]|$)/i.test(url) ? 'hls' : 'mp4' });
    }
    return out;
  };
  const mediaIds = body => {
    const source = unesc(String(body || '')).replace(/&quot;/g, '"').replace(/&#0?39;/g, "'");
    const anilist = source.match(/\/bx(\d+)-/) || source.match(/["']?anilist(?:_id|Id)["']?\s*[:=]\s*["']?(\d+)/i);
    const tmdb = source.match(/["']?(?:themoviedb_id|tmdb(?:_id|Id)?)["']?\s*[:=]\s*["']?(\d+)/i);
    return { anilistId: anilist ? anilist[1] : '', tmdbId: tmdb ? tmdb[1] : '' };
  };
  const json = async r => {
    const body = unesc(String(r.body || '').trim());
    if (!body) { return null; }
    try { return JSON.parse(body); } catch (e) { return null; }
  };

  BZ.register({
    id: 'reanime',
    name: 'ReAnime',
    version: 3,
    base: BASE,

    async api(path, extra) {
      const r = await BZ.get(BASE + path, Object.assign({
        referer: BASE + '/',
        origin: BASE,
        ua: UA
      }, extra || {}));
      if (r.status < 200 || r.status >= 300) {
        throw new Error('ReAnime answered ' + r.status + (r.status === 403 || r.status === 503 || r.status === 429 ? ' (blocked by protection page)' : ''));
      }
      return r;
    },

    titleValue(o) {
      if (!o) { return ''; }
      if (typeof o === 'string') { return o; }
      return o.english || o.user_preferred || o.romaji || o.native || o.en || '';
    },

    posterValue(o) {
      if (!o) { return ''; }
      if (typeof o === 'string') { return abs(o); }
      return abs(o.extra_large || o.extraLarge || o.large || o.medium || o.thumbnail || o.url || '');
    },

    card(o) {
      const slug = o && (o.anime_id || o.slug || o.id);
      if (!slug) { return null; }
      const title = this.titleValue(o.title || o.name || o);
      if (!title) { return null; }
      return {
        id: '/anime/' + String(slug),
        title,
        poster: this.posterValue(o.cover_image || o.coverImage || o.poster || o.image),
        badge: o.format || o.status || o.type || ''
      };
    },

    fromArray(data) {
      let arr = data;
      if (arr && !Array.isArray(arr)) { arr = arr.results || arr.hits || arr.data || arr.anime || arr.items || []; }
      if (!Array.isArray(arr)) { return []; }
      const out = [], seen = {};
      arr.forEach(o => {
        const c = this.card(o);
        if (c && !seen[c.id]) { seen[c.id] = 1; out.push(c); }
      });
      return out;
    },

    cardsFromHtml(body) {
      const doc = BZ.html(body), out = [], seen = {};
      doc.querySelectorAll('a[href*="/anime/"]').forEach(a => {
        const href = a.getAttribute('href') || '';
        const m = href.match(/\/anime\/([^/?#]+)/);
        if (!m) { return; }
        const slug = m[1];
        if (seen[slug]) { return; }
        seen[slug] = 1;
        let title = text(a.querySelector('h2,h3,[class*="title"]')) ||
          text(a.querySelector('img')) ||
          String(a.getAttribute('title') || '').trim();
        const img = a.querySelector('img');
        let poster = '';
        if (img) { poster = abs(img.getAttribute('data-src') || img.getAttribute('data-lazy-src') || img.getAttribute('src') || ''); }
        if (!title) { title = slug.replace(/[-_]/g, ' '); }
        out.push({ id: '/anime/' + slug, title, poster, badge: '' });
      });
      return out;
    },

    async home(page) {
      const n = Math.max(1, parseInt(page, 10) || 1);
      try {
        const j = await json(await this.api('/api/v1/home?limit=20&page=' + n));
        if (j) {
          const rows = [];
          [['latest_aired', 'Latest Episodes'], ['new_on_site', 'New on Site'], ['trending', 'Trending'], ['upcoming', 'Upcoming']].forEach(section => {
            const items = this.fromArray(j[section[0]]);
            if (items.length) { rows.push({ title: section[1], items }); }
          });
          if (rows.length) { return { rows }; }
        }
      } catch (e) { BZ.log('ReAnime home API: ' + e.message); }

      const r = await this.api('/home');
      const body = unesc(r.body);
      const rows = [];
      [['latest_aired', 'Latest Episodes'], ['new_on_site', 'New on Site'], ['trending', 'Trending'], ['upcoming', 'Upcoming']].forEach(section => {
        const re = new RegExp(`["']?${section[0]}["']?\\s*:\\s*\\[`);
        const match = body.match(re);
        if (!match) { return; }
        const start = body.indexOf('[', match.index);
        let depth = 0, end = -1;
        for (let i = start; i < body.length; i++) {
          if (body[i] === '[') { depth++; }
          if (body[i] === ']') { depth--; if (depth === 0) { end = i + 1; break; } }
        }
        if (end < 0) { return; }
        try {
          const arr = JSON.parse(body.slice(start, end));
          const items = this.fromArray(arr);
          if (items.length) { rows.push({ title: section[1], items }); }
        } catch (e) { /* not JSON */ }
      });
      if (!rows.length) {
        const doc = BZ.html(body);
        const items = this.cardsFromHtml(body);
        if (items.length) { rows.push({ title: 'Latest', items }); }
      }
      return { rows };
    },

    async search(query, page) {
      const p = Math.max(1, parseInt(page, 10) || 1);
      const offset = (p - 1) * 30;
      try {
        const j = await json(await this.api('/api/v1/search?limit=30&offset=' + offset + '&q=' + encodeURIComponent(query)));
        if (j) {
          const items = this.fromArray(j);
          if (items.length) { return items; }
        }
      } catch (e) { BZ.log('ReAnime search API: ' + e.message); }
      const r = await this.api('/search?q=' + encodeURIComponent(query));
      return this.cardsFromHtml(r.body);
    },

    async details(id) {
      const slug = String(id).replace(/^https?:\/\/[^/]+/, '').replace(/^\/anime\//, '').replace(/\/$/, '').split('?')[0];
      const epsRes = await this.api('/api/v1/anime/' + encodeURIComponent(slug) + '/episodes?limit=2000');
      const epsJson = await json(epsRes);
      let epsArray = epsJson;
      if (epsArray && !Array.isArray(epsArray)) { epsArray = epsArray.data || epsArray.episodes || epsArray.results || []; }

      let title = slug.replace(/[-_]/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
      let poster = '', description = '', genres = [];
      try {
        const watch = await this.api('/api/v1/watch/' + encodeURIComponent(slug) + '?ep=1&tz=UTC');
        const w = await json(watch);
        if (w) {
          const anime = w.anime || w;
          title = this.titleValue(anime.title || anime) || title;
          poster = this.posterValue(anime.cover_image || anime.coverImage || anime.poster || anime.image);
          description = anime.description || anime.synopsis || '';
          if (Array.isArray(anime.genres)) { genres = anime.genres.map(g => typeof g === 'string' ? g : g.name).filter(Boolean); }
        }
      } catch (e) { BZ.log('ReAnime watch metadata: ' + e.message); }

      if (!Array.isArray(epsArray)) { epsArray = []; }
      const episodes = [], seen = {};
      epsArray.forEach((ep, i) => {
        const number = ep.episode_number ?? ep.number ?? ep.episode;
        if (number === undefined || number === null) { return; }
        const n = String(number);
        if (seen[n]) { return; }
        seen[n] = 1;
        const epPoster = ep.thumbnail ? abs(ep.thumbnail) : poster;
        episodes.push({
          id: '/watch/' + slug + '?ep=' + encodeURIComponent(n),
          number: n,
          title: ep.title || ('Episode ' + n),
          poster: epPoster
        });
      });
      if (!episodes.length) {
        const doc = BZ.html(String((await this.api('/anime/' + slug)).body || ''));
        doc.querySelectorAll('a[href*="/watch/"]').forEach(a => {
          const href = a.getAttribute('href') || '';
          const m = href.match(/[?&]ep=(\d+(?:\.\d+)?)/);
          if (!m || seen[m[1]]) { return; }
          seen[m[1]] = 1;
          episodes.push({ id: '/watch/' + slug + '?ep=' + m[1], number: m[1], title: 'Episode ' + m[1], poster });
        });
      }
      episodes.sort((a, b) => (parseFloat(a.number) || 0) - (parseFloat(b.number) || 0));
      if (!episodes.length) { throw new Error('No episodes found for this ReAnime title.'); }
      return { title, poster, description: String(description).replace(/<[^>]+>/g, '').trim(), genres, episodes };
    },

    async streams(id) {
      const url = String(id).replace(/^https?:\/\/[^/]+/, '');
      const slug = url.match(/\/watch\/([^/?#]+)/) ? url.match(/\/watch\/([^/?#]+)/)[1] : '';
      const ep = (url.match(/[?&]ep=(\d+(?:\.\d)?)/) || [])[1] || '1';
      if (!slug) { throw new Error('Invalid ReAnime episode id.'); }

      let anilistId = '', tmdbId = '';
      try {
        const watch = await this.api('/api/v1/watch/' + encodeURIComponent(slug) + '?ep=' + ep + '&tz=UTC');
        const ids = mediaIds(watch.body);
        anilistId = ids.anilistId;
        tmdbId = ids.tmdbId;
        if (!anilistId) {
          const j = await json(watch);
          anilistId = String((j && (j.anilist_id || j.anilistId || (j.anime && (j.anime.anilist_id || j.anime.anilistId)))) || '');
        }
      } catch (e) { BZ.log('ReAnime watch API: ' + e.message); }

      if (!anilistId || !tmdbId) {
        try {
          const page = await this.api(url);
          const ids = mediaIds(page.body);
          anilistId = anilistId || ids.anilistId;
          tmdbId = tmdbId || ids.tmdbId;
        } catch (e) { BZ.log('ReAnime episode page metadata: ' + e.message); }
      }

      const flixPath = anilistId
        ? '/api/flix/' + encodeURIComponent(anilistId) + '/' + encodeURIComponent(ep)
        : '/api/flix/0/' + encodeURIComponent(ep) + (tmdbId ? '?tmdb=' + encodeURIComponent(tmdbId) + '&season=1' : '');
      let servers = [];
      let serverError = '';
      try {
        const r = await this.api(flixPath);
        const j = await json(r);
        const payload = j && (j.data || j.results || j);
        if (Array.isArray(payload)) { servers = payload; }
        else if (payload && Array.isArray(payload.servers)) { servers = payload.servers; }
        else if (payload && Array.isArray(payload.sub)) { servers = payload.sub.concat(Array.isArray(payload.dub) ? payload.dub : []); }
        BZ.log('ReAnime server API: ' + servers.length + ' server entries, AniList ' + (anilistId || 'none') + ', TMDB ' + (tmdbId || 'none'));
      } catch (e) {
        serverError = e.message;
        BZ.log('ReAnime server API: ' + serverError);
      }

      const out = [], seen = {};
      for (const server of servers) {
        const link = unesc(server.dataLink || server.url || server.link || '');
        if (!link) { continue; }
        if (seen[link]) { continue; }
        seen[link] = 1;
        const name = server.serverName || server.name || 'Server';

        let media = [];
        let origin = '';
        try {
          const parsed = new URL(link);
          if (/^https?:$/.test(parsed.protocol)) { origin = parsed.origin; }
        } catch (e) { /* invalid links use the web fallback */ }
        if (origin && typeof BZ.nat === 'function') {
          try {
            const timeout = new Promise(resolve => setTimeout(() => resolve({ status: 0, body: '' }), 10000));
            const r = await Promise.race([BZ.nat(link, { method: 'GET', headers: { referer: BASE + '/', origin }, ua: UA }), timeout]);
            if (r && r.status >= 200 && r.status < 300) { media = directMedia(r.body || '', link); }
          } catch (e) { BZ.log('ReAnime ' + name + ' phone request: ' + e.message); }
        }
        try {
          if (!media.length) {
            const r = await BZ.get(link, { referer: BASE + '/', origin, ua: UA });
            media = directMedia(r.body || '', link);
          }
        } catch (e) { BZ.log('ReAnime ' + name + ': ' + e.message); }
        if (media.length) {
          media.forEach((source, i) => out.push({
            name: name + (media.length > 1 ? ' ' + (i + 1) : ''),
            url: source.url,
            type: source.type,
            quality: 'Auto',
            headers: { referer: origin + '/', origin, ua: UA }
          }));
          continue;
        }
        out.push({ name: name + ' (web)', url: link, type: 'embed', quality: 'Auto' });
      }
      if (!out.length) {
        throw new Error(serverError
          ? 'Could not load ReAnime servers for episode ' + ep + ': ' + serverError
          : 'No ReAnime servers returned for episode ' + ep + (anilistId || tmdbId ? '.' : ' (AniList/TMDB IDs were not found on the watch page).'));
      }
      return out;
    }
  });
})();
