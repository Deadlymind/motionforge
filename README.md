![MotionForge: a sample film on a large screen beside the words "Make a film of your screenshots", with its timeline, headlines, pictures and waveform below](.github/screenshot.jpg)

# MotionForge

MotionForge turns screenshots into a short film: headlines, camera moves, cuts on the beat of the music, and a video file at the end. It runs in the browser, without an account and without an upload.

**[Open MotionForge](https://motionforge.deadlymind.com)**, or see the [other free tools of the Loadout](https://deadlymind.com/en/loadout).

## What it can do

- **Aim the camera.** Click the spot of a screenshot that people should see. The camera travels there, both ends of its way can be dragged, and if you like a pointer goes to the spot and clicks it. Or take a ready-made move: push in, pull back, pan, drift.
- **Scroll a whole page.** A screenshot of an entire website moves up behind its frame, from where to where you like. Click something on it, and the page stops there before the camera comes closer.
- **Cut on the beat.** The beats of the music are found and marked. The ends of the clips jump to them, one click puts every cut on the nearest beat, and pressing C while the film plays ends the shot on the beat you hear.
- **Words that fit.** Three styles and five places for the headline of each shot. It wraps instead of being squeezed, and it stays up while pictures change under it.
- **Four shapes.** 16:9, 1:1, 4:5 and 9:16. Words and pictures are set again for each of them.
- **A real timeline.** Drag the ends of a clip, reorder, split, duplicate, delete without a gap, zoom, and drag the music to where it should start. With mouse, fingers or keyboard.
- **The look.** Twelve backdrops or a colour of your own, a browser window, a phone, a shadow or nothing around the picture, cut, dissolve, slide or wipe, title cards, and a line for your brand.
- **Video as MP4 or WebM** in four sizes from 720p to 4K, one of them with 60 frames a second. File size and time are measured on your device before you start, and you can go on editing meanwhile. Any single frame can be saved as a PNG.
- **Nothing gets lost.** 80 steps can be taken back, the last film comes back after closing the tab, films made in two tabs are kept apart, and a project file takes a film with its pictures and music to another computer.

A film holds up to 40 shots. Without screenshots at hand you can start with the sample: a film about the app, with pictures of Mostly Dry, a library for umbrellas that does not exist.

The site speaks 20 languages, has a light and a dark theme, and works offline after the first visit.

## Privacy

Screenshots, music and videos never leave the device. There is no server behind the site and no analytics. The one cookie there is remembers the design if you change it. The last film is kept in the storage of the browser, and the [privacy page](https://motionforge.deadlymind.com/privacy/) has a button that clears it. A project file contains the original pictures, including what the film does not show.

## How it is built

Next.js with a static export, React and strict TypeScript. There is no video, audio or animation library. The interesting parts:

- **A frame is a function of the film and a moment** (`src/film/paint.ts`). The screen, the strips on the timeline, the small pictures in the panels, the home page and the exported video all call the same one, so a preview cannot differ from its file.
- **One layout for all sizes** (`src/film/layout.ts`). Words and pictures are placed in units that do not depend on the pixels. A headline is tried in one size after the other, and the largest that fits its place wins, unless a slightly smaller one saves a line. A camera that comes close keeps clear of the headline.
- **The video is not a screen recording** (`src/output`). WebCodecs encodes frame after frame as fast as the device can, also in a tab in the background, and two small writers put them into MP4 and WebM files. A browser without WebCodecs plays the film once and records it.
- **The beat** (`src/sound/beat.ts`). A spectrum every few milliseconds, the moments at which many frequencies get louder at once, the distance at which these repeat around every second, so that a song may get faster or slower, and dynamic programming that finds the steadiest chain through them. It runs in a worker.
- **The built-in track is a score, not a file** (`src/sound/song.ts`). Drums, bass and chords are computed note by note in a worker when they are first needed.
- **The sample pictures are drawn in code** (`src/film/footage.ts`), so they are sharp however close the camera comes.

| Folder | What is in it |
| --- | --- |
| `src/film` | The film as plain data, edits, layout, camera, pointer, painter, project files |
| `src/sound` | Beat, waveform, built-in track, mix |
| `src/player` | Clock, screen, timeline, media kept in the browser |
| `src/output` | Export, MP4 and WebM, size and time |
| `src/editor` | The editor |
| `src/home` | The first page |
| `src/app` | Pages, header and footer, languages |
| `src/kit` | Parts that all Loadout apps share |

## Development

Node.js 26.15.1 and npm 12.

```sh
npm ci
npm run dev        # http://localhost:3000
npm run check      # lint, types, unit tests, static build into out/
npm run e2e        # the built site in a real browser, needs a build first
```

`e2e/first.spec.ts` makes the pictures that stand in on the home page until the browser has painted the film.

Pushing to `main` checks the project and publishes the static site. No secrets are needed.
