/* CNC Verse plugin for BlooBZ, ported from CNC Verse by NivinCNC.
   Supports Netflix, Prime Video and Hotstar mirror catalogues through their shared API. */
(() => {
  const DEF = 'https://net52.cc';
  const UA = 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Mobile Safari/537.36';
  const OTT = {
    nf: { name: 'Netflix', code: 'nf', poster: 'nf' },
    pv: { name: 'Prime Video', code: 'pv', poster: 'pv' },
    hs: { name: 'Hotstar', code: 'hs', poster: 'hs' }
  };
  const DOMAINS = [
    'aHR0cHM6Ly9tb2JpbGVkZXRlY3RzLmNvbQ==','aHR0cHM6Ly9tb2JpbGVkZXRlY3QuYXBw',
    'aHR0cHM6Ly9tb2JpZGV0ZWN0LmFydA==','aHR0cHM6Ly9tb2JpZGV0ZWN0LmNj',
    'aHR0cHM6Ly9tb2JpZGV0ZWN0LmNsaWNr','aHR0cHM6Ly9tb2JpZGV0ZWN0Lmluaw==',
    'aHR0cHM6Ly9tb2JpZGV0ZWN0LmxpdmU=','aHR0cHM6Ly9tb2JpZGV0ZWN0LnBybw==',
    'aHR0cHM6Ly9tb2JpZGV0ZWN0LnNob3A=','aHR0cHM6Ly9tb2JpZGV0ZWN0LnNpdGU=',
    'aHR0cHM6Ly9tb2JpZGV0ZWN0LnNwYWNl','aHR0cHM6Ly9tb2JpZGV0ZWN0LnN0b3Jl',
    'aHR0cHM6Ly9tb2JpZGV0ZWN0LnZpcA==','aHR0cHM6Ly9tb2JpZGV0ZWN0Lndpa2k=',
    'aHR0cHM6Ly9tb2JpZGV0ZWN0Lnh5eg==','aHR0cHM6Ly9tb2JpZGV0ZWN0cy5hcnQ=',
    'aHR0cHM6Ly9tb2JpZGV0ZWN0cy5jYw==','aHR0cHM6Ly9tb2JpZGV0ZWN0cy5pbmZv',
    'aHR0cHM6Ly9tb2JpZGV0ZWN0cy5pbms=','aHR0cHM6Ly9tb2JpZGV0ZWN0cy5saXZl',
    'aHR0cHM6Ly9tb2JpZGV0ZWN0cy5wcm8=','aHR0cHM6Ly9tb2JpZGV0ZWN0cy5zdG9yZQ==',
    'aHR0cHM6Ly9tb2JpZGV0ZWN0cy50b3A=','aHR0cHM6Ly9tb2JpZGV0ZWN0cy54eXo='
  ];
  let apiBase = '';
  const LOG_KEY = 'bz_cncverse_log';

  const log = message => {
    const text = String(message);
    try { BZ.log(text); } catch (e) { /* plugin log may be unavailable */ }
    try {
      let entries = JSON.parse(localStorage.getItem(LOG_KEY) || '[]');
      if (!Array.isArray(entries)) { entries = []; }
      entries.push(new Date().toISOString().slice(11, 19) + ' ' + text);
      if (entries.length > 100) { entries = entries.slice(-100); }
      localStorage.setItem(LOG_KEY, JSON.stringify(entries));
    } catch (e) { /* storage may be unavailable */ }
  };
  const readLog = () => {
    try {
      const entries = JSON.parse(localStorage.getItem(LOG_KEY) || '[]');
      return Array.isArray(entries) && entries.length ? '(newest first)\n' + entries.slice().reverse().join('\n') : '';
    } catch (e) { return ''; }
  };

  const ott = () => {
    try {
      const v = BZ.pref('cncverse', 'ott', 'nf');
      return OTT[v] ? v : 'nf';
    } catch (e) { return 'nf'; }
  };
  const getOtt = () => OTT[ott()];
  const unix = () => Math.floor(Date.now() / 1000);
  const dec = s => { try { return atob(s); } catch (e) { return ''; } };
  const poster = (id, ottCode) => {
    if (ottCode === 'pv') { return 'https://imgcdn.kim/pv/v/' + encodeURIComponent(id) + '.jpg'; }
    if (ottCode === 'hs') { return 'https://imgcdn.kim/hs/v/' + encodeURIComponent(id) + '.jpg'; }
    return 'https://imgcdn.kim/poster/v/' + encodeURIComponent(id) + '.jpg';
  };
  const card = x => x ? { id: x.id, title: x.t || x.title || '', poster: poster(x.id, ott()), badge: '' } : null;

  const getJson = async (url, opts) => {
    opts = opts || {};
    const request = Object.assign({ ua: UA, referer: DEF + '/', cookie: 'hd=on', headers: {} }, opts);
    request.headers = Object.assign({ 'X-Requested-With': 'XMLHttpRequest' }, request.headers || {});
    if (request.cookie) { request.headers.Cookie = request.cookie; }
    const r = await BZ.get(url, request);
    log('Request ' + r.status + ' ' + url.replace(DEF, '') + ' (' + String(r.body || '').length + ' chars)');
    if (r.status < 200 || r.status >= 300) { throw new Error('CNC Verse answered ' + r.status); }
    try { return BZ.json(r.body); } catch (e) {
      log('Could not parse JSON from ' + url.replace(DEF, '') + ': ' + String(r.body || '').replace(/\s+/g, ' ').slice(0, 160));
      throw new Error('CNC Verse returned a non-JSON response');
    }
  };

  const resolveApi = async () => {
    if (apiBase) { return apiBase; }
    for (const encoded of DOMAINS) {
      const base = dec(encoded).replace(/\/+$/, '');
      if (!/^https?:/.test(base)) { continue; }
      try {
        const r = await BZ.get(base + '/checknewtv.php', { ua: UA, headers: { 'X-Requested-With': 'NetmirrorNewTV v1.0', Accept: 'application/json, text/plain, */*' } });
        if (r.status === 200) {
          const j = BZ.json(r.body);
          if (j.token_hash) {
            apiBase = dec(j.token_hash).replace(/\/+$/, '');
            if (/^https?:\/\//.test(apiBase)) {
              log('Stream API resolved via ' + base);
              return apiBase;
            }
          }
        }
        log('Stream API discovery via ' + base + ' returned ' + r.status + ' or no valid token');
      } catch (e) { log('Stream API discovery via ' + base + ': ' + e.message); }
    }
    log('Stream API discovery failed for all configured domains');
    throw new Error('Could not resolve the CNC Verse stream API');
  };

  BZ.register({
    id: 'cncverse',
    name: 'CNC Verse',
    version: 2,
    base: DEF,
    test: 'avatar',

    get settings() {
      return [{ key: 'ott', title: 'OTT catalogue', type: 'choice', options: [
        { v: 'nf', label: 'Netflix' },
        { v: 'pv', label: 'Prime Video' },
        { v: 'hs', label: 'Hotstar' }
      ] }];
    },

    async home() {
      const code = ott();
      const cookie = 'ott=' + code + '; hd=on';
      const r = await BZ.get(DEF + '/mobile/home?app=1', { ua: UA, referer: DEF + '/home', cookie, headers: { 'X-Requested-With': 'XMLHttpRequest', Cookie: cookie } });
      if (r.status < 200 || r.status >= 300) { throw new Error('CNC Verse answered ' + r.status); }
      const doc = BZ.html(r.body);
      const rows = [], seen = {};
      doc.querySelectorAll('.tray-container, #top10').forEach(section => {
        const title = (section.querySelector('h2, span') && section.querySelector('h2, span').textContent || getOtt().name).replace(/\s+/g, ' ').trim();
        const items = [];
        section.querySelectorAll('article, .top10-post').forEach(el => {
          const a = el.querySelector('a');
          const id = (a && a.getAttribute('data-post')) || el.getAttribute('data-post');
          if (id && !seen[id]) { seen[id] = 1; const c = card({ id, t: (a && a.getAttribute('title')) || (el.textContent || '').replace(/\s+/g, ' ').trim() }); if (c) { items.push(c); } }
        });
        if (items.length) { rows.push({ title: title || getOtt().name, items }); }
      });
      if (!rows.length) { throw new Error('CNC Verse returned no home catalogue entries'); }
      return { rows };
    },

    async search(q) {
      if (String(q || '').trim().toLowerCase() === 'log') { return [{ id: 'log', title: 'CNC Verse log', poster: '', badge: 'LOG' }]; }
      if (!String(q || '').trim()) { return []; }
      const code = ott();
      const path = code === 'pv' ? '/mobile/pv/search.php' : (code === 'hs' ? '/mobile/hs/search.php' : '/mobile/search.php');
      const j = await getJson(DEF + path + '?s=' + encodeURIComponent(q) + '&t=' + unix(), { cookie: 'ott=' + code + '; hd=on', referer: DEF + '/home' });
      return (j.searchResult || []).map(card).filter(Boolean);
    },

    async details(id) {
      if (id === 'log') {
        return { title: 'CNC Verse log', poster: '', description: readLog() || 'The log is empty. Retry an episode, then search "log" in CNC Verse again.', genres: [], episodes: [] };
      }
      const code = ott();
      const path = code === 'pv' ? '/mobile/pv/post.php' : (code === 'hs' ? '/mobile/hs/post.php' : '/mobile/post.php');
      const j = await getJson(DEF + path + '?id=' + encodeURIComponent(id) + '&t=' + unix(), { cookie: 'ott=' + code + '; hd=on', referer: DEF + '/home' });
      const episodes = [];
      const list = Array.isArray(j.episodes) ? j.episodes.filter(Boolean) : [];
      if (!list.length) {
        episodes.push({ id: code + '|' + id, number: '1', title: j.title || 'Movie' });
      } else {
        list.forEach(e => episodes.push({ id: code + '|' + e.id, number: e.s && e.ep ? e.s.replace('S', '') + 'x' + e.ep.replace('E', '') : String(e.ep || '').replace('E', ''), title: e.t || ('Episode ' + (e.ep || '')) }));
      }
      const genres = String(j.genre || '').split(/[,&]/).map(x => x.trim()).filter(Boolean).slice(0, 6);
      return {
        title: j.title || '',
        poster: poster(id, code),
        description: j.desc || '',
        genres,
        episodes
      };
    },

    async streams(epId) {
      const p = String(epId).split('|');
      const code = OTT[p[0]] ? p[0] : ott();
      const id = p.length > 1 ? p[1] : p[0];
      log('Resolving ' + OTT[code].name + ' stream for episode ' + id);
      try {
        const base = await resolveApi();
        const j = await getJson(base + '/newtv/player.php?id=' + encodeURIComponent(id), {
          cookie: 'hd=on',
          referer: base + '/',
          ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:136.0) Gecko/20100101 Firefox/136.0 /OS.GatuNewTV v1.0',
          headers: {
            'Cache-Control': 'no-cache, no-store, must-revalidate',
            Pragma: 'no-cache',
            Expires: '0',
            'X-Requested-With': 'NetmirrorNewTV v1.0',
            'Usertoken': '',
            'Ott': code,
            Cookie: 'hd=on',
            Accept: 'application/json, text/plain, */*'
          }
        });
        const streamUrl = String(j.video_link || '').trim();
        if (!/^https?:\/\//i.test(streamUrl)) {
          log('Player API returned status=' + String(j.status || 'missing') + ', valid video_link=missing');
          throw new Error('CNC Verse returned no stream for this title');
        }
        log('Player API returned status=' + String(j.status || 'missing') + ' with a valid stream URL');
        return [{ name: OTT[code].name, url: streamUrl, type: 'hls', quality: 'Auto', cookie: 'hd=on', headers: { referer: j.referer || base + '/' } }];
      } catch (e) {
        log('Stream resolution failed: ' + e.message);
        throw e;
      }
    }
  });
})();
