# Tracebeat

**Turn your runs into a light show in the sky.**

Three bass hits draw a star, a grid and a spiral above the mountains. Four seconds later, the drums come back and the spiral bursts open. Look closer and every little orange light is a GPS route. Tracebeat listens to your music, choreographs the routes and exports a vertical video, entirely in your browser.

**[Open the studio ↗](https://juulieen.github.io/tracebeat/)**  ·  [Watch the 18-second demo with sound](https://juulieen.github.io/tracebeat/tracebeat.mp4)  ·  [How the music drives the animation](#how-the-music-drives-the-animation)  ·  [Run locally](#run-locally)

[![Miniature GPS routes gather into moving shapes over a mountain sunset in Tracebeat](docs/studio.webp)](https://juulieen.github.io/tracebeat/)

## Make your own

1. **Choose your routes.** Import GPX, FIT or TCX files, [bring in your Strava activities](#strava) or try the 24 fictional demo routes. Tracebeat starts with up to 16. In **Routes**, drag **Count** or type a number. Use **Choose** to pick individual routes by their outline and distance.
2. **Pick a backdrop.** Drop a photo or video onto the second media tile. The editor center-crops it to 9:16. Adjust the height and size to fit the sky. Turn off Nightfall to preserve your original lighting.
3. **Choose the soundtrack.** Switch between the three [demo tracks](#about-the-demo) below the music tile, or drop your own song onto the tile. Then [pick the passage](#how-the-music-drives-the-animation) on the waveform of the whole song, or try one of the suggestions. The backdrop is muted. To use its audio, select the same video in Music if your browser can decode it. Short files loop.
4. **Choose a mode.** **Auto** generates a new sequence for the selected excerpt. Try switching to Ridgeline and watch where the burst lands. **Sync cuts** keeps your figures and moves cuts to nearby accents. **Manual** keeps both figures and timings. You can try Auto and return to your manual edit.
5. **Adjust intensity.** Move **Intensity** during playback to change how far the routes spring out and how brightly they glow. Try 0% for the original, softer motion, 75% for the default or 100% for the strongest accents. Your figures, cuts and soundtrack stay in place.
6. **Fine-tune by ear.** Scrub to a figure, change it in the dropdown, add one or choose Empty sky for a pause. Each figure can last from 0.5 to 10 seconds. You can add figures by hand up to 24. Longer automatic edits can generate more, and each remains editable. Press **M** or tap the diamond to move the nearest transition to the playhead. Only the two neighboring durations change. Editing a generated sequence switches to Manual.
7. **Export.** Download a 1080 × 1920 video at 30 fps. Desktop Chrome is the tested MP4 path. The editor tries WebM if H.264 encoding is unavailable.

Press **Space** to play or pause and **← / →** to step through figures. The interface supports English and French.

### Build up a group of routes

Turn on **Gradual reveal** in **Routes**. Set **Up to** to the final number of routes and **Start with** to the number in the first figure. The default is one. With **Cairn** and a limit of 16, the eight figures show 1, 2, 3, 5, 8, 10, 13 and 16 routes.

Turn on **Solo intro** to show one route first, then bring in a group on the next visible cut. **After solo** sets the size of that group. Try 8 to make the star visible right away. Turn the intro off to open with those 8 routes instead.

Lower **Transitions** to reach the full group sooner. Two transitions can take you from 1 to 8 to 16. With only one available cut, the solo goes straight to the full group. **Auto** adds one route per cut when possible and groups arrivals on shorter edits. The preview shows the counts in order. Once the group is full, the figures keep changing at the same size. These controls keep the music, cuts and duration intact. Long single figures can build up in stages. **Empty sky** pauses the reveal.

Leave **Cycle through routes** off to keep each route as the group grows. Turn it on to show a larger collection, for example 117 runs with at most 16 on screen. Both options are independent of Auto, Sync cuts and Manual.

### Show a whole season of runs

With **Gradual reveal** off, turn on **Cycle through routes** to include the full collection at a constant count. Use **Choose** to narrow it down, then set **On screen** to the number you want to see at once. For example, with 100 runs and 16 spots, the first figure shows 16 runs and the next transitions introduce the remaining 84. Each distance changes with its route.

Tracebeat staggers the swaps during transitions and keeps some routes in place across figures. If the edit has too few figures, it also swaps routes during the longest shots. Switch cycling off to keep the same set throughout.

### Fit the duration to the selected routes

In **Auto**, turning on **Cycle through routes** enables **Auto duration** by default. Tracebeat waits for the import to finish and sizes the edit to the selected routes and the number of spots on screen. **Gradual reveal** needs extra time because the opening figures have fewer spots. Change the count or your selection to recalculate the duration. Turn off **Auto duration** to use the original timeline. **Manual** and **Sync cuts** keep your timing.

The target is about 1.5 seconds of screen time per route on average, with an 18-second minimum. The demo tracks play in full 18-second passes. With 117 routes and 16 spots, Cairn plays once at a constant count or twice with gradual reveal. Routes keep rotating across passes. Imported music plays from your chosen start, loops if needed and fades over the final half-second of a longer edit when it ends partway through the song.

The editor supports up to four minutes, or 3:54 with complete demo passes. If the selection needs more time, a message appears next to the switch. Show more routes at once or narrow the selection to keep each one visible longer.

## How the music drives the animation

**Pick the passage.** After you upload a song, the **Passage** panel below the music tile shows the whole recording. The orange window is the excerpt your edit plays, and its range appears above the waveform. Drag the window along the song, or click outside it to start the excerpt at that point. Release to hear the new excerpt with your animation from the beginning. Click inside the window to pause or resume. The white line follows the playhead.

With the waveform focused, **← / →** move the start by 0.1 seconds, **Page Up / Page Down** by 5 seconds, and **Home / End** go to the first or last complete excerpt. Tracebeat applies the change half a second after the last key press. Under the waveform, the panel counts how many prominent accents the animation answers in the current excerpt. To enter an exact time, use **Audio start (s)** in Choreography.

<a href="https://juulieen.github.io/tracebeat/"><img src="docs/passage.webp" width="360" alt="The Passage panel shows the whole song as a waveform, with the excerpt in an orange window and three suggested passages below"></a>

**Compare suggestions.** Tracebeat looks for up to three passages in your upload that fit the full edit. Purple bars under the waveform show where they are. Tap a time range to play it with your animation and select it for export. Tap it again to pause or resume. You can switch as often as you like. **Back to** restores the start you had before you tried a suggestion or moved the window.

The choices share at most a quarter of their running time with each other. You may see fewer on a short song or one with few distinct accents. **Recommended** marks a clear improvement in timing over your original excerpt. Other passages are there to try even when your original already works well.

The [search](src/passages.ts) runs locally. It scans the recording for distinct attacks spread across the montage, then checks up to ten excerpts with the same timing engine as playback. **Auto** builds a new sequence, **Sync cuts** adjusts the timing of your figures and **Manual** keeps your cuts fixed. The score rewards reactions on prominent accents, especially cuts, and penalizes long silences. It estimates timing, so listen for the mood you want before exporting.

**Compare with a demo.** Try the bass hits in **Cairn** or the drums in **Ridgeline**. After trying a demo, **Restore my excerpt** brings back your last upload and its start time. The studio keeps that audio in browser memory until you replace it, reset the studio or close the page.

**Check the fit.** In Auto with intensity above zero, Tracebeat gives a hint near the music tile if the excerpt is nearly silent, has few clear attacks or leaves many accents unanswered. A [separate check](src/recognition.ts) looks for short rises in eight frequency bands and picks up to eight prominent accents per 18 seconds. If at most half fall within 100 ms of a cut, pulse or enabled gesture, the hint shows the count. This estimates timing only. You can always keep the music and export.

**Try Recurring sounds.** This optional effect starts off. It compares the first 60 ms of each attack with the preceding sound across 32 frequency bands. When similar sounds appear at least three times, even at irregular intervals, low hits lift the group and brighter hits turn it. Purple dots on the waveform show where to look. Toggle the effect during playback to compare the motion without changing the figures, cuts or soundtrack. Dense passages can mask repeats, and different instruments can have similar attacks.

**Listen at two time scales.** Every 10 ms the [audio analyzer](src/music.ts) measures the spectrum with a windowed FFT. Short attacks drive individual pulses. The [structure detector](src/structure.ts) compares volume, bass and eight frequency bands over longer windows to find changes of texture, sustained rises and returns from a rest. The taller marks on the waveform show stronger candidates for a transition.

**Plan the whole excerpt.** In Auto, the [planner](src/compose.ts) uses dynamic programming to choose the number and timing of figures. It rewards musical changes, leaves room for longer holds in calm sections and preserves the exact duration. A build can draw the routes into a spiral. A sustained return of the bass can trigger a radial burst. Auto uses at most one burst per pass of the music. These are estimates based on the sound, so you can move a cut or replace any figure by hand.

**Answer a repeated sound.** In Auto, the planner compares the first 100 ms of nearby accents across eight frequency bands. When three to eight similar attacks recur at roughly the same interval, it can alternate two figures for the whole phrase. Switch to **Monkeys Spinning Monkeys** and watch the grid and spiral trade places at 6.44, 7.20, 7.95 and 8.69 seconds. Long runs of percussion keep their pulses. The planner leaves a phrase alone if the extra cuts would crowd a main transition or exceed the figure budget for the excerpt.

**Follow syncopated pairs.** When two hits arrive close together, then repeat after a longer gap, Auto looks for at least three pairs. It compares each hit with its counterpart in the next pair, so the two sounds can be different. The first hit gets priority for a new figure and the second makes it bounce. A softer hit can still count if the analyzer hears it under a louder neighbour. Missing notes stay missing.

**Shape the movement.** The routes accelerate and draw closer during a build. Motion can stop in the middle of a rest. On strong accents the formation gathers briefly, moves fastest on the note and relaxes in a single motion. A wave of light runs from the center to the outer routes. A sustained bass return can drive the full gesture even when the attack is soft. The engine spaces these gestures at least 420 ms apart to keep fast notes from shaking the formation. These responses continue with manual cuts.

**How the figures change.** Each [layout](src/layout.ts) adapts to your selection. Fewer routes leave room for larger outlines and labels. With one to three routes, the studio uses a close-up arrangement. Try 12–24 for more recognizable shapes. The [choreography](src/choreography.ts) keeps each route on a short path to its next position. Empty sky hides the entire group for a pause.

**Why preview and export agree.** The player follows Web Audio time. The encoder samples the same [scene](src/scene.ts) at each frame timestamp and uses [Mediabunny](https://github.com/Vanilagy/mediabunny) to mux the result. The [browser tests](tests/studio.spec.ts) seek through the demo, export it and [compare the distribution of orange pixels](tests/check-video.ts) in the decoded MP4 against the preview at every transition.

## GPS and privacy

[GPX parsing](src/routes.ts) preserves segment breaks, sums great-circle distances within each segment and projects routes onto a local plane. A short run and an ultra can fill the same space. The distance shown can differ from a watch's summary.

The app reads your files in browser memory. File import and video export require no account or upload. The shape of a route can still reveal a familiar place. Check it before sharing.

The public GitHub Pages studio uses self-hosted Plausible at `plausible.juulieen.fr` for traffic and engagement statistics. Both the studio and its GPX importer count as `/tracebeat/`. The reported page URL excludes query strings and fragments. Tracebeat sends no filenames, GPS tracks, media or editing events to Plausible. Local builds and offline copies skip analytics.

Select GPX, FIT or TCX files together, including gzip-compressed recordings. Tracebeat reads them one at a time and keeps a compact outline for each usable track. It prepares images for the current and upcoming routes as you play or seek. Each recording can be up to 20 MB before and after decompression.

## Strava

[Open the GPX importer](https://juulieen.github.io/tracebeat/#gpx) in the studio. Tracebeat processes your files in the browser without calling the Strava API.

1. **Get your recordings.** Sign in to Strava, open the [archive request page](https://www.strava.com/athlete/download_my_account) and select **Request download**. Strava emails you a link to the ZIP. For just one activity, use **⋯ → Export GPX** on its page. See [Strava’s export guide](https://support.strava.com/en-us/articles/15401919-how-do-i-export-my-strava-data).
2. **Choose your activities.** Drop the unopened ZIP into **Import from Strava**. Filter by year and sport when the archive contains a matching `activities.csv`. All matching activities are selected across pages. Only 48 previews load per page, so you can import the whole selection without browsing every page. Changing filters selects all matches again. The ZIP reader rejects archives containing more than 50,000 recording files.
3. **Save GPX or start a video.** The download button saves a single GPX or a ZIP of selected tracks. **Import** opens the editor with the first 16 usable routes and reads the rest in the background. Unreadable, oversized and GPS-free recordings are skipped. Larger collections cycle through 16 spots by default. Change **On screen** to adjust the count.
4. **Preview while loading.** During playback, new routes join when you pause or the video loops. **Cancel** restores your previous selection. Once the full selection is ready, you can choose individual routes and export the video. For large collections, leave **Auto duration** on to give the rotation more time.

Original GPX files are preserved after decompression. FIT and TCX conversions use recorded coordinates, elevation and timestamps where available. Other sensor data is omitted from conversions. Original files may include health metrics and unmasked locations, even for private activities. Check them before sharing. The archive is released when you dismiss the picker or when the import finishes or is cancelled. **Reset** clears the imported outlines from the studio.

## Run locally

Use Node.js 24 and npm.

```sh
npm ci
npm run dev
```

`npm test` runs the unit tests. For the browser and video checks, install Google Chrome, FFmpeg and FFprobe, then run `npm run build` followed by `npm run test:e2e`. The latter saves the rendered demo in `renders/tracebeat.mp4`.

## About the demo

The choreography was inspired by [this running edit by Ishan Sharma](https://www.instagram.com/reels/Df4gmryhkVC/). The demo uses [fictional GPX silhouettes](src/demo.ts) and a [generated mountain backdrop](docs/backdrop.md).

**[Cairn](public/cairn.mp3)** opens the studio. This original score pairs seven deep drum hits with piano and cello. Listen for the four-second gap between the third and fourth hits. Auto finds all seven transitions from the audio alone. The recording uses synthesized bass and [VSCO Community Edition](https://versilian-studios.com/vsco-community/) samples released under [CC0](https://creativecommons.org/publicdomain/zero/1.0/).

**[Monkeys Spinning Monkeys](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1400011)** by Kevin MacLeod (incompetech.com) is licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Tracebeat trims the recording to a musical phrase, speeds it up to fit 18 seconds, adjusts the gain and fades the edges. This license allows reuse, including commercial use, with attribution. Exports with this track include an end credit and the full attribution in the file metadata. Use **Credit** below the music tile to copy the attribution into your video description.

**[Ridgeline](scripts/score.mjs)** is the original Tracebeat score, synthesized in JavaScript. Switch to it without resetting your edit. Rebuild it with `npm run score` and FFmpeg.

[Third-party notices](https://juulieen.github.io/tracebeat/third-party.txt) · Independent project, unaffiliated with Strava.
