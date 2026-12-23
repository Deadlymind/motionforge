import { Heading } from "../Heading";
import { pageMetadata, product } from "../product";
import "../pages.css";

export const metadata = pageMetadata("/faq/", "FAQ", "Where files are processed, how the beats are found, what browsers can export, and how to keep your work.");

const items: [question: string, answer: string][] = [
  ["Where are my files processed?", "In this browser, on your device. Pictures, music and the finished video are never sent anywhere. There is no server that could receive them."],
  ["What does this browser remember?", "Your last film with its pictures and music, your language and your theme. On the privacy page you can clear the film."],
  ["How do I keep my work?", "The editor keeps your last film on this device by itself. If you worked on two films in two tabs, the next visit offers you both. To keep more, or to take a film to another computer, save each as a project file. It contains the original pictures and the music."],
  ["Which browsers can export?", "Current versions of Chrome, Edge, Opera and Safari, and Firefox on a computer, make the film frame by frame. The export window shows which sizes yours can do. Browsers that cannot do it play the film once and record it."],
  ["Why is there no sound in some players?", "MP4 files usually carry sound as AAC. Some browsers, for example Chrome on Linux, can only make Opus. Most players open that, QuickTime does not. The export window tells you before you start."],
  ["How are the beats found?", "The music is cut into short slices. Where many frequencies get louder at the same time, something was struck. From those moments follow the tempo and then the beats. Music with drums works best. Very fast music is counted at half its speed: at 174 beats a minute, every second beat gets a tick. In free or very quiet music there may be no steady beat, and then the editor says so."],
  ["Can I use the built-in music in my videos?", "Yes. MotionForge makes it by itself, note by note, so nobody else has to be asked."],
  ["What happens to very long screenshots?", "A picture more than two and a half times as tall as it is wide, such as the whole of a web page, scrolls behind its frame. The Camera panel has the places where it starts and stops, and can also show it whole. Click something on the page, and it stops there."],
  ["Can I save a cover image?", "Yes. Stop at the frame you like, open the export window and choose “Save frame as PNG”."],
  ["Can I open projects from the first version?", "Yes. Pictures, headlines, music and times are kept. The film gets the new typeface."],
  ["What does it cost?", "Nothing, and there is no account. The source is open."],
];

export default function Page() {
  return (
    <article className="sheet faq">
      <script type="application/ld+json">
        {JSON.stringify({ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: items.map(([name, text]) => ({ "@type": "Question", name, acceptedAnswer: { "@type": "Answer", text } })) })}
      </script>
      <header>
        <Heading level={1}>FAQ</Heading>
        <p>Is your question missing here? Ask it on GitHub, where everyone can see the answer.</p>
        <a href={`${product.source}/issues`} target="_blank" rel="noreferrer" className="key">
          Ask on GitHub
        </a>
      </header>
      <div className="answers">
        {items.map(([question, answer], index) => (
          <details key={question} open={index === 0}>
            <summary>{question}</summary>
            <p>{answer}</p>
          </details>
        ))}
      </div>
    </article>
  );
}
