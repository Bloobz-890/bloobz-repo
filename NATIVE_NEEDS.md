# What needs a native player extension (not possible in app code)

These cannot be done from the page or from Kodular blocks. They need a new Android extension next to the Media3 player.

1. **Binary-safe fetch.** `BZNet.fetchX(id, url, optionsJson)` should accept `bodyB64` (request body as base64), return `bodyB64` (response body as base64), `status`, every `Set-Cookie` as an array, and honour `redirect: false`. Result goes back through `window.bzNat(id, status, url, body, headersJson)` as today, with `bodyB64` added to the headers JSON when `asBytes` is set.
2. **Local stream proxy.** A small HTTP server on `127.0.0.1:<port>` inside the extension. The page registers a recipe (`{ id, url, headers, aesKeyUrl, aesIvMode, xorKey }`) and gets back `http://127.0.0.1:<port>/s/<id>/index.m3u8`. The proxy fetches the playlist and segments and decrypts them on the way through, so Media3 plays a clean stream.
3. **Real network capture.** Today `BZ.web` can only see requests the page makes from JavaScript or lists in its resource timing. A hidden WebView that overrides `shouldInterceptRequest` and reports each URL would catch everything, including requests made inside other sites' iframes.
4. **DASH DRM and tracks.** ClearKey and Widevine licence settings on the stream, multiple audio tracks and subtitle files in Media3.
5. **Cookie jar access.** A method to read the httpOnly cookies the hidden browser holds (for example `cf_clearance`) and attach them to later native requests.
