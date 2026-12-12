/* Internet Archive movies: public catalogue search and direct downloadable video files. */
BZ.register({
  id: 'archive-movies',
  name: 'Archive Movies',
  version: 1,
  base: 'https://archive.org',

  async searchApi(query, page) {
    const q = '(mediatype:movies) AND (' + (query ? 'title:(\"' + String(query).replace(/[()"]/g, ' ') + '\") OR description:(\"' + String(query).replace(/[()"]/g, ' ') + '\")' : 'collection:(feature_films OR classic_tv OR prelinger OR silent_hill)') + ')';
    const url = this.base + '/advancedsearch.php?q=' + encodeURIComponent(q) + '&fl[]=identifier&fl[]=title&fl[]=description&fl[]=year&fl[]=creator&sort[]=downloads+desc&rows=50&page=' + (page || 1) + '&output=json';
    const r = await BZ.get(url, { referer: this.base + '/' });
    if (r.status < 200 || r.status >= 300) { throw new Error('Archive answered ' + r.status); }
    return BZ.json(r.body);
  },

  card(x) {
    const id = String(x.identifier || '');
    if (!id) { return null; }
    return {
      id,
      title: String(x.title || id),
      poster: this.base + '/services/img/' + encodeURIComponent(id),
      badge: x.year ? String(x.year) : ''
    };
  },

  async home() {
    const j = await this.searchApi('', 1);
    const items = (j.response && j.response.docs || []).map(x => this.card(x)).filter(Boolean);
    return { rows: [{ title: 'Popular Movies', items }] };
  },

  async search(query, page) {
    if (!String(query || '').trim()) { return this.home().then(x => x.rows[0].items); }
    const j = await this.searchApi(query, page || 1);
    return (j.response && j.response.docs || []).map(x => this.card(x)).filter(Boolean);
  },

  async details(id) {
    const url = this.base + '/metadata/' + encodeURIComponent(id);
    const r = await BZ.get(url, { referer: this.base + '/' });
    if (r.status < 200 || r.status >= 300) { throw new Error('Metadata answered ' + r.status); }
    const j = BZ.json(r.body);
    const m = j.metadata || {};
    let poster = '';
    if (Array.isArray(j.files)) {
      const image = j.files.find(x => /\.(jpg|jpeg|png)$/i.test(x.name || '') && /poster|cover/i.test(x.name || ''));
      if (image) { poster = this.base + '/download/' + encodeURIComponent(id) + '/' + encodeURIComponent(image.name).replace(/%2F/g, '/'); }
    }
    const description = Array.isArray(m.description) ? m.description.join('\n') : String(m.description || '');
    const genres = (Array.isArray(m.subject) ? m.subject : String(m.subject || '').split(';')).map(x => String(x).trim()).filter(Boolean).slice(0, 6);
    return {
      title: Array.isArray(m.title) ? m.title[0] : String(m.title || id),
      poster: poster || this.base + '/services/img/' + encodeURIComponent(id),
      description,
      genres,
      episodes: [{ id, number: '1', title: 'Movie' }]
    };
  },

  async streams(id) {
    const url = this.base + '/metadata/' + encodeURIComponent(id);
    const r = await BZ.get(url, { referer: this.base + '/' });
    if (r.status < 200 || r.status >= 300) { throw new Error('Metadata answered ' + r.status); }
    const j = BZ.json(r.body);
    const files = Array.isArray(j.files) ? j.files : [];
    const subs = files
      .filter(x => /\.(vtt|srt|ass)$/i.test(x.name || ''))
      .map(x => ({ lang: 'English', url: this.base + '/download/' + encodeURIComponent(id) + '/' + encodeURIComponent(x.name).replace(/%2F/g, '/') }))
      .slice(0, 12);
    const out = files
      .filter(x => /\.(mp4|m4v|webm)$/i.test(x.name || '') && !/(preview|thumb|sample)/i.test(x.name || ''))
      .sort((a, b) => (parseInt(b.size, 10) || 0) - (parseInt(a.size, 10) || 0))
      .map((x, i) => {
        const streamUrl = this.base + '/download/' + encodeURIComponent(id) + '/' + encodeURIComponent(x.name).replace(/%2F/g, '/');
        const height = (x.name.match(/(\d{3,4})p/i) || [])[1];
        return { name: 'Archive ' + (i + 1), url: streamUrl, type: /\.m4v$/i.test(x.name) ? 'mp4' : (/\.webm$/i.test(x.name) ? 'mp4' : 'mp4'), quality: height ? height + 'p' : 'Auto', headers: { referer: this.base + '/' }, subs };
      });
    if (!out.length) { throw new Error('This item has no MP4/WebM video files'); }
    return out;
  }
});
