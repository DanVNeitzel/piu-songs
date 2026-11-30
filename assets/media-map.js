'use strict';
// Optional public manifest. Failure always falls back to the original media.
globalThis.piuMediaMapReady = fetch('optimized/media-map.json', {cache: 'no-cache'})
  .then(response => response.ok ? response.json() : {})
  .then(map => {
    const safe = {};
    for (const [source, target] of Object.entries(map || {})) {
      if (/^\.\/Songs\//.test(source) && typeof target === 'string' && /^\.\/optimized\/[a-f0-9]{64}\.(mp3|webp)$/.test(target)) safe[source] = target;
    }
    globalThis.piuMediaMap = safe;
  }).catch(() => { globalThis.piuMediaMap = {}; });
