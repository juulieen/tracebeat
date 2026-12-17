# Tracebeat

**24 runs. 12 seconds. One route on every beat.**

Turn a folder of GPX files into a vertical video. Pick a shot with plenty of sky, drop in a song and let your routes take turns above the horizon.

**[Open the studio and press play ↗](https://juulieen.github.io/tracebeat/)**  ·  [Watch the 12-second MP4 with sound](https://juulieen.github.io/tracebeat/tracebeat.mp4)  ·  [How the timing works](#how-the-timing-works)  ·  [Run locally](#run-locally)

[![Tracebeat switching between orange GPS routes over a mountain sunset, with a matching timeline and waveform](docs/studio.webp)](https://juulieen.github.io/tracebeat/)

## Make your own

1. **Pick your runs.** Select several GPX files exported from Strava or a GPS watch. One file becomes one silhouette. Files sort by name, so you can put `run-2.gpx` before `run-10.gpx`.
2. **Choose a backdrop.** Drop a photo or video onto the second media tile. Tracebeat center-crops it to 9:16. Adjust the route size and height to fit the sky.
3. **Set the beat.** Add a song. Check the estimated BPM and the starting point by ear. Try two beats per route for a slower cut. Short audio and video clips loop, and the background video's own sound is muted.
4. **Export.** Download a 1080 × 1920 video at 30 fps. Use desktop Chrome for the tested MP4 path. The editor tries WebM if H.264 encoding is unavailable.

Press **Space** to play or pause and **← / →** to step through routes. The interface supports English and French.

## How the timing works

The same [scene renderer](src/scene.ts) draws both the preview and the export. They use different clocks.

- **Preview** reads elapsed time from Web Audio. After a dropped frame, the next repaint lands on the current beat.
- **Export** samples the scene at `frame / 30` seconds. [Mediabunny](https://github.com/Vanilagy/mediabunny) encodes and muxes the canvas frames and the same audio excerpt into a local download.

At 120 BPM a beat lasts half a second. With one route per beat, cuts land every 15 frames. The [end-to-end test](tests/check-video.ts) decodes the finished MP4, measures changes in brightness across the sky and checks all 23 transitions against their expected frame numbers.

The [tempo estimator](src/timing.ts) looks for repeating attacks in the first 30 seconds. A quiet intro, a tempo change or a strong offbeat can throw it off. BPM and audio start are editable.

## GPS and privacy

[GPX parsing](src/routes.ts) preserves segment breaks, sums great-circle distances within each segment and projects routes onto a local plane. A short run and an ultra can fill the same space. The distance shown is calculated from GPX points and can differ from a watch's summary.

The app reads files in browser memory. No account, upload, analytics or remote rendering. The exported video shows the shape of your route, which can still reveal a familiar place. Check it before sharing.

The editor accepts up to 120 GPX files, 20 MB each, and a two-minute timeline. It reads GPX tracks and routes directly. Unpack archives and convert FIT or TCX files to GPX first.

## Run locally

Use Node.js 24 and npm.

```sh
npm ci
npm run dev
```

`npm test` runs the geometry and timing tests. For the full video checks, install Google Chrome, FFmpeg and FFprobe, then run `npm run build` and `npm run test:e2e`. The latter saves the rendered demo in `renders/tracebeat.mp4`.

## About the demo

The [24 routes](src/demo.ts) are fictional. [Ridgeline](scripts/score.mjs) is a six-bar electronic loop synthesized in JavaScript. Rebuild the soundtrack with `npm run score` and FFmpeg. The [mountain backdrop](docs/backdrop.md) was generated for this demo.

[Third-party notices](https://juulieen.github.io/tracebeat/third-party.txt) · Independent project, unaffiliated with Strava.
