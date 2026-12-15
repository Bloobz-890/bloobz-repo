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
/* HiAnime plugin for BlooBZ (hianime.at). Written from the logic of the CloudStream HiAnime provider by phisher98 (GPL-3.0).
   Home, search, details and episodes read the site on your phone. Video comes from the Megaplay player: the page gives an embed,
   the embed gives an (often encrypted) source list, which is decrypted here, and the stream link gets the player's signed token.
   Not tested against the live site yet: it writes what it sees to a log, read it by searching "log" inside HiAnime. */
/*HLS-START*/
const HLSQ = (() => {
  const abs = (u, base) => { try { return new URL(u, base).href; } catch (e) { return u; } };
  const attrs = s => { const o = {}; const re = /([A-Z0-9-]+)=("[^"]*"|[^,]*)/g; let m; while ((m = re.exec(s))) { o[m[1]] = m[2].replace(/^"|"$/g, ''); } return o; };
  const timed = (p, ms) => Promise.race([p, new Promise(res => setTimeout(() => res({ status: 0, body: '' }), ms))]);
  /* A stream that points at an HLS master playlist hides its picture sizes. Read the playlist and give back one stream per size
     (best first) plus an "Auto" one, the way CloudStream lists 1080p / 720p / 480p. If the sound is a separate file, or the playlist
     cannot be read, the stream is kept whole and only labelled with its best size. */
  async function expand(st, opt) {
    opt = opt || {};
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
    BZ.log('HLS ' + st.name + ': playlist offers ' + (list.map(v => v.h ? v.h + 'p' : Math.round(v.bw / 1000) + 'k').join(', ')) + (separateAudio ? ' (sound is a separate file, kept whole)' : ''));
    if (separateAudio || list.length < 2 || !top) { return [Object.assign({}, st, top ? { quality: top + 'p', h: top } : {})]; }
    const base = st.name;
    /* some sites list sizes whose playlists are protected: only list the ones that really open */
    if (opt.verify) {
      const hd2 = {}; const h2 = st.headers || {}; if (h2.referer) { hd2.referer = h2.referer; } if (h2.origin) { hd2.origin = h2.origin; } if (st.cookie) { hd2.cookie = st.cookie; }
      const ok = await Promise.all(list.map(async v => { try { const r = await timed(BZ.nat(v.url, { method: 'GET', headers: hd2, ua: h2.ua || '' }), 6000); return r.status === 200 && String(r.body || '').indexOf('#EXTM3U') >= 0; } catch (e) { return false; } }));
      const good = list.filter((v, i) => ok[i]);
      BZ.log('HLS ' + st.name + ': ' + good.length + ' of ' + list.length + ' sizes open to the player');
      if (good.length < 2) { return [Object.assign({}, st, good[0] ? { quality: good[0].h + 'p', h: good[0].h } : { quality: top + 'p', h: top })]; }
      list.length = 0; good.forEach(v => list.push(v));
    }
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
  const many = async (streams, opt) => [].concat(...await Promise.all((streams || []).map(s => expand(s, opt).catch(() => [s]))));
  return { expand, all, many, attrs };
})();
/*HLS-END*/
(() => {
  const DEF = 'https://hianime.at';
  const DOMAINS = 'https://raw.githubusercontent.com/phisher98/Utils/refs/heads/main/domains.json';
  const UA = 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36';
  const tx = e => ((e && e.textContent) || '').replace(/\s+/g, ' ').trim();
  const q1 = (d, s) => { try { return d.querySelector(s); } catch (e) { return null; } };
  const qa = (d, s) => { try { return [].slice.call(d.querySelectorAll(s)); } catch (e) { return []; } };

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

  /* ---- in-app log: search "log" in HiAnime and open the card ---- */
  const LK = 'bz_hianime_log';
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

  /* ---- site address: the CloudStream plugin reads a shared domain list, so do the same, keep it 6 hours, fall back to the default ---- */
  let BASE = '';
  const base = async () => {
    if (BASE) { return BASE; }
    try {
      const c = JSON.parse(localStorage.getItem('bz_hianime_dom') || 'null');
      if (c && c.u && Date.now() - c.t < 21600000) { return (BASE = c.u); }
    } catch (e) { /* ignore */ }
    let u = DEF;
    try {
      const r = await BZ.get(DOMAINS, {});
      const j = JSON.parse(r.body);
      const k = Object.keys(j).find(x => /hianime/i.test(x));
      if (k && /^https?:\/\//.test(j[k])) { u = String(j[k]).replace(/\/+$/, ''); }
      log('domain list: ' + (k ? k + ' -> ' + u : 'no hianime key, using ' + u));
    } catch (e) { log('domain list failed (' + e.message + '), using ' + u); }
    try { localStorage.setItem('bz_hianime_dom', JSON.stringify({ u, t: Date.now() })); } catch (e) { /* ignore */ }
    return (BASE = u);
  };

  const get = async (path, extra) => {
    const b = await base();
    const url = /^https?:/.test(path) ? path : b + path;
    const r = await BZ.get(url, Object.assign({ referer: b + '/', ua: UA }, extra || {}));
    const body = String(r.body || '');
    log('GET ' + url.replace(b, '') + ' -> ' + r.status + ', ' + body.length + ' chars');
    if (r.status < 200 || r.status >= 300) { throw new Error('Site answered ' + r.status + (r.status === 403 || r.status === 503 || r.status === 429 ? ' (blocked by protection page)' : '')); }
    return body;
  };
  /* some answers are JSON with the page piece inside, some are the page piece itself */
  const piece = body => {
    const t = String(body || '').trim();
    if (t[0] === '{') { try { const j = JSON.parse(t); const h = j.html || j.result || j.data; if (typeof h === 'string') { return h; } } catch (e) { /* not json */ } }
    return t;
  };
  const absU = (u, b) => { try { return new URL(u, b + '/').href; } catch (e) { return u; } };
  const img = e => { if (!e) { return ''; } const u = e.getAttribute('data-src') || e.getAttribute('src') || ''; return u && !/^data:/.test(u) ? u : ''; };
  const numId = id => { const m = String(id).replace(/[?#].*$/, '').replace(/\/+$/, '').match(/-(\d+)$/); return m ? m[1] : ''; };
  const cleanId = href => String(href || '').replace(/^https?:\/\/[^/]+/i, '').replace(/^\/+/, '').replace(/[?#].*$/, '');

  function cards(html, b) {
    const d = BZ.html(html), out = [], seen = {};
    qa(d, 'div.flw-item').forEach(it => {
      const a = q1(it, 'a[href]'), h = a && a.getAttribute('href');
      const id = cleanId(h);
      const name = q1(it, 'h3.film-name');
      const title = tx(name) || (a && (a.getAttribute('title') || '')) || '';
      if (!id || !title || seen[id] || /^(watch|search|genre|az-list)\b/.test(id)) { return; }
      seen[id] = 1;
      const sub = tx(q1(it, '.tick-sub')), dub = tx(q1(it, '.tick-dub'));
      const badge = [sub ? 'SUB ' + sub : '', dub ? 'DUB ' + dub : ''].filter(Boolean).join(' ') || tx(q1(it, 'div.fd-infor > span.fdi-item'));
      out.push({ id, title, poster: absU(img(q1(it, 'img')), b), badge });
    });
    if (!out.length) { const g = cardsGeneric(d, b); if (g.length) { log('cards: usual markup not found, generic reader found ' + g.length); return g; } }
    return out;
  }

  /* Fallback when the site's markup is not the usual one: find every link that looks like a show page (slug-123) and take the
     title and poster from the card around it. Also logs what the page looks like so the exact selectors can be fixed. */
  const SHOW = /^[^\/]+-\d+$/;
  const SKIP = /^(watch|search|genre|az-list|user|top|home|news|community|login|register|ajax|api)\b/;
  function cardsGeneric(d, b) {
    const out = [], seen = {};
    qa(d, 'a[href]').forEach(a => {
      const id = cleanId(a.getAttribute('href'));
      if (!SHOW.test(id) || SKIP.test(id) || seen[id]) { return; }
      let box = a, im = q1(a, 'img');
      for (let i = 0; i < 4 && !im && box.parentElement; i++) {
        const up = box.parentElement, ids = {};
        qa(up, 'a[href]').forEach(x => { const k = cleanId(x.getAttribute('href')); if (SHOW.test(k)) { ids[k] = 1; } });
        if (Object.keys(ids).length > 1) { break; }
        box = up; im = q1(box, 'img');
      }
      const title = (a.getAttribute('title') || '').trim() || tx(q1(box, '.film-name, .dynamic-name, .name, h3, h2')) || (im && (im.getAttribute('alt') || '').trim()) || tx(a);
      if (!title || title.length > 140) { return; }
      seen[id] = 1;
      out.push({ id, title, poster: absU(img(im), b), badge: '' });
    });
    return out;
  }
  function diag(html, tag) {
    try {
      const d = BZ.html(html), all = qa(d, 'a[href]');
      const shows = all.filter(a => SHOW.test(cleanId(a.getAttribute('href'))));
      log(tag + ' shape: ' + html.length + ' chars, ' + all.length + ' links, ' + shows.length + ' show-like links, next_data=' + /__NEXT_DATA__|__next_f/.test(html) + ', flw-item=' + qa(d, '.flw-item').length);
      shows.slice(0, 3).forEach(a => { log(tag + ' link ' + cleanId(a.getAttribute('href')) + ' | ' + String((a.parentElement || a).outerHTML).replace(/\s+/g, ' ').slice(0, 260)); });
      const cls = {}; qa(d, '[class]').forEach(e => { String(e.getAttribute('class')).split(/\s+/).forEach(c => { if (/item|card|film|poster|anime|list/i.test(c)) { cls[c] = (cls[c] || 0) + 1; } }); });
      log(tag + ' classes: ' + Object.keys(cls).sort((x, y) => cls[y] - cls[x]).slice(0, 14).map(c => c + 'x' + cls[c]).join(' '));
    } catch (e) { log('diag failed: ' + e.message); }
  }

  const ROWS = [
    ['Recently updated', '/recently-updated?page=1'],
    ['Top airing', '/top-airing?page=1'],
    ['Most popular', '/most-popular?page=1'],
    ['Most favorite', '/most-favorite?page=1'],
    ['New anime', '/new-anime?page=1'],
    ['Latest completed', '/latest-completed?page=1']
  ];

  /* ---- streams ---- */
  const getJ = async (url, ref, org) => {
    const r = await BZ.get(url, { referer: ref, ua: UA, headers: { 'X-Requested-With': 'XMLHttpRequest', 'Accept': 'application/json, text/javascript, */*; q=0.01', 'Accept-Language': 'en-US,en;q=0.9', 'Origin': org } });
    const body = String(r.body || '');
    log('GET ' + url.replace(/^https?:\/\/[^/]+/, '') + ' -> ' + r.status + ', ' + body.length + ' chars');
    if (r.status < 200 || r.status >= 300) { throw new Error('answered ' + r.status); }
    try { return JSON.parse(body); } catch (e) { throw new Error('not json: ' + body.replace(/\s+/g, ' ').slice(0, 120)); }
  };
  const fileOf = o => {
    if (!o) { return ''; }
    if (typeof o === 'string') { return o; }
    if (Array.isArray(o)) { return o.length ? fileOf(o[0]) : ''; }
    return typeof o.file === 'string' ? o.file : '';
  };
  const decodeHash = h => {
    h = String(h || '').trim();
    if (/^https?:\/\//i.test(h)) { return h; }
    try { const t = new TextDecoder().decode(unb64u(h)); if (/^https?:\/\//i.test(t)) { return t; } } catch (e) { /* not base64 */ }
    return '';
  };
  const playerParams = js => {
    const re = /\bconst\s+[\w$]+="((?:\\.|[^"\\])*)",[\w$]+="((?:\\.|[^"\\])*)",[\w$]+="((?:\\.|[^"\\])*)",[\w$]+=(\d+);function\s+[\w$]+\(/g; let m;
    while ((m = re.exec(js))) { if (js.slice(re.lastIndex, re.lastIndex + 2500).indexOf('AES-CBC') >= 0) { const un = x => { try { return JSON.parse('"' + x + '"'); } catch (e) { return x; } }; return { key: un(m[1]), iv: un(m[2]), secret: un(m[3]), ttl: parseInt(m[4], 10) || 0 }; } }
    throw new Error('Player keys changed');
  };
  const SECRET = 'MpCdnT0k3n!9f2K#xQ7vL5mR8wN1pY4s';

  /* ZokoAnime embeds: the page holds window.__P = base64 text, XOR-ed with a fixed word, that turns into JSON { src, subtitles } */
  async function zoko(embed, name) {
    const b = await base();
    const org = new URL(embed).origin;
    const r = await BZ.get(embed, { referer: b + '/', ua: UA, headers: { 'Accept': 'text/html,application/xhtml+xml,*/*;q=0.8', 'Accept-Language': 'en-US,en;q=0.9' } });
    const html = String(r.body || '');
    log('zoko ' + embed.replace(/^https?:\/\/[^/]+/, '').slice(0, 40) + ' -> ' + r.status + ', ' + html.length + ' chars');
    if (r.status < 200 || r.status >= 300) { throw new Error('zoko answered ' + r.status); }
    const m = html.match(/window\.__P\s*=\s*"([^"]+)"/);
    if (!m) { throw new Error('no payload on the zoko page'); }
    const raw = unb64u(m[1]), key = 'otaku-embed-v1', bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) { bytes[i] = raw[i] ^ key.charCodeAt(i % key.length); }
    let j; try { j = JSON.parse(new TextDecoder().decode(bytes)); } catch (e) { throw new Error('zoko payload did not decode'); }
    if (!j || !j.src) { throw new Error('no zoko file'); }
    const subs = [];
    (Array.isArray(j.subtitles) ? j.subtitles : []).forEach(t => { if (t && t.src) { subs.push({ lang: t.label || t.lang || 'Subtitle', url: absU(t.src, org) }); } });
    const url = absU(j.src, org);
    return { name, url, type: /m3u8/i.test(url) ? 'hls' : 'mp4', quality: '', headers: { referer: org + '/', origin: org }, subs };
  }

  async function megaplay(embed, type, name) {
    const b = await base();
    const eu = new URL(embed), org = eu.origin;
    const r = await BZ.get(embed, { referer: b + '/', ua: UA, headers: { 'Accept': 'text/html,application/xhtml+xml,*/*;q=0.8', 'Accept-Language': 'en-US,en;q=0.9' } });
    const html = String(r.body || '');
    log('embed ' + eu.host + eu.pathname + ' -> ' + r.status + ', ' + html.length + ' chars');
    if (r.status < 200 || r.status >= 300) { throw new Error('embed answered ' + r.status); }
    const d = BZ.html(html);
    const holder = q1(d, '#megaplay-player') || q1(d, 'div.linkserver') || q1(d, 'li.linkserver');
    let id = holder && (holder.getAttribute('data-id') || '');
    if (!id) { const m = html.match(/data-id=["'](\d+)["']/); id = m ? m[1] : ''; }
    if (!id) { const m = embed.match(/\/stream\/s-\d+\/(\d+)/); id = m ? m[1] : ''; }
    if (!id) { throw new Error('no player id on embed page'); }
    const paths = eu.host.indexOf('megaplay.buzz') >= 0 ? ['/stream/getSourcesNew', '/stream/getSources'] : ['/stream/getSources', '/stream/getSourcesNew'];
    let j = null, lastErr = '';
    for (const p of paths) {
      try { j = await getJ(org + p + '?id=' + id + '&type=' + type, embed, org); if (j) { break; } } catch (e) { lastErr = p + ': ' + e.message; log('sources ' + lastErr); }
    }
    if (!j) { throw new Error(lastErr || 'no sources answer'); }
    log('answer keys: ' + Object.keys(j).join(',') + (j.enc ? ' (encrypted)' : ''));
    let file = fileOf(j.sources), signed = false;
    const enc = j.enc || (typeof j.sources === 'string' && !/^https?:/.test(j.sources) ? j.sources : '');
    if (!file && enc) {
      /* keys come from the player's own script first (they change), the old fixed ones are only a fallback */
      try {
        const sm = html.match(/<script[^>]+src=["']([^"']*e1-player[^"']*)["']/i) || html.match(/<script[^>]+src=["']([^"']*player[^"']*\.js[^"']*)["']/i);
        if (!sm) { throw new Error('no player script'); }
        let su = sm[1]; su = su.indexOf('//') === 0 ? 'https:' + su : (su[0] === '/' ? org + su : su);
        const pr = await BZ.get(su, { referer: embed, ua: UA });
        const P = playerParams(String(pr.body || ''));
        file = fileOf(signAll(decryptSource(enc, P.key, P.iv), P.secret, P.ttl)); signed = !!file;
        log('decrypted with the player keys: ' + (file ? 'ok' : 'no file'));
      } catch (e) {
        log('player keys: ' + e.message + ', trying the fixed keys');
        try { file = fileOf(decryptSource(enc, 'i?LMTAx0Q6,:}50U', "W0;27ToaUpl_P%'c")); } catch (e2) { log('fixed keys failed: ' + e2.message); }
      }
    }
    if (!file) { throw new Error('no stream link in answer'); }
    const subs = [];
    (Array.isArray(j.tracks) ? j.tracks : []).forEach(t => {
      if (t && t.file && /caption|subtitle/i.test(t.kind || 'captions')) { subs.push({ lang: t.label || 'Subtitle', url: absU(t.file, org) }); }
    });
    const url = signed ? file : signUrl(file, SECRET, 90);
    return { name, url, type: 'hls', quality: '', headers: { referer: org + '/', origin: org }, subs };
  }

  BZ.register({
    id: 'hianime',
    name: 'HiAnime',
    version: 5,
    base: DEF,
    test: 'one piece',

    async home() {
      const b = await base();
      const got = await Promise.all(ROWS.map(async r => { try { const h = await get(r[1]); const items = cards(h, b); if (!items.length && !this._d) { this._d = 1; diag(h, 'home'); } return { title: r[0], items }; } catch (e) { log(r[0] + ': ' + e.message); return { title: r[0], items: [] }; } }));
      const rows = got.filter(r => r.items.length);
      log('home rows: ' + rows.map(r => r.title + ' (' + r.items.length + ')').join(', '));
      return { rows };
    },

    async search(qy, page) {
      if (String(qy).trim().toLowerCase() === 'log') { return [{ id: 'log', title: 'HiAnime log', poster: '', badge: 'LOG' }]; }
      const b = await base();
      const sh = await get('/search?keyword=' + encodeURIComponent(qy) + (page && page > 1 ? '&page=' + page : ''));
      const list = cards(sh, b);
      if (!list.length) { diag(sh, 'search'); }
      log('search "' + qy + '": ' + list.length + ' results');
      return list;
    },

    async details(id) {
      if (id === 'log') { return { title: 'HiAnime log', poster: '', description: readLog() || 'The log is empty. Open Home, a search or an episode, then search "log" again.', genres: [], episodes: [] }; }
      const b = await base();
      const html = await get('/' + id);
      const d = BZ.html(html);
      const title = tx(q1(d, '.anisc-detail > .film-name')) || tx(q1(d, '.film-name')) || tx(q1(d, 'h2.film-name'));
      const poster = absU(img(q1(d, '.anisc-poster img')) || img(q1(d, '#ani_detail div.film-poster img')), b);
      const description = tx(q1(d, 'div.film-description > div')) || tx(q1(d, 'div.film-description'));
      const genres = [];
      qa(d, 'div.item.item-list').forEach(it => { if (/genres/i.test(tx(q1(it, 'span.item-head')))) { qa(it, 'a').forEach(a => { const g = tx(a); if (g && genres.indexOf(g) < 0) { genres.push(g); } }); } });
      let items = qa(d, '.ss-list > a[href].ssl-item.ep-item');
      if (!items.length) {
        const nid = numId(id);
        if (nid) {
          try { items = qa(BZ.html(piece(await get('/api/theme/episode/list/' + nid))), '.ss-list > a[href].ssl-item.ep-item'); } catch (e) { log('episode list: ' + e.message); }
        }
      }
      const eps = [], have = {};
      items.forEach((a, i) => {
        const eid = a.getAttribute('data-id') || ((a.getAttribute('href') || '').match(/ep=(\d+)/) || [])[1] || '';
        const num = (a.getAttribute('data-number') || tx(q1(a, '.ssli-order')) || String(i + 1)).replace(/[^\d.]/g, '') || String(i + 1);
        if (!eid || have[eid]) { return; }
        have[eid] = 1;
        const t = (a.getAttribute('title') || tx(q1(a, '.ep-name')) || '').trim();
        eps.push({ id: eid, number: num, title: t || 'Episode ' + num });
      });
      log('details: ' + title + ', ' + eps.length + ' episodes');
      if (!title || !eps.length) { diag(html, 'details'); }
      return { title, poster, description, genres, ...bzXtra(d, b, h => cleanId(h), im => absU(img(im), b)), episodes: eps };
    },

    async streams(epId) {
      const b = await base();
      const html = piece(await get('/api/theme/episode/servers?episodeId=' + encodeURIComponent(epId)));
      const d = BZ.html(html);
      const items = qa(d, '.server-item');
      log('servers: ' + items.length + ' items');
      const jobs = [], seen = {};
      items.forEach((it, i) => {
        const type = (it.getAttribute('data-type') || 'sub').toLowerCase();
        const hash = it.getAttribute('data-hash') || '';
        const label = tx(q1(it, 'a.btn')) || 'Server ' + (i + 1);
        const embed = decodeHash(hash);
        if (i < 3) { log('server ' + type + ' "' + label + '" hash ' + hash.slice(0, 40) + ' -> ' + (embed || 'not a link')); }
        if (!embed || seen[type + embed]) { return; }
        seen[type + embed] = 1;
        let host = ''; try { host = new URL(embed).host; } catch (e) { return; }
        const tag = type === 'dub' ? 'DUB' : type === 'raw' ? 'RAW' : 'SUB';
        if (/zokoanime/i.test(host)) { jobs.push(zoko(embed, label + ' ' + tag).catch(e => { log('server ' + label + ' ' + tag + ': ' + e.message); return null; })); return; }
        if (!/megaplay|vidtube|shiora|kotocdn|akira/i.test(host)) { log('skipped ' + label + ' (' + host + ' has no reader yet)'); return; }
        jobs.push(megaplay(embed, type === 'raw' ? 'sub' : type, label + ' ' + tag).catch(e => { log('server ' + label + ' ' + tag + ': ' + e.message); return null; }));
      });
      const out = (await Promise.all(jobs)).filter(Boolean);
      log('streams ready: ' + out.length);
      if (!out.length) { throw new Error('No working server was found. Search "log" in HiAnime and send the log.'); }
      return await HLSQ.all(out);
    }
  });
})();
