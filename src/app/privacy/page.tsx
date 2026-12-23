import { DesignNote } from "@/design/DesignSwitch";
import { Heading } from "../Heading";
import { pageMetadata } from "../product";
import { ClearWork } from "./ClearWork";
import "../pages.css";

export const metadata = pageMetadata("/privacy/", "Privacy", "What stays in your browser, what the website itself sees, and how to clear your saved film.");

export default function Page() {
  return (
    <article className="sheet privacy">
      <header>
        <Heading level={1}>Privacy</Heading>
        <p>The cutting room is your browser. Nothing you bring here leaves it unless you save it.</p>
      </header>
      <div className="policy">
        <section>
          <h2>Files stay on your device</h2>
          <p>Screenshots, music, headlines and the finished video are read and made in this browser. They are never uploaded, and there is no account to connect them to.</p>
        </section>
        <section>
          <h2>What this browser keeps</h2>
          <p>So that closing the tab loses nothing, the editor stores your last film with its pictures and music on this device. If you worked in two tabs, it stores both films. Your language and your theme are kept as well. The program itself is kept too, so it also opens without a connection.</p>
          <ClearWork />
        </section>
        <section>
          <h2>What the website sees</h2>
          <p>Like every website, this one receives a request when you open a page. The app has no analytics and no advertising, and it loads nothing from other sites.</p>
          <DesignNote />
        </section>
        <section>
          <h2>When you share</h2>
          <p>A project file contains your original pictures, including parts the film does not show. For most people the video is the better thing to send.</p>
        </section>
      </div>
    </article>
  );
}
