# Tracebeat

**Turn your runs into a light show in the sky.**

An eye blinks above the mountains. It turns into an hourglass, then a clock. Look closer and every little orange light is a GPS route. Tracebeat choreographs them to your music and exports a vertical video, entirely in your browser.

**[Open the studio ↗](https://juulieen.github.io/tracebeat/)**  ·  [Watch the 18-second demo with sound](https://juulieen.github.io/tracebeat/tracebeat.mp4)  ·  [How the music drives the animation](#how-the-music-drives-the-animation)  ·  [Run locally](#run-locally)

[![Miniature GPS routes gather into moving shapes over a mountain sunset in Tracebeat](docs/studio.webp)](https://juulieen.github.io/tracebeat/)

## Make your own

1. **Choose your routes.** Import GPX files or try the 24 fictional demo routes. Tracebeat starts with up to 16. In **Routes**, drag **Count** or type a number. Use **Choose** to pick individual routes by their outline and distance.
2. **Pick a backdrop.** Drop a photo or video onto the second media tile. The editor center-crops it to 9:16. Adjust the height and size to fit the sky. Turn off Nightfall to preserve your original lighting.
3. **Choose the soundtrack.** Switch between the two [demo tracks](#about-the-demo) below the music tile, or drop your own song onto the tile and set the start of your excerpt. The backdrop is muted. To use its audio, select the same video in Music if your browser can decode it. Short files loop.
4. **Edit the choreography.** Scrub the timeline to select a figure. Change it in the dropdown, add another, or choose Empty sky for a pause. Each of the 1–12 figures can last from 0.5 to 10 seconds.
5. **Fine-tune by ear.** Press **M** or tap the diamond to move the nearest transition to the playhead. Only the two neighboring durations change. Manual timing edits lock the cuts. Switch **Sync cuts to music** back on to find nearby accents again.
6. **Export.** Download a 1080 × 1920 video at 30 fps. Desktop Chrome is the tested MP4 path. The editor tries WebM if H.264 encoding is unavailable.

Press **Space** to play or pause and **← / →** to step through figures. The interface supports English and French.

### Show a whole season of runs

Turn on **Cycle through routes** to include the full collection. Use **Choose** to narrow it down, then set **On screen** to the number you want to see at once. For example, with 100 runs and 16 spots, the first figure shows 16 runs and the next transitions introduce the remaining 84. Each distance changes with its route.

Tracebeat staggers the swaps during transitions and keeps some routes in place across figures. If the edit has too few figures, it also swaps routes during the longest shots. Give large collections enough time to read each run. Switch cycling off to keep the same set throughout.

## How the music drives the animation

**When to change shape.** Every 10 ms, the [audio analyzer](src/music.ts) measures the spectrum of the selected excerpt using a windowed FFT. A new note can produce an attack even at constant volume. Peaks stand out more when they follow a rest or introduce a bass hit. Each transition can move to a prominent nearby peak, keeping the total duration fixed. If the detector finds nothing convincing, the original time stays in place.

**How the shapes move.** Each prominent accent gets a smooth pulse that rises for 100 ms, peaks on the note and settles over 240 ms. Tracebeat smooths the bass, treble and volume in both directions before playback. Bass gently expands the whole formation. A ripple changes the size and brightness of individual routes while their positions stay aligned. Quieter passages slow the movement and dim the lights. These responses continue with manual cuts.

**How the figures change.** Each [layout](src/layout.ts) adapts to your selection. Fewer routes leave room for larger outlines and labels. With one to three routes, the studio uses a close-up arrangement. Try 12–24 for more recognizable shapes. The [choreography](src/choreography.ts) keeps each route on a short path to its next position. Empty sky hides the entire group for a pause.

**Why preview and export agree.** The player follows Web Audio time. The encoder samples the same [scene](src/scene.ts) at each frame timestamp and uses [Mediabunny](https://github.com/Vanilagy/mediabunny) to mux the result. The [browser tests](tests/studio.spec.ts) seek through the demo, export it and [compare the distribution of orange pixels](tests/check-video.ts) in the decoded MP4 against the preview at all nine transitions.

## GPS and privacy

[GPX parsing](src/routes.ts) preserves segment breaks, sums great-circle distances within each segment and projects routes onto a local plane. A short run and an ultra can fill the same space. The distance shown can differ from a watch's summary.

The app reads your files in browser memory. No account, upload, analytics or remote rendering. The shape of a route can still reveal a familiar place. Check it before sharing.

Import up to 120 GPX files of 20 MB each. Unpack archives and convert FIT or TCX files to GPX first.

## Run locally

Use Node.js 24 and npm.

```sh
npm ci
npm run dev
```

`npm test` runs the geometry, audio and timing tests. For the full video checks, install Google Chrome, FFmpeg and FFprobe, then run `npm run build` and `npm run test:e2e`. The latter saves the rendered demo in `renders/tracebeat.mp4`.

## About the demo

The choreography was inspired by [this running edit by Ishan Sharma](https://www.instagram.com/reels/Df4gmryhkVC/). The demo uses [fictional GPX silhouettes](src/demo.ts) and a [generated mountain backdrop](docs/backdrop.md).

**[Monkeys Spinning Monkeys](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1400011)** by Kevin MacLeod (incompetech.com) is licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Tracebeat trims the recording to a musical phrase, speeds it up to fit 18 seconds, adjusts the gain and fades the edges. This license allows reuse, including commercial use, with attribution. Exports with this track include an end credit and the full attribution in the file metadata. Use **Credit** below the music tile to copy the attribution into your video description.

**[Ridgeline](scripts/score.mjs)** is the original Tracebeat score, synthesized in JavaScript. Switch to it without resetting your edit. Rebuild it with `npm run score` and FFmpeg.

[Third-party notices](https://juulieen.github.io/tracebeat/third-party.txt) · Independent project, unaffiliated with Strava.
