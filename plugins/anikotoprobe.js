/* Anikoto Probe: a test plugin. It fetches the Anikoto pages on your phone and writes what it finds to the plugin log
   (Settings > Repositories > Anikoto Probe > log). It plays nothing. Search for any title to run it. */
let REPORT = [];
BZ.register({
  id: 'anikotoprobe',
  name: 'Anikoto Probe',
  version: 3,
  base: 'https://anikoto.cz',
  test: 'one piece',

  async home() { return { rows: [{ title: 'Probe', items: [{ id: 'probe', title: 'Search a title to run the probe', poster: '', badge: '' }] }] }; },

  async search(q) {
    const B = 'https://anikoto.cz';
    const REP = []; REPORT = REP;
    const L = (t, m) => { const line = '[' + t + '] ' + String(m).replace(/\s+/g, ' ').replace(/</g, '‹').slice(0, 1700); REP.push(line); BZ.log(line); };
    const sel = (d, s) => { try { return [].slice.call(d.querySelectorAll(s)); } catch (e) { return []; } };
    const tx = e => ((e && e.textContent) || '').replace(/\s+/g, ' ').trim();
    const meta = (d, k) => { const e = d.querySelector('meta[property="' + k + '"],meta[name="' + k + '"]'); return e ? e.getAttribute('content') : ''; };
    let slug = '', canon = '', showId = '';
    try {
      const r = await BZ.get(B + '/filter?keyword=' + encodeURIComponent(q || 'one piece'), { referer: B + '/' });
      const d = BZ.html(r.body), items = sel(d, '#list-items .item');
      L('1 search page', 'status ' + r.status + ', length ' + (r.body || '').length + ', title "' + tx(d.querySelector('title')) + '", result items ' + items.length);
      if (items[0]) {
        L('1 first item html', items[0].outerHTML);
        const a = items[0].querySelector('a[href]'); const m = a && (a.getAttribute('href') || '').match(/\/watch\/([^\/?#]+)/); slug = m ? m[1] : '';
        L('1 summary', 'slug ' + slug + ', imgs in item ' + sel(items[0], 'img').map(i => ['data-src', 'data-original', 'src'].map(k => k + '=' + (i.getAttribute(k) || '')).join(' ')).join(' | '));
      } else { L('1 no items', 'first 600 chars of page: ' + (r.body || '').slice(0, 600)); }
    } catch (e) { L('1 search FAILED', e && e.message); }
    if (slug) {
      try {
        const r = await BZ.get(B + '/watch/' + slug, { referer: B + '/' });
        const d = BZ.html(r.body), w = d.querySelector('#watch-main');
        showId = w ? w.getAttribute('data-id') || '' : ''; canon = w ? w.getAttribute('data-url') || '' : '';
        L('2 show page', 'status ' + r.status + ', length ' + (r.body || '').length + ', #watch-main ' + (w ? 'yes data-id=' + showId + ' data-url=' + canon : 'NO'));
        L('2 meta', 'title "' + tx(d.querySelector('title')) + '" | og:title "' + meta(d, 'og:title') + '" | og:image ' + meta(d, 'og:image') + ' | og:description "' + (meta(d, 'og:description') || '').slice(0, 200) + '" | description "' + (meta(d, 'description') || '').slice(0, 200) + '"');
        L('2 headings', sel(d, 'h1,h2,h3,.d-title,.title,.name').slice(0, 8).map(e => e.tagName + '.' + (e.className || '') + '="' + tx(e).slice(0, 80) + '"').join(' | '));
        L('2 images', sel(d, 'img').slice(0, 6).map(e => ['data-src', 'src', 'alt'].map(k => k + '=' + (e.getAttribute(k) || '')).join(' ')).join(' | '));
        const dc = sel(d, '.synopsis,.description,.desc,.content,.info,[itemprop=description],.film-description,.shorting,.more');
        L('2 description candidates', dc.slice(0, 5).map(e => e.tagName + '.' + (e.className || '') + '="' + tx(e).slice(0, 220) + '"').join(' | ') || 'none');
        { const wm = d.querySelector('#watch-main'); const st = d.querySelector('#watch-main ~ *,.info,.binfo'); L('2 watch-main html', wm ? wm.outerHTML.slice(0, 1500) : 'none'); const h = sel(d, '[class*=title],[class*=name],h1,h2').slice(0, 6); L('2 title-like elements', h.map(e => e.tagName + '.' + (e.className || '') + '="' + tx(e).slice(0, 60) + '"').join(' | ')); const sy = d.querySelector('.synopsis'); L('2 synopsis parent', sy && sy.parentElement ? sy.parentElement.outerHTML.slice(0, 1200) : 'none'); }
        L('2 info blocks', sel(d, '#watch-main,.binfo,.info,.meta,.bmeta').slice(0, 3).map(e => e.outerHTML.slice(0, 600)).join(' ||| '));
      } catch (e) { L('2 show page FAILED', e && e.message); }
    }
    if (showId) {
      try {
        const r = await BZ.get(B + '/ajax/episode/list/' + showId + '?style=grid&vrf=', { referer: canon || (B + '/watch/' + slug), headers: { 'X-Requested-With': 'XMLHttpRequest', 'Accept': 'application/json, text/javascript, */*; q=0.01', 'Accept-Language': 'en-US,en;q=0.9' } });
        let html = ''; try { const j = JSON.parse(r.body); html = typeof j.result === 'string' ? j.result : (j.result && j.result.html) || ''; } catch (e) {}
        const d = BZ.html(html), eps = sel(d, 'a[data-num][data-ids]');
        L('3 episode list', 'status ' + r.status + ', length ' + (r.body || '').length + ', episodes found ' + eps.length + ', start of reply: ' + (r.body || '').slice(0, 250));
        if (eps[0]) { L('3 first episode html', eps[0].outerHTML); try { const tk = eps[0].getAttribute('data-ids'); const r4 = await BZ.get(B + '/ajax/server/list?servers=' + encodeURIComponent(tk), { referer: B + '/watch/' + slug + '/' + (eps[0].getAttribute('data-slug') || ''), headers: { 'X-Requested-With': 'XMLHttpRequest', 'Accept': 'application/json, text/javascript, */*; q=0.01' } }); L('4 server list', 'status ' + r4.status + ' ' + (r4.body || '').slice(0, 900)); } catch (e) { L('4 server list FAILED', e && e.message); } }
      } catch (e) { L('3 episode list FAILED', e && e.message); }
    }
    L('done', 'Probe finished. Copy all the log lines above and send them back.');
    return [{ id: 'probe', title: 'Probe finished: tap to read the report', poster: '', badge: '' }];
  },

  async details(id) { return { title: 'Anikoto Probe report', poster: '', description: REPORT.length ? REPORT.join('\n\n') : 'Search for a title first, then open this card.', genres: [], episodes: [] }; },
  async streams() { return []; }
});
