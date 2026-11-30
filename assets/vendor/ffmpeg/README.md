# Browser audio conversion

Locally hosted dependencies, loaded only when audio conversion is requested:

- `@ffmpeg/ffmpeg` 0.12.15: `ffmpeg.js`, `814.ffmpeg.js` (MIT).
- `@ffmpeg/core` 0.12.10, single-thread UMD: `ffmpeg-core.js`, `ffmpeg-core.wasm`. FFmpeg core is GPL-licensed; see `COPYING.GPLv2` and the upstream project for included libraries and their terms.

Original distributions: https://www.npmjs.com/package/@ffmpeg/ffmpeg/v/0.12.15 and https://www.npmjs.com/package/@ffmpeg/core/v/0.12.10

Source, build recipes, releases and dependency source links: https://github.com/ffmpegwasm/ffmpeg.wasm and https://github.com/ffmpegwasm/ffmpeg.wasm/releases/tag/n0.12.10

FFmpeg source and licenses: https://github.com/FFmpeg/FFmpeg

Usage documentation: https://ffmpegwasm.netlify.app/docs/getting-started/usage/

No CDN is used at runtime. The WASM payload is approximately 31 MiB and is fetched from this site's own assets on first audio conversion. Images use the browser's Canvas API.
