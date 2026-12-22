import { Heading } from "../Heading";
import { pageMetadata } from "../product";
import { Combination } from "./Combination";
import { Steps } from "./Steps";
import "../pages.css";

export const metadata = pageMetadata("/guide/", "How it works", "Five steps from screenshots to a video, all keyboard shortcuts of the editor, and what fits into a film.");

type Keys = [group: string, list: [keys: string[], does: string][]];
const anywhere: Keys[] = [
  [
    "Play",
    [
      [["space"], "Play and pause"],
      [["shift+space"], "Play only this shot"],
      [["left", "right"], "One frame back or forward"],
      [["shift+left", "shift+right"], "One second back or forward"],
      [["up", "down"], "Previous or next shot"],
      [["home", "end"], "To the beginning or the end"],
    ],
  ],
  [
    "Edit",
    [
      [["enter"], "Write the headline"],
      [["mod+b"], "Split the shot at the playhead"],
      [["c"], "End the shot at the playhead, also while the film plays"],
      [["mod+d"], "Duplicate the shot"],
      [["delete"], "Delete the shot and close the gap"],
      [["alt+left", "alt+right"], "Move the shot"],
      [["mod+z", "mod+shift+z"], "Undo and redo"],
    ],
  ],
  [
    "File and view",
    [
      [["mod+o"], "Add screenshots"],
      [["mod+s"], "Export video"],
      [["mod+shift+s"], "Save project"],
      [["plus", "-"], "Zoom the timeline in or out"],
      [["mod+k"], "Search everything the editor can do"],
      [["?"], "Show all keys"],
    ],
  ],
];
/** Parts of the editor with keys of their own, while they have the focus. */
const there: Keys[] = [
  [
    "On the end of a clip",
    [
      [["right"], "Make the shot longer"],
      [["left"], "Make the shot shorter"],
      [["shift+left", "shift+right"], "In steps of one second"],
      [["alt+left", "alt+right"], "Move only the cut"],
      [["escape"], "Give up a drag"],
    ],
  ],
  [
    "On a frame of the camera",
    [
      [["left", "right", "up", "down"], "Move the frame"],
      [["plus"], "Come closer"],
      [["-"], "Move away"],
      [["escape"], "Finish aiming"],
    ],
  ],
];

const listOf = ([group, list]: Keys) => (
  <div key={group}>
    <h3>{group}</h3>
    <dl>
      {list.map(([combinations, does]) => (
        <div key={does}>
          <dt>
            {combinations.map((combination) => (
              <Combination key={combination} keys={combination} />
            ))}
          </dt>
          <dd>{does}</dd>
        </div>
      ))}
    </dl>
  </div>
);

export default function Page() {
  return (
    <article className="sheet guide">
      <header>
        <Heading level={1}>How it works</Heading>
        <p>A film is a row of shots. The playhead stands on one of them, and that is the one you change.</p>
        <a href="/editor/" className="key main">
          Open editor
        </a>
      </header>
      <Steps />
      <section className="keys" aria-labelledby="keys">
        <h2 id="keys">Keys</h2>
        <div className="keys-lists">
          {anywhere.map(listOf)}
          <p>Two parts of the editor have keys of their own. Click the end of a clip or a frame of the camera, or go there with the Tab key, and these keys work on it.</p>
          {there.map(listOf)}
        </div>
      </section>
      <section className="limits" aria-labelledby="limits">
        <h2 id="limits">What fits in</h2>
        <ul>
          <li>Pictures: PNG, JPEG, WebP, AVIF, GIF and BMP, up to 35 MB each. Of an animated GIF, the first frame is used.</li>
          <li>Music: whatever your browser can play, usually MP3, M4A, WAV, OGG and FLAC, up to 10 minutes and 65 MB.</li>
          <li>A film: up to 40 shots, each between 0.2 and 30 seconds long.</li>
          <li>Projects: files that end in .motionforge, also those saved with the first version.</li>
        </ul>
      </section>
    </article>
  );
}
