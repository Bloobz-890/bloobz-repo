# BlooBZ plugin format (v1)

A plugin is one `.js` file. It runs inside the BlooBZ page and calls `BZ.register({...})` once.

```js
BZ.register({
  id: 'animexin',          // unique, lowercase
  name: 'Animexin',
  version: 1,
  base: 'https://example.com',   // site address, changeable in one place

  // each function returns a Promise
  home(page)            // -> { rows: [ { title, items:[card] } ] }
  search(query, page)   // -> [card]
  details(id)           // -> { title, poster, description, genres:[], episodes:[{ id, number, title }] }
  streams(episodeId)    // -> [ stream ]
});
```

card   = `{ id, title, poster, badge? }`
stream = `{ name, url, type:'hls'|'mp4'|'embed', quality?, headers?:{ referer, origin }, subs?:[{ lang, url }] }`

`type:'embed'` opens the page in the web player, `hls`/`mp4` play in the native player.

## Helpers available as `BZ`
- `BZ.get(url, opts)` -> `{ status, url, body }` fetched through the BlooBZ API (adds headers, avoids CORS). `opts`: `referer`, `origin`, `ua`, `cookie`, `method`, `body`.
- `BZ.html(text)` -> a parsed `Document`.
- `BZ.json(text)` -> parsed object.
- `BZ.abs(url, base)` -> absolute URL.
- `BZ.log(msg)` -> shown in Settings > Repositories > plugin log.

## Plugin settings (app v39+)
A plugin can offer a Settings button (Settings > Repositories) by defining `settings` (an array or a getter):
```js
get settings() { return [
  { key: 'host', title: 'API host', type: 'choice', options: [{ v: '', label: 'Auto' }, { v: 'https://a.example', label: 'a.example' }] },
  { key: 'sections', title: 'Home sections', type: 'sections', items: ['Latest', 'Top'] }   // show / hide / reorder
]; }
```
Read the values with `BZ.pref('<plugin id>', key, default)`. A `sections` value is `{ order: [...], hidden: [...] }`.

## What a stream can carry (app 5.1 and newer)

A stream returned by `streams()` is `{ name, url, type, quality, headers, cookie, subs }`.

- `type`: `hls`, `mp4`, `dash` (a .mpd manifest, for example separate audio languages) or `embed` (a web player page).
- `headers`: `referer`, `origin` and `ua` are sent as they are. Any other key, or any key inside `headers.extra`, is sent with every request the player makes (for example `Authorization`, `X-Token`).
- `cookie`: a cookie header value, sent with every request.
- `subs`: a list of `{ lang, url }` or `{ lang, text }`. `text` may be WebVTT, SRT or ASS; the app saves it with the right ending. Give readable language names such as "English".
- A plugin can check what the installed app supports with `window.BZ_CAPS` (`dash`, `textSubs`, `extraHeaders`, `cookie`, `embed`). An older app has no `BZ_CAPS`, so test for it before using a newer option.

New sources only need a new file in `plugins/` and a line in `repo.json`; the app does not have to be rebuilt.

## Newer helpers (app 5.72 and newer; check `window.BZ_CAPS`)

- `BZ.crypto` (`BZ_CAPS.crypto`): pure JS, byte arrays are plain arrays of numbers.
  `utf8(str)`, `str(bytes)`, `hex(bytes)`, `unhex(hex)`, `b64e(bytes)`, `b64d(text)`, `md5(bytes)`, `sha1(bytes)`, `sha256(bytes)`, `hmacSha1/hmacSha256(key, msg)`, `pbkdf2Sha1/pbkdf2Sha256(pass, salt, iterations, length)`,
  `ecb(data, key, decrypt?)`, `cbc(data, key, iv, decrypt?)`, `ctr(data, key, iv)`, `gcmEnc/gcmDec(data, key, iv, aad?)` (AES 128, 192 and 256; padding is PKCS7 for ECB and CBC), 
  `cryptoJsDecrypt(base64, passphrase)` for the `Salted__` format.
- `BZ.web(url, { capture: /m3u8|mp4/, js: '...', wait: 25000 })` (`BZ_CAPS.web`): opens the page in the hidden browser and returns `{ status, url, html, urls, cookie }`.
  `urls` holds page requests that match `capture` (fetch, XHR, resource list, video and iframe sources of the top page). `js` runs once after any human check has passed. If a check appears the app shows the tap screen. Embedded iframes on other sites are not listed, so open the embed address itself.
- `BZ.domain(pluginId, default)` (`BZ_CAPS.domain`): returns the address from `domains.json` in the repo when there is one, else `default`. Change a moved site in that file, no new release.
- `BZ.bytes(url, { method, headers, bodyB64, redirect, referer, ua })` (`BZ_CAPS.bytes`): binary-safe fetch through the phone. Returns `{ status, url, body, headers, cookies }`; `body` is base64, `cookies` lists every Set-Cookie. Decode with `BZ.crypto.b64d`.
- `BZ.proxy(recipe)` (`BZ_CAPS.proxy`): returns a local address to put in a stream's `url`. Recipe: `{ url, headers:{referer,origin,ua}, cookie, pl:{ b64, xorHex }, seg:{ xorHex, skip, sync, aes:{ keyHex | keyUrl, ivHex } } }`. The proxy rewrites playlists, fetches with the headers and undoes the site's changes before the player sees them. Returns `''` when the phone build has no proxy.
- `BZ.web` uses the phone's own browser when the extension has it, which also lists requests made inside frames and returns httpOnly cookies.
- **Home paging:** `home(page)` may return `{ rows, more: true }`. The app shows a Load more button and then calls `home(2)`, `home(3)` and so on, adding the new rows. (`search(query, page)` already pages.)
- **Site address:** every plugin with a `base` gets a Site address box in its Settings. The saved address replaces `this.base` when the plugin loads, so use `this.base` (not a constant) for the site address. Addresses in `domains.json` work the same way.
- **Extractors:** `EXT.resolve(url, name, referer)` now also handles Streamtape and Voe (`voe.sx`). Run `python3 build.py` to copy the library into plugins.

## App 5.76 additions (check `window.BZ_CAPS`, or call `BZ.need('proxy,cookies')` to fail with a clear message)

- `BZ.nat(url, { binary:true, bodyB64, redirect:'manual', timeout })` returns `{ status, url, headers (every value an array, set-cookie keeps all), bodyB64 }`.
- `BZ.browse(url, { until:'media'|'load', sniff:['m3u8','mp4'], timeout, js, ua, referer })` returns `{ ok, closedByUser, url, html, cookies:[{name,value,domain}], requests, media:[{url,type,headers}] }`. It shows the tap screen itself when a check appears.
- `BZ.cookies.get(url)`, `.set(url, 'a=1; Path=/')`, `.clear(host)`: the phone's shared cookie jar.
- `BZ.proxy.create({ base, headers, cookie, playlist: (path, b64) => ({ bodyB64, contentType }), head: { bytes, fn: (path, b64) => b64 } })` returns `{ url, close() }`. Play `url + 'master.m3u8'`. The hooks run in the page, so crypto stays in updatable JavaScript. Fixed recipes (`seg`, `pl`) still work.
- `BZ.crypto` now also has `sha512`, `hmacSha512`, `hkdfSha256/512` and `zlibInflate / rawInflate`.
- Settings fields accept the spec names: `label`, `type:'select'` with `{ value, label }` options, `default`, and the types `text`, `password`, `toggle`. Read values with `BZ.pref(pluginId, key, default)`.
- `home()` may return `hasMore: true` (or `more: true`).
- The Plugin test screen has an App test button that checks all of this on the phone and prints one log.
