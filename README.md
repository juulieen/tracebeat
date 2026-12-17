# Tracebeat

**Turn your runs into a light show in the sky.**

Three bass hits draw a star, a grid and a spiral above the mountains. Four seconds later, the drums come back and the spiral bursts open. Look closer and every little orange light is a GPS route. Tracebeat listens to your music, choreographs the routes and exports a vertical video, entirely in your browser.

**[Open the studio ↗](https://juulieen.github.io/tracebeat/)**  ·  [Watch the 18-second demo with sound](https://juulieen.github.io/tracebeat/tracebeat.mp4)  ·  [How the music drives the animation](#how-the-music-drives-the-animation)  ·  [Run locally](#run-locally)

[![Miniature GPS routes gather into moving shapes over a mountain sunset in Tracebeat](docs/studio.webp)](https://juulieen.github.io/tracebeat/)

## Make your own

1. **Choose your routes.** Import GPX files or try the 24 fictional demo routes. Tracebeat starts with up to 16. In **Routes**, drag **Count** or type a number. Use **Choose** to pick individual routes by their outline and distance.
2. **Pick a backdrop.** Drop a photo or video onto the second media tile. The editor center-crops it to 9:16. Adjust the height and size to fit the sky. Turn off Nightfall to preserve your original lighting.
3. **Choose the soundtrack.** Switch between the three [demo tracks](#about-the-demo) below the music tile, or drop your own song onto the tile and set the start of your excerpt. The backdrop is muted. To use its audio, select the same video in Music if your browser can decode it. Short files loop.
4. **Choose a mode.** **Auto** generates a new sequence for the selected excerpt. Try switching to Ridgeline and watch where the burst lands. **Sync cuts** keeps your figures and moves cuts to nearby accents. **Manual** keeps both figures and timings. You can try Auto and return to your manual edit.
5. **Adjust intensity.** Move **Intensity** during playback to change how far the routes spring out and how brightly they glow. Try 0% for the original, softer motion, 75% for the default or 100% for the strongest accents. Your figures, cuts and soundtrack stay in place.
6. **Fine-tune by ear.** Scrub to a figure, change it in the dropdown, add one or choose Empty sky for a pause. Each of the 1–24 figures can last from 0.5 to 10 seconds. Press **M** or tap the diamond to move the nearest transition to the playhead. Only the two neighboring durations change. Editing a generated sequence switches to Manual.
7. **Export.** Download a 1080 × 1920 video at 30 fps. Desktop Chrome is the tested MP4 path. The editor tries WebM if H.264 encoding is unavailable.

Press **Space** to play or pause and **← / →** to step through figures. The interface supports English and French.

### Show a whole season of runs

Turn on **Cycle through routes** to include the full collection. Use **Choose** to narrow it down, then set **On screen** to the number you want to see at once. For example, with 100 runs and 16 spots, the first figure shows 16 runs and the next transitions introduce the remaining 84. Each distance changes with its route.

Tracebeat staggers the swaps during transitions and keeps some routes in place across figures. If the edit has too few figures, it also swaps routes during the longest shots. Give large collections enough time to read each run. Switch cycling off to keep the same set throughout.

## How the music drives the animation

**Listen at two time scales.** Every 10 ms the [audio analyzer](src/music.ts) measures the spectrum with a windowed FFT. Short attacks drive individual pulses. The [structure detector](src/structure.ts) compares volume, bass and eight frequency bands over longer windows to find changes of texture, sustained rises and returns from a rest. The taller marks on the waveform show stronger candidates for a transition.

**Plan the whole excerpt.** In Auto, the [planner](src/compose.ts) uses dynamic programming to choose the number and timing of figures. It rewards musical changes, leaves room for longer holds in calm sections and preserves the exact duration. A build can draw the routes into a spiral. A sustained return of the bass can trigger a radial burst. Auto uses at most one burst per edit. These are estimates based on the sound, so you can move a cut or replace any figure by hand.

**Answer a repeated sound.** In Auto, the planner compares the first 100 ms of nearby accents across eight frequency bands. When three to eight similar attacks recur at roughly the same interval, it can alternate two figures for the whole phrase. Switch to **Monkeys Spinning Monkeys** and watch the grid and spiral trade places at 6.44, 7.20, 7.95 and 8.69 seconds. Long runs of percussion keep their pulses. The planner leaves a phrase alone if the extra cuts would crowd a main transition or exceed 24 figures.

**Shape the movement.** The routes accelerate and draw closer during a build. Motion can stop in the middle of a rest. On strong accents the formation gathers briefly, moves fastest on the note and relaxes in a single motion. A wave of light runs from the center to the outer routes. A sustained bass return can drive the full gesture even when the attack is soft. The engine spaces these gestures at least 420 ms apart to keep fast notes from shaking the formation. These responses continue with manual cuts.

**How the figures change.** Each [layout](src/layout.ts) adapts to your selection. Fewer routes leave room for larger outlines and labels. With one to three routes, the studio uses a close-up arrangement. Try 12–24 for more recognizable shapes. The [choreography](src/choreography.ts) keeps each route on a short path to its next position. Empty sky hides the entire group for a pause.

**Why preview and export agree.** The player follows Web Audio time. The encoder samples the same [scene](src/scene.ts) at each frame timestamp and uses [Mediabunny](https://github.com/Vanilagy/mediabunny) to mux the result. The [browser tests](tests/studio.spec.ts) seek through the demo, export it and [compare the distribution of orange pixels](tests/check-video.ts) in the decoded MP4 against the preview at every transition.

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

**[Cairn](public/cairn.mp3)** opens the studio. This original score pairs seven deep drum hits with piano and cello. Listen for the four-second gap between the third and fourth hits. Auto finds all seven transitions from the audio alone. The recording uses synthesized bass and [VSCO Community Edition](https://versilian-studios.com/vsco-community/) samples released under [CC0](https://creativecommons.org/publicdomain/zero/1.0/).

**[Monkeys Spinning Monkeys](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1400011)** by Kevin MacLeod (incompetech.com) is licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Tracebeat trims the recording to a musical phrase, speeds it up to fit 18 seconds, adjusts the gain and fades the edges. This license allows reuse, including commercial use, with attribution. Exports with this track include an end credit and the full attribution in the file metadata. Use **Credit** below the music tile to copy the attribution into your video description.

**[Ridgeline](scripts/score.mjs)** is the original Tracebeat score, synthesized in JavaScript. Switch to it without resetting your edit. Rebuild it with `npm run score` and FFmpeg.

[Third-party notices](https://juulieen.github.io/tracebeat/third-party.txt) · Independent project, unaffiliated with Strava.
