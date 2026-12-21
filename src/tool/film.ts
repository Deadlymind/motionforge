import { clamp } from "./media";

export interface Scene {
  source?: HTMLCanvasElement;
  file?: File;
  sample?: number;
  name: string;
  headline: string;
  motion: "Push in" | "Pull back" | "Pan right" | "Drift" | "Static";
  duration: number;
}

export function cue(points: Pick<Scene, "duration">[], t: number) {
  let start = 0;
  for (let i = 0; i < points.length; i++) {
    const len = points[i].duration;
    if (t < start + len || i === points.length - 1)
      return {
        index: i,
        progress: clamp((t - start) / len),
        elapsed: clamp(t - start, 0, len),
      };
    start += len;
  }
  throw Error("Add at least one scene.");
}

export const duration = (scenes: Pick<Scene, "duration">[]) =>
  scenes.reduce((s, a) => s + a.duration, 0);

export const themes = {
  Orchid: ["#0f0928", "#b6a2ff", "#663ccf", "#f7acb9"],
  Cobalt: ["#050f2b", "#50e3ff", "#1443bf", "#889ef9"],
  Ember: ["#260c1a", "#ffb15a", "#b33035", "#f8b1bb"],
  Moss: ["#031e28", "#a9f9ca", "#136c58", "#987ee2"],
  Ink: ["#06080a", "#929bab", "#171d2b", "#586685"],
};

export interface Look {
  theme: keyof typeof themes;
  frame: "Browser" | "Plain" | "Shadow";
  movement: number;
  transition: "Dissolve" | "Slide" | "Cut";
  blendTime: number;
  brand: string;
}
type C = CanvasRenderingContext2D;
function box(
  c: C,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string,
) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fillStyle = fill;
  c.fill();
}
function caption(
  c: C,
  text: string,
  x: number,
  y: number,
  size: number,
  col: string,
  weight = 500,
  max = 1500,
) {
  c.fillStyle = col;
  c.font = weight + " " + size + "px Arial,sans-serif";
  c.fillText(text, x, y, max);
}

function dashboard(c: C, idx: number) {
  const mint = ["#b2f5c1", "#92baff", "#fcc89e"][idx];
  const titles = ["Overview", "Audience", "Engagement"];
  box(c, 0, 0, 1080, 570, 0, "#101117");
  c.textAlign = "left";
  box(c, 31, 23, 24, 24, 7, mint);
  box(c, 39, 31, 8, 8, 3, "#101117");
  caption(c, "Nova", 65, 44, 24, "white", 700);
  titles.forEach((t, i) => {
    if (i === idx) box(c, 267 + i * 154, 15, 143, 40, 13, "#30313a");
    c.textAlign = "center";
    caption(c, t, 338 + i * 154, 41, 17, i === idx ? "white" : "#8a8a9e");
  });
  box(c, 1004, 13, 42, 42, 21, mint);
  c.textAlign = "center";
  caption(c, "AR", 1025, 40, 16, "#080a13", 700);
  c.textAlign = "left";
  box(c, 31, 70, 1015, 1, 0, "#343444");
  caption(c, titles[idx], 34, 135, 39, "white", 600);
  box(c, 864, 100, 181, 45, 10, "#24252f");
  caption(c, "Last 30 days    ⌄", 884, 129, 18, "#efefef");
  box(c, 31, 178, 640, 357, 19, "#1d1e26");
  caption(
    c,
    ["Page views", "New visitors", "Sessions"][idx],
    61,
    225,
    20,
    "#a6abcd",
  );
  caption(c, ["384,027", "28,934", "105,182"][idx], 60, 282, 48, "white", 600);
  box(c, 514, 218, 124, 36, 16, mint + "25");
  caption(c, "↗ " + (26 + 12 * idx) + ".5%", 533, 243, 19, mint, 600);
  const bars = [
    37, 46, 32, 29, 46, 53, 58, 37, 51, 65, 67, 45, 40, 55, 49, 59, 54, 58, 77,
    84, 68, 62, 71, 83, 76, 65, 89, 85, 77, 94,
  ];
  bars.forEach((b, i) => {
    const h = (b + Math.sin(i * 0.65 + idx * 2) * 11) * 1.7;
    box(c, 61 + i * 19.5, 478 - h, 14, h, 5, i > 23 ? mint : mint + "99");
  });
  for (let n = 0; n < 5; n++)
    caption(c, "Jul " + (n * 7 + 1), 61 + 129 * n, 512, 16, "#9899aa");
  box(c, 696, 178, 349, 357, 19, "#1d1e26");
  caption(
    c,
    ["Traffic sources", "Locations", "Devices"][idx],
    726,
    225,
    20,
    "#a6abcd",
  );
  c.lineWidth = 31;
  let a = -1.57;
  const colors = [mint, "#a18af6", "#ffb78a"];
  [0.54, 0.29, 0.17].forEach((q, i) => {
    c.strokeStyle = colors[i];
    c.beginPath();
    c.arc(872, 358, 83, a + 0.05, a + Math.PI * 2 * q - 0.02);
    c.stroke();
    a += Math.PI * 2 * q;
    box(c, 726, 476 + i * 17, 111 + i * 16, 6, 2, colors[i]);
    box(c, 909, 476 + i * 17, 103 - i * 17, 6, 2, "#414353");
  });
  c.textAlign = "center";
  caption(c, "+54%", 872, 368, 31, mint, 700);
}

function drawShot(c: C, w: number, h: number, s: Scene, p: number, look: Look) {
  const [base, light, glow, flare] = themes[look.theme];
  const small = Math.min(w, h);
  c.fillStyle = base;
  c.fillRect(0, 0, w, h);
  function orb(x: number, y: number, r: number, col: string) {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, col);
    g.addColorStop(1, col + "00");
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  }
  orb(w * (0.22 + 0.21 * p), h * 0.97, w * 0.88, glow);
  orb(w * 0.89, h * (0.32 + 0.3 * p), w * 0.55, flare);
  c.fillStyle = "#06041133";
  c.fillRect(0, 0, w, h);
  c.textAlign = "center";
  const hasText = Boolean(s.headline.trim());
  const titleY = look.brand ? h * 0.195 : h * 0.153;
  if (look.brand) {
    c.save();
    c.letterSpacing = small * 0.006 + "px";
    caption(
      c,
      look.brand.toUpperCase(),
      w / 2,
      hasText ? h * 0.086 : h * 0.082,
      0.018 * small,
      light,
      700,
      w * 0.9,
    );
    c.restore();
  }
  const textSize = small * (w < h ? 0.066 : 0.074);
  if (hasText)
    caption(
      c,
      s.headline,
      w / 2,
      titleY + small * 0.012 * (1 - p) ** 4,
      textSize,
      "#fff",
      700,
      w * 0.9,
    );

  const source = s.source;
  const sw = source?.width || 1080;
  const sh = source?.height || 570;
  const bh = look.frame === "Browser" ? small * 0.04 : 0;
  const k = Math.min((0.84 * w) / sw, (h * (hasText ? 0.63 : 0.76) - bh) / sh);
  const bw = sw * k;
  const ih = sh * k;
  const t = 0.5 - 0.5 * Math.cos(p * Math.PI);
  const energy = look.movement / 100;
  const zoom =
    s.motion === "Push in" ? t : s.motion === "Pull back" ? 1 - t : 0;
  const ratio = 1 + zoom * 0.095 * energy;
  c.save();
  c.translate(
    w * (0.5 + (s.motion === "Pan right" ? (t - 0.5) * 0.11 * energy : 0)),
    h * (hasText ? 0.582 : look.brand ? 0.537 : 0.5),
  );
  if (s.motion === "Drift") {
    c.rotate((t - 0.5) * 0.12 * energy);
    c.translate(0, small * 0.04 * (0.5 - t) * energy);
  }
  c.scale(ratio, ratio);
  c.translate(-bw / 2, -(ih + bh) / 2);
  c.shadowColor = "#05021188";
  c.shadowBlur = small * 0.08;
  c.shadowOffsetY = small * 0.048;
  const r = look.frame === "Plain" ? 0 : Math.min(small * 0.019, bw * 0.03);
  box(c, 0, 0, bw, ih + bh, r, "#14151c");
  c.shadowColor = "transparent";
  c.clip();
  if (bh) {
    box(c, 0, 0, bw, bh, 0, "#272634");
    ["#fc7676", "#f2c56a", "#67cd90"].forEach((co, i) =>
      box(
        c,
        bh * (0.43 + i * 0.44),
        bh * 0.38,
        bh * 0.24,
        bh * 0.24,
        bh * 0.12,
        co,
      ),
    );
    box(c, bw * 0.31, bh * 0.25, bw * 0.38, bh * 0.5, bh * 0.12, "#3f3d4c");
  }
  c.translate(0, bh);
  if (source) c.drawImage(source, 0, 0, bw, ih);
  else {
    c.scale(k, k);
    dashboard(c, s.sample || 0);
  }
  c.restore();
}

const layers = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();

export function paint(
  c: C,
  w: number,
  h: number,
  t: number,
  scenes: Scene[],
  look: Look,
) {
  const a = cue(scenes, t);
  const blend = clamp(a.elapsed / Math.min(look.blendTime, scenes[a.index].duration / 2));
  const cross = a.index > 0 && blend < 1 && look.transition !== "Cut";
  if (cross) drawShot(c, w, h, scenes[a.index - 1], 1, look);
  c.save();
  try {
    if (cross && look.transition === "Dissolve") {
      // Blend the completed shot once, so its background cannot show through the image.
      const layer = layers.get(c.canvas) ?? document.createElement("canvas");
      layers.set(c.canvas, layer);
      if (layer.width !== w || layer.height !== h) {
        layer.width = w;
        layer.height = h;
      }
      drawShot(layer.getContext("2d")!, w, h, scenes[a.index], a.progress, look);
      c.globalAlpha = blend;
      c.drawImage(layer, 0, 0);
      return;
    }
    if (cross) c.translate(w * (1 - blend) ** 3, 0);
    drawShot(c, w, h, scenes[a.index], a.progress, look);
  } finally {
    c.restore();
  }
}
