/* AniChan plugin for BlooBZ (anichan.to).
   v1: Home, search, details and episode lists follow the site's page layout.
   Streams: the finder looks for direct video links, subtitle files and embedded players on the watch page,
   and writes what it saw to the plugin log (Settings > About > Plugin test log) so it can be tuned from a real run. */
BZ.register({
  id: 'anichan',
  name: 'AniChan',
  version: 4,
  base: 'https://anichan.to',

  async page(path) {
    const r = await BZ.get(this.abs(path), { referer: this.base + '/' });
    const body = String(r.body || '');
    this.log('GET ' + path + ' -> ' + r.status + ', ' + body.length + ' chars');
    if (r.status < 200 || r.status >= 300) { throw new Error('Site answered ' + r.status + (r.status === 403 || r.status === 503 || r.status === 429 ? ' (blocked by protection page)' : '')); }
    return body;
  },

  // Keeps the last lines so they can be read inside the app: search "log" in AniChan, open the "AniChan log" card.
  log(m) {
    BZ.log(m);
    try {
      const d = new Date(), z = n => (n < 10 ? '0' : '') + n;
      let l = []; try { l = JSON.parse(localStorage.getItem('bz_anichan_log') || '[]'); } catch (e) { l = []; }
      l.push(z(d.getHours()) + ':' + z(d.getMinutes()) + ':' + z(d.getSeconds()) + ' ' + String(m));
      if (l.length > 150) { l = l.slice(-150); }
      localStorage.setItem('bz_anichan_log', JSON.stringify(l));
    } catch (e) { /* storage not available */ }
  },

  readLog() {
    try { const l = JSON.parse(localStorage.getItem('bz_anichan_log') || '[]'); return l.length ? l.join('\n') : ''; } catch (e) { return ''; }
  },

  abs(u) { return BZ.abs(u, this.base + '/'); },

  // '/anime/207329/some-slug' -> '207329/some-slug' (two parts = a show, three parts = an episode)
  parts(href) {
    const m = String(href || '').replace(/^https?:\/\/[^/]+/i, '').match(/^\/anime\/(\d+)\/([^/?#]+)(?:\/([^/?#]+))?/);
    return m ? { show: m[1] + '/' + m[2], ep: m[3] || '' } : null;
  },

  img(a) {
    const i = a.querySelector('img');
    if (!i) { return ''; }
    let s = i.getAttribute('data-src') || i.getAttribute('data-lazy-src') || i.getAttribute('src') || '';
    if (!s || /^data:/.test(s)) {
      const ss = i.getAttribute('srcset') || i.getAttribute('data-srcset') || '';
      s = ss.split(',')[0].trim().split(' ')[0] || '';
    }
    return s ? this.abs(s) : '';
  },

  card(a) {
    const p = this.parts(a.getAttribute('href'));
    if (!p || p.ep) { return null; }
    const i = a.querySelector('img');
    let title = (a.getAttribute('title') || (i && i.getAttribute('alt')) || '').trim();
    if (!title) {
      const t = a.querySelector('h1,h2,h3,h4,[class*="title"]');
      title = ((t && t.textContent) || '').trim();
    }
    if (!title) { return null; }
    const txt = (a.textContent || '').replace(/\s+/g, ' ');
    const sub = (txt.match(/SUB\s*(\d+)/i) || [])[1];
    const dub = (txt.match(/DUB\s*(\d+)/i) || [])[1];
    const badge = [sub ? 'SUB ' + sub : '', dub ? 'DUB ' + dub : ''].filter(Boolean).join(' ');
    return { id: p.show, title, poster: this.img(a), badge };
  },

  cards(root, seen) {
    const out = [];
    root.querySelectorAll('a[href*="/anime/"]').forEach(a => {
      const c = this.card(a);
      if (c && !seen[c.id]) { seen[c.id] = 1; out.push(c); }
    });
    return out;
  },

  async home() {
    const doc = BZ.html(await this.page('/'));
    const rows = [];
    let cur = { title: 'Featured', items: [] };
    const seen = {};
    doc.querySelectorAll('h1,h2,h3,a[href*="/anime/"]').forEach(el => {
      if (/^H[1-3]$/.test(el.tagName)) {
        const t = (el.textContent || '').replace(/\s+/g, ' ').trim();
        if (t && t.length < 40 && !el.closest('a')) {
          if (cur.items.length) { rows.push(cur); }
          cur = { title: t, items: [] };
        }
        return;
      }
      const c = this.card(el);
      if (c && !seen[c.id]) { seen[c.id] = 1; cur.items.push(c); }
    });
    if (cur.items.length) { rows.push(cur); }
    const good = rows.filter(r => r.items.length >= 3);
    this.log('home rows: ' + good.map(r => r.title + ' (' + r.items.length + ')').join(', '));
    return { rows: good.length ? good : rows };
  },

  async search(q, page) {
    if (String(q).trim().toLowerCase() === 'log') { return [{ id: 'log', title: 'AniChan log', poster: '', badge: 'LOG' }]; }
    const pg = page && page > 1 ? '&page=' + page : '';
    const keys = [this.pref('sk'), 'q', 'keyword', 'query', 's'].filter((k, i, a) => k && a.indexOf(k) === i);
    for (const k of keys) {
      try {
        const doc = BZ.html(await this.page('/search?' + k + '=' + encodeURIComponent(q) + pg));
        const list = this.cards(doc, {});
        if (list.length) { this.setPref('sk', k); this.log('search param: ' + k + ' (' + list.length + ' results)'); return list; }
      } catch (e) { this.log('search ' + k + ': ' + e.message); }
    }
    return [];
  },

  pref(k) { try { return BZ.pref('anichan', k, ''); } catch (e) { return ''; } },
  setPref(k, v) { try { BZ.setPref('anichan', k, v); } catch (e) { /* older app */ } },

  async details(id) {
    if (id === 'log') { return { title: 'AniChan log', poster: '', description: this.readLog() || 'The log is empty. Open an episode (or Home, or a search), then search "log" again.', genres: [], episodes: [] }; }
    const doc = BZ.html(await this.page('/anime/' + id));
    const meta = n => { const m = doc.querySelector('meta[property="' + n + '"],meta[name="' + n + '"]'); return m ? (m.getAttribute('content') || '').trim() : ''; };
    const h1 = doc.querySelector('h1');
    const title = ((h1 && h1.textContent) || meta('og:title').replace(/\s*[-|].*$/, '')).trim();
    const poster = meta('og:image') ? this.abs(meta('og:image')) : '';
    const genres = [];
    doc.querySelectorAll('a[href*="genre="]').forEach(a => { const g = (a.textContent || '').trim(); if (g && genres.indexOf(g) < 0) { genres.push(g); } });
    const eps = [], have = {};
    doc.querySelectorAll('a[href*="/anime/"]').forEach(a => {
      const p = this.parts(a.getAttribute('href'));
      if (!p || !p.ep || p.show !== id || !/^\d+(\.\d+)?$/.test(p.ep) || have[p.ep]) { return; }
      have[p.ep] = 1;
      const t = (a.getAttribute('title') || '').trim();
      eps.push({ id: id + '/' + p.ep, number: p.ep, title: t && t.toLowerCase() !== title.toLowerCase() ? t : 'Episode ' + p.ep });
    });
    eps.sort((a, b) => parseFloat(a.number) - parseFloat(b.number));
    this.log('details: ' + title + ', ' + eps.length + ' episodes');
    return { title, poster, description: meta('og:description') || meta('description'), genres, episodes: eps };
  },

  // The site is a Next.js app, so the video link is not in the page text. This reads the page data and the site's script files
  // and logs the address names and keywords it finds there, so the real stream request can be found.
  async probe(body, scripts) {
    const clip = (t, at, n) => String(t).slice(Math.max(0, at - n), at + n).replace(/\s+/g, ' ');
    let data = '';
    (body.match(/self\.__next_f\.push\(\[\d+,"(?:[^"\\]|\\.)*"\]\)/g) || []).forEach(m => {
      const q = m.slice(m.indexOf(',"') + 1, m.length - 2);
      try { data += JSON.parse(q) + '\n'; } catch (e) { data += q + '\n'; }
    });
    this.log('page data: ' + data.length + ' chars');
    const seen = {};
    let n = 0, m;
    const re = /(m3u8|\.mp4|\.vtt|\.srt|iframe|embed|stream|source|server|hls|token|playlist|manifest|player)/gi;
    while ((m = re.exec(data)) && n < 14) {
      const k = m[1].toLowerCase();
      if (seen[k] || /static\/chunks|\.js"/.test(clip(data, m.index, 20))) { continue; }
      seen[k] = 1; n++;
      this.log('data ' + k + ': ' + clip(data, m.index, 90));
    }
    const hosts = {}, apis = {}, hits = [];
    for (const u of scripts.slice(0, 8)) {
      try {
        const r = await BZ.get(u, { referer: this.base + '/' });
        const js = String(r.body || '');
        this.log('script ' + u.replace(this.base + '/_next/static/chunks/', '') + ': ' + r.status + ', ' + js.length + ' chars');
        (js.match(/["'`]\/api\/[^"'`\s]{0,90}["'`]/g) || []).forEach(a => { apis[a] = 1; });
        (js.match(/https?:\/\/[a-z0-9.-]+\.[a-z]{2,}[^"'`\s\\)]{0,50}/gi) || []).forEach(h => { if (!/w3\.org|reactjs|github|anichan\.to|googleapis|gstatic|schema\.org|facebook|twitter|google|mozilla|npmjs/i.test(h)) { hosts[h] = 1; } });
        let k, rx = /(m3u8|\/sources?\b|\/stream|\/embed|\/servers?\b|\/watch\/|getSources|episode\/[^"'`]{0,30}\/)/g;
        while ((k = rx.exec(js)) && hits.length < 14) { hits.push(clip(js, k.index, 70)); }
      } catch (e) { this.log('script error: ' + e.message); }
    }
    const al = Object.keys(apis).slice(0, 25); if (al.length) { this.log('api paths: ' + al.join(' | ')); }
    const hl = Object.keys(hosts).slice(0, 15); if (hl.length) { this.log('other hosts: ' + hl.join(' | ')); }
    hits.forEach(h => this.log('code: ' + h));
  },

  // One plain request to the site's own server-list address, the way its page makes it, and nothing else.
  // No session is created and no verification step is touched. If the site wants one, it answers 401/403 and this stops.
  async apiTry(epId, add) {
    const parts = String(epId).split('/');
    const aid = parts[0], ep = parts[parts.length - 1];
    if (!/^\d+$/.test(aid) || !ep) { return; }
    const url = this.base + '/api/watch/servers?anilistId=' + aid + '&ep=' + encodeURIComponent(ep) + '&category=sub';
    let r;
    try { r = await BZ.get(url, { referer: this.base + '/anime/' + epId, origin: this.base }); } catch (e) { this.log('servers: ' + e.message); return; }
    const b = String(r.body || '');
    this.log('servers -> ' + r.status + ', ' + b.length + ' chars: ' + b.replace(/\s+/g, ' ').slice(0, 260));
    if (r.status === 401 || r.status === 403 || r.status === 429) {
      this.apiNote = 'AniChan wants a human check before it gives out video servers (answer ' + r.status + '). This plugin cannot pass it, so streams are not available.';
      return;
    }
    if (r.status < 200 || r.status >= 300) { return; }
    let j = null; try { j = JSON.parse(b); } catch (e) { return; }
    const urls = JSON.stringify(j).replace(/\\u0026/g, '&').replace(/\\\//g, '/');
    const subs = [];
    (urls.match(/https?:\/\/[^"'\s\\]+\.(?:vtt|srt|ass)(?:\?[^"'\s\\]*)?/gi) || []).forEach((u, i) => subs.push({ lang: 'Subtitle ' + (i + 1), url: u }));
    (urls.match(/https?:\/\/[^"'\s\\]+\.m3u8(?:\?[^"'\s\\]*)?/gi) || []).forEach((u, i) => add('Server ' + (i + 1), u, 'hls', { subs }));
    (urls.match(/https?:\/\/[^"'\s\\]+\.mp4(?:\?[^"'\s\\]*)?/gi) || []).forEach((u, i) => add('MP4 ' + (i + 1), u, 'mp4', { subs }));
    this.log('servers parsed: ' + Object.keys(j || {}).join(',') + ' keys; streams added: ' + subs.length + ' subs');
  },

  // Watch page finder. It reports what the page holds so a real run shows where the video comes from.
  async streams(epId) {
    const body = await this.page('/anime/' + epId);
    const out = [], seen = {};
    const add = (name, url, type, extra) => { if (url && !seen[url]) { seen[url] = 1; out.push(Object.assign({ name, url, type, quality: '', headers: { referer: this.base + '/', origin: this.base } }, extra || {})); } };
    const clean = s => String(s).replace(/\\u0026/g, '&').replace(/\\\//g, '/').replace(/&amp;/g, '&');
    const text = clean(body);

    const subs = [];
    (text.match(/https?:\/\/[^'"\s<>\\]+\.(?:vtt|srt|ass)(?:\?[^'"\s<>\\]*)?/gi) || []).forEach((u, i) => { if (subs.every(s => s.url !== u)) { subs.push({ lang: 'Subtitle ' + (i + 1), url: u }); } });

    (text.match(/https?:\/\/[^'"\s<>\\]+\.m3u8(?:\?[^'"\s<>\\]*)?/gi) || []).forEach((u, i) => add('Server ' + (i + 1), u, 'hls', { subs }));
    (text.match(/https?:\/\/[^'"\s<>\\]+\.mp4(?:\?[^'"\s<>\\]*)?/gi) || []).forEach((u, i) => add('MP4 ' + (i + 1), u, 'mp4', { subs }));

    const doc = BZ.html(body);
    const frames = [];
    doc.querySelectorAll('iframe[src],iframe[data-src]').forEach(f => { frames.push(this.abs(f.getAttribute('src') || f.getAttribute('data-src'))); });
    const scripts = [];
    doc.querySelectorAll('script[src]').forEach(s => scripts.push(this.abs(s.getAttribute('src'))));
    const hints = (text.match(/["'`](\/(?:api|ajax|_next\/data|embed|player|source|sources|stream)[^"'`\s]{0,120})["'`]/gi) || []).slice(0, 15);
    this.log('watch page: ' + out.length + ' direct links, ' + frames.length + ' iframes, ' + subs.length + ' subtitle files');
    if (frames.length) { this.log('iframes: ' + frames.slice(0, 5).join(' | ')); }
    if (hints.length) { this.log('endpoint hints: ' + hints.join(' | ')); }
    const srv = Array.from(doc.querySelectorAll('[data-src],[data-url],[data-link],[data-id],[data-server]')).slice(0, 8).map(e => e.tagName.toLowerCase() + ' ' + Array.from(e.attributes).filter(a => /^data-/.test(a.name)).map(a => a.name + '=' + String(a.value).slice(0, 60)).join(' '));
    if (srv.length) { this.log('server attributes: ' + srv.join(' | ')); }

    frames.forEach((u, i) => { if (!/youtube|facebook|disqus|discord/i.test(u)) { add('Web player ' + (i + 1), u, 'embed'); } });
    if (!out.length) { await this.apiTry(epId, add); }
    if (!out.length) { throw new Error(this.apiNote || 'No video found on the watch page. Open the plugin log (search "log") and send it.'); }
    return out;
  }
});
