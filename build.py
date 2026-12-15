#!/usr/bin/env python3
"""Copy lib/extractors.js into every plugin that has the EXT markers."""
import re, glob
ext = open('lib/extractors.js').read().strip()
hls = open('lib/hls.js').read().strip()
xtra = open('lib/xtra.js').read().strip()
for p in glob.glob('plugins/*.js'):
    s = open(p).read()
    s = re.sub(r'/\*XTRA-START\*/.*?/\*XTRA-END\*/', lambda m: '/*XTRA-START*/\n' + xtra + '\n/*XTRA-END*/', s, flags=re.S)
    if '/*EXT-START*/' not in s:
        open(p, 'w').write(s); continue
    s = re.sub(r'/\*HLS-START\*/.*?/\*HLS-END\*/', lambda m: '/*HLS-START*/\n' + hls + '\n/*HLS-END*/', s, flags=re.S)
    s = re.sub(r'/\*EXT-START\*/.*?/\*EXT-END\*/', lambda m: '/*EXT-START*/\n' + ext + '\n/*EXT-END*/', s, flags=re.S)
    open(p, 'w').write(s); print('updated', p)
