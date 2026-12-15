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
/* Anikoto plugin for BlooBZ. Search, details, posters, descriptions and episodes are read straight from anikoto.cz on your phone (like CloudStream).
   Video links are decrypted on the phone too; the BlooBZ API is only a backup if the phone route fails. */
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


  /* ---- small crypto helpers (pure JS, so they work in any WebView): AES-256-CBC decrypt, SHA-256, HMAC-SHA256 ---- */
  const AES = (() => {
    const S = new Uint8Array(256), IS = new Uint8Array(256);
    (() => { let p = 1, q = 1; do { p = p ^ ((p << 1) & 255) ^ (p & 128 ? 27 : 0); q ^= q << 1; q ^= q << 2; q ^= q << 4; q &= 255; if (q & 128) { q ^= 9; } const x = q ^ ((q << 1 | q >> 7) & 255) ^ ((q << 2 | q >> 6) & 255) ^ ((q << 3 | q >> 5) & 255) ^ ((q << 4 | q >> 4) & 255); S[p] = (x ^ 99) & 255; IS[(x ^ 99) & 255] = p; } while (p !== 1); S[0] = 99; IS[99] = 0; })();
    const xt = a => ((a << 1) ^ (a & 128 ? 27 : 0)) & 255;
    const mul = (a, b) => { let r = 0; while (b) { if (b & 1) { r ^= a; } a = xt(a); b >>= 1; } return r; };
    const expand = key => {
      const w = new Uint8Array(240); w.set(key); let rc = 1;
      for (let i = 32; i < 240; i += 4) {
        let t = [w[i - 4], w[i - 3], w[i - 2], w[i - 1]];
        if (i % 32 === 0) { t = [S[t[1]] ^ rc, S[t[2]], S[t[3]], S[t[0]]]; rc = xt(rc); } else if (i % 32 === 16) { t = t.map(v => S[v]); }
        for (let j = 0; j < 4; j++) { w[i + j] = w[i - 32 + j] ^ t[j]; }
      }
      return w;
    };
    const block = (inp, w) => {
      const s = Uint8Array.from(inp);
      const add = r => { for (let i = 0; i < 16; i++) { s[i] ^= w[r * 16 + i]; } };
      add(14);
      for (let r = 13; r >= 0; r--) {
        const t = Uint8Array.from(s); // inverse shift rows
        for (let c = 0; c < 4; c++) { for (let row = 0; row < 4; row++) { s[((c + row) % 4) * 4 + row] = t[c * 4 + row]; } }
        for (let i = 0; i < 16; i++) { s[i] = IS[s[i]]; }
        add(r);
        if (r > 0) { for (let c = 0; c < 4; c++) { const a = s.slice(c * 4, c * 4 + 4); s[c * 4] = mul(a[0], 14) ^ mul(a[1], 11) ^ mul(a[2], 13) ^ mul(a[3], 9); s[c * 4 + 1] = mul(a[0], 9) ^ mul(a[1], 14) ^ mul(a[2], 11) ^ mul(a[3], 13); s[c * 4 + 2] = mul(a[0], 13) ^ mul(a[1], 9) ^ mul(a[2], 14) ^ mul(a[3], 11); s[c * 4 + 3] = mul(a[0], 11) ^ mul(a[1], 13) ^ mul(a[2], 9) ^ mul(a[3], 14); } }
      }
      return s;
    };
    return { cbcDecrypt(data, key, iv) {
      const w = expand(key), out = new Uint8Array(data.length);
      for (let i = 0; i < data.length; i += 16) { const b = block(data.subarray(i, i + 16), w); for (let j = 0; j < 16; j++) { out[i + j] = b[j] ^ (i ? data[i - 16 + j] : iv[j]); } }
      const pad = out[out.length - 1]; if (pad < 1 || pad > 16) { throw new Error('bad padding'); }
      return out.subarray(0, out.length - pad);
    } };
  })();
  const SHA = (() => {
    const K = new Uint32Array([0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2]);
    const rr = (x, n) => (x >>> n) | (x << (32 - n));
    return function (msg) {
      const l = msg.length, n = ((l + 9 + 63) >> 6) << 6, m = new Uint8Array(n); m.set(msg); m[l] = 128;
      const dv = new DataView(m.buffer); dv.setUint32(n - 4, (l * 8) >>> 0); dv.setUint32(n - 8, Math.floor(l / 0x20000000));
      const h = new Uint32Array([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]), w = new Uint32Array(64);
      for (let o = 0; o < n; o += 64) {
        for (let i = 0; i < 16; i++) { w[i] = dv.getUint32(o + i * 4); }
        for (let i = 16; i < 64; i++) { const a = w[i - 15], b = w[i - 2]; w[i] = (w[i - 16] + (rr(a, 7) ^ rr(a, 18) ^ (a >>> 3)) + w[i - 7] + (rr(b, 17) ^ rr(b, 19) ^ (b >>> 10))) >>> 0; }
        let [a, b, c, d, e, f, g, hh] = h;
        for (let i = 0; i < 64; i++) {
          const t1 = (hh + (rr(e, 6) ^ rr(e, 11) ^ rr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0, t2 = ((rr(a, 2) ^ rr(a, 13) ^ rr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
          hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
        }
        h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += hh;
      }
      const out = new Uint8Array(32); const o = new DataView(out.buffer); for (let i = 0; i < 8; i++) { o.setUint32(i * 4, h[i]); } return out;
    };
  })();
  const utf8 = s => new TextEncoder().encode(s);
  const hmac = (key, msg) => {
    let k = key; if (k.length > 64) { k = SHA(k); }
    const ip = new Uint8Array(64 + msg.length), op = new Uint8Array(96);
    for (let i = 0; i < 64; i++) { const b = i < k.length ? k[i] : 0; ip[i] = b ^ 54; op[i] = b ^ 92; }
    ip.set(msg, 64); op.set(SHA(ip), 64); return SHA(op);
  };
  const b64u = bytes => { let s = ''; for (let i = 0; i < bytes.length; i++) { s += String.fromCharCode(bytes[i]); } return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const unb64u = str => { let t = String(str).replace(/-/g, '+').replace(/_/g, '/'); while (t.length % 4) { t += '='; } const bin = atob(t), o = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) { o[i] = bin.charCodeAt(i); } return o; };
  const pad = (s, n) => { const o = new Uint8Array(n), u = utf8(s); o.set(u.subarray(0, n)); return o; };
  const decryptSource = (enc, key, iv) => { const pt = AES.cbcDecrypt(unb64u(enc), pad(key, 32), pad(iv, 16)); return JSON.parse(new TextDecoder().decode(pt)); };
  const signUrl = (url, secret, ttl) => {
    let u; try { u = new URL(url); } catch (e) { return url; }
    if (u.searchParams.has('token')) { return url; }
    const m = u.pathname.match(/\/([a-f0-9]{32})\/([a-f0-9]{32})\//i); if (!m) { return url; }
    const msg = (Math.floor(Date.now() / 1000) + ttl) + '|' + m[1].toLowerCase() + '/' + m[2].toLowerCase();
    u.searchParams.append('token', b64u(utf8(msg)) + '.' + b64u(hmac(utf8(secret), utf8(msg))));
    return u.toString();
  };
  const signAll = (v, secret, ttl) => {
    if (typeof v === 'string') { return signUrl(v, secret, ttl); }
    if (Array.isArray(v)) { return v.map(x => signAll(x, secret, ttl)); }
    if (v && typeof v === 'object') { const o = {}; Object.keys(v).forEach(k => { o[k] = (k === 'file' || k === 'url' || k === 'src') && typeof v[k] === 'string' ? signUrl(v[k], secret, ttl) : signAll(v[k], secret, ttl); }); return o; }
    return v;
  };
  const playerParams = js => {
    const re = /\bconst\s+[\w$]+="((?:\\.|[^"\\])*)",[\w$]+="((?:\\.|[^"\\])*)",[\w$]+="((?:\\.|[^"\\])*)",[\w$]+=(\d+);function\s+[\w$]+\(/g; let m;
    while ((m = re.exec(js))) { if (js.slice(re.lastIndex, re.lastIndex + 2500).indexOf('AES-CBC') >= 0) { const un = x => { try { return JSON.parse('"' + x + '"'); } catch (e) { return x; } }; return { key: un(m[1]), iv: un(m[2]), secret: un(m[3]), ttl: parseInt(m[4], 10) || 0 }; } }
    throw new Error('Player keys changed');
  };
  const EMBED_OK = ['megaplay.buzz', 'vidtube.site', 'megap.shiora.top', 'shiora.top', 'megap.kotocdn.site', 'megap.akirax.buzz', 'akirax.buzz'];
  const hostOk = h => EMBED_OK.some(d => h === d || h.endsWith('.' + d));
  const getJ = async (url, ref, extra) => {
    const r = await BZ.get(url, { referer: ref, headers: Object.assign({}, AJAX, extra || {}) });
    if (r.status !== 200) { throw new Error('HTTP ' + r.status); }
    const j = JSON.parse(r.body); if (j.status && j.status !== 200) { throw new Error('site status ' + j.status); } return j;
  };
  const page = async (url, ref, extra) => {
    const r = await BZ.get(url, { referer: ref, headers: Object.assign({ 'Accept': 'text/html,application/xhtml+xml,*/*;q=0.8', 'Accept-Language': 'en-US,en;q=0.9' }, extra || {}) });
    if (r.status !== 200) { throw new Error('HTTP ' + r.status); } return r.body;
  };
  const EPC = {};
  async function loadSeries(slug) {
    if (EPC[slug] && Date.now() - EPC[slug].t < 600000) { return EPC[slug]; }
    const r = await BZ.get(B + '/watch/' + slug, { referer: B + '/' });
    const s = parseShow(r.body); if (!s.showId) { throw new Error('show page changed'); }
    const l = await BZ.get(B + '/ajax/episode/list/' + s.showId + '?style=grid&vrf=', { referer: s.canon || (B + '/watch/' + slug), headers: AJAX });
    const eps = parseEpisodeObjs(l.body); if (!eps.length) { throw new Error('no episodes'); }
    return (EPC[slug] = { t: Date.now(), canon: s.canon || (B + '/watch/' + slug), eps });
  }
  function parseServers(html, mode) {
    const d = BZ.html(html), out = [], seen = {};
    qa(d, 'div.type').forEach(g => {
      const type = (g.getAttribute('data-type') || '').toLowerCase(), label = tx(q1(g, 'label'));
      const combined = (type + ' ' + label).toLowerCase();
      const kind = type === 'dub' || /\b(?:a-?dub|dub|h-?dub)\b/.test(combined) ? 'dub' : (/\bh[\s-]*sub\b/.test(combined) || type === 'hsub' ? 'hsub' : 'sub');
      if ((mode === 'dub') !== (kind === 'dub')) { return; }
      qa(g, 'li[data-link-id]').forEach(li => { const t = li.getAttribute('data-link-id'); if (!t || seen[t]) { return; } seen[t] = 1; out.push({ token: t, label: (kind === 'hsub' ? 'H-SUB' : kind.toUpperCase()) + ' - ' + (tx(li) || 'Server') }); });
    });
    return out;
  }
  async function resolveServer(sv, epUrl, mode) {
    const j = await getJ(B + '/ajax/server?get=' + encodeURIComponent(sv.token), epUrl);
    const res = j.result, raw = (res && res.url) || (typeof res === 'string' ? res : '');
    const embed = new URL(raw); if (!hostOk(embed.hostname.toLowerCase())) { throw new Error('unsupported host ' + embed.hostname); }
    const origin = embed.origin, html = await page(embed.href, epUrl);
    const idm = html.match(/\bdata-id=["'](\d+)["']/i); if (!idm) { throw new Error('no source id'); }
    const payload = await getJ(origin + '/stream/getSourcesNew?id=' + idm[1] + '&type=' + mode, embed.href, { 'Origin': origin });
    if (payload.enc) {
      const sm = html.match(/<script[^>]+src=["']([^"']*e1-player[^"']*)["']/i); if (!sm) { throw new Error('no player script'); }
      let su = sm[1]; su = su.indexOf('//') === 0 ? 'https:' + su : (su[0] === '/' ? origin + su : su);
      const P = playerParams(await page(su, embed.href));
      payload.sources = signAll(decryptSource(payload.enc, P.key, P.iv), P.secret, P.ttl);
    }
    const found = [], walk = v => {
      if (typeof v === 'string') { found.push([v, '']); } else if (Array.isArray(v)) { v.forEach(walk); } else if (v && typeof v === 'object') {
        const u = v.file || v.url || v.src; if (typeof u === 'string') { found.push([u, v.label || v.quality || '']); }
        ['sources', 'source', 'links'].forEach(k => { if (v[k]) { walk(v[k]); } });
      }
    };
    walk(payload.sources || payload.source);
    const subs = [];
    ['tracks', 'captions', 'subtitles'].forEach(k => (Array.isArray(payload[k]) ? payload[k] : []).forEach(t => { const kd = String(t.kind || t.type || '').toLowerCase(), u = t.file || t.src || t.url; if (u && (!kd || /sub|caption/.test(kd))) { subs.push({ lang: t.label || t.title || 'Unknown', url: u }); } }));
    const seen = {};
    return found.filter(([u]) => /^https?:/.test(u) && !seen[u] && (seen[u] = 1)).map(([u, label]) => ({ name: sv.label, url: u, type: /\.m3u8|m3u8/i.test(u) ? 'hls' : 'mp4', quality: /^auto$/i.test(label) ? '' : label, headers: { referer: origin + '/', origin }, subs }));
  }
  async function phoneStreams(slug, ep) {
    const ser = await loadSeries(slug), e = ser.eps.filter(x => x.num === ep)[0]; if (!e) { throw new Error('episode not found'); }
    const epUrl = ser.canon + '/ep-' + encodeURIComponent(e.slug);
    try { await page(epUrl, ser.canon); } catch (x) {}
    const out = [];
    for (const mode of ['sub', 'dub']) {
      if ((mode === 'sub' && !e.sub) || (mode === 'dub' && !e.dub)) { continue; }
      let html; try { html = (await getJ(B + '/ajax/server/list?servers=' + encodeURIComponent(e.token), epUrl)).result; } catch (x) { BZ.log('Anikoto server list ' + mode + ' failed: ' + x.message); continue; }
      const svs = parseServers(String(html || ''), mode);
      const res = await Promise.all(svs.map(sv => resolveServer(sv, epUrl, mode).catch(x => { BZ.log('Anikoto ' + sv.label + ': ' + (x && x.message)); return []; })));
      res.forEach(list => list.forEach(s => out.push(s)));
    }
    return out;
  }

  function parseEpisodeObjs(res) {
    let html = '';
    try { const j = JSON.parse(res); html = typeof j.result === 'string' ? j.result : ''; } catch (e) { html = res; }
    const d = BZ.html(html), seen = {}, out = [];
    qa(d, 'a[data-num][data-ids]').forEach(a => {
      const n = a.getAttribute('data-num'); if (!n || seen[n]) { return; } seen[n] = 1;
      out.push({ num: n, slug: a.getAttribute('data-slug') || n, token: a.getAttribute('data-ids') || '', sub: a.getAttribute('data-sub') === '1', dub: a.getAttribute('data-dub') === '1' });
    });
    return out.sort((a, b) => parseFloat(a.num) - parseFloat(b.num));
  }


  /* Home: read the site's own front page on the phone. Items are the same cards as in search; they are grouped by the heading of the block they sit in. */
  function parseHome(html) {
    const d = BZ.html(html), rows = [], byKey = [];
    const items = qa(d, '.item').filter(it => q1(it, 'a[href*="/watch/"]'));
    items.forEach(it => {
      let host = it.parentElement, title = '', hops = 0, box = null;
      while (host && host !== d.body && hops < 6 && !title) {
        const h = q1(host, ':scope > .head .title, :scope > .head h2, :scope > .head h3, :scope > h2, :scope > h3, :scope > .title, :scope > .head > *') || q1(host.parentElement || host, ':scope > .head .title, :scope > .head h2, :scope > .head h3');
        const t = tx(h); if (t && t.length < 40) { title = t; box = host; }
        host = host.parentElement; hops++;
      }
      const key = box || it.parentElement;
      let row = byKey.filter(r => r.key === key)[0];
      if (!row) { row = { key, title: title || 'Latest', els: [] }; byKey.push(row); rows.push(row); }
      row.els.push(it);
    });
    return rows.map(r => ({ title: r.title.replace(/\s*view all\s*$/i, '').trim() || 'Latest', items: parseList('<div id="list-items">' + r.els.map(e => e.outerHTML).join('') + '</div>') })).filter(r => r.items.length);
  }

  async function phoneHome() {
    const r = await BZ.get(B + '/home', { referer: B + '/' });
    let rows = r.status === 200 ? parseHome(r.body) : [];
    if (!rows.length) { const r2 = await BZ.get(B + '/', { referer: B + '/' }); rows = r2.status === 200 ? parseHome(r2.body) : []; }
    if (!rows.length) { const r3 = await BZ.get(B + '/filter', { referer: B + '/' }); const it = r3.status === 200 ? parseList(r3.body) : []; if (it.length) { rows = [{ title: 'Latest', items: it }]; } }
    if (!rows.length) { throw new Error('home page not understood'); }
    const seen = {};
    return { rows: rows.map(x => ({ title: x.title, items: x.items.filter(i => { const k = x.title + i.id; return !seen[k] && (seen[k] = 1); }).slice(0, 18) })).filter(x => x.items.length).slice(0, 8) };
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
    return { title: s.title, poster: s.poster, description: s.description, genres: s.genres, ...bzXtra(BZ.html(r.body), B, h => slugOf(h), null), episodes: nums.map(n => ({ id: slug + '|' + n, number: n, title: 'Episode ' + n })) };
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
    version: 10,
    base: B,
    test: 'one piece',

    async home() {
      try { return await phoneHome(); } catch (e) { BZ.log('Anikoto phone home failed: ' + (e && e.message)); }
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
      let list = [];
      if (/^[\w-]+$/.test(id)) {
        try { list = await phoneStreams(id, ep); } catch (e) { BZ.log('Anikoto phone streams failed: ' + (e && e.message)); }
      }
      if (!list.length) {
        const get = t => BZ.api('/stream?id=' + encodeURIComponent(id) + '&ep=' + encodeURIComponent(ep) + '&type=' + t).then(j => (j.streams || []).map(s => [t, s])).catch(() => []);
        const all = (await Promise.all([get('sub'), get('dub')])).flat();
        const seen = {};
        list = all.map(([t, s]) => {
          let name = t.toUpperCase() + ' - ' + (s.provider || 'Server');
          seen[name] = (seen[name] || 0) + 1;
          if (seen[name] > 1) { name += ' ' + seen[name]; }
          const h = s.headers || {};
          return { name, url: s.url, type: s.hls === false ? 'mp4' : 'hls', quality: s.resolution || '', headers: { referer: h.referer || '', origin: h.origin || '' }, subs: (s.subtitles || []).map(x => ({ lang: x.label, url: x.url })) };
        });
      }
      return await HLSQ.all(list);
    }
  });
  window.__anikotoTest = { parseList, parseShow, parseEpisodes, parseHome, AES, SHA, hmac, decryptSource, signUrl, playerParams, parseServers, b64u };
})();
