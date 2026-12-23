// Draws one moment of a film. The preview, the thumbnails and the exported
// video all come through here, so what you see is what you get.
import { type Colours, coloursOf, type Context, luminance, paintBackdrop, readHex } from "./backdrop";
import { centre, intrusion, type Look as CameraLook, lookAt, seenAt, spotOf } from "./camera";
import { footageSize, footageSizeOf, paintFootage, type Words } from "./footage";
import { frameSize, type Layout, layoutOf, plateAir, shapeOf } from "./layout";
import { forgetWidths, rulerFor, setAt, setFont, type Typefaces } from "./lettering";
import { pageAt } from "./page";
import { handAt, paintHand } from "./pointer";
import { cue, startsOf, wholeOf } from "./schedule";
import { directionOf } from "./text";
import { type Backdrop, clamp, type Film, type Frame, mix, type Shot, type TextStyle } from "./types";

/** A picture ready to draw. Its size is that of the file, the image may be a smaller copy. `clear` says that one can see through parts of it. */
export type Still = { image: ImageBitmap; width: number; height: number; clear: boolean };
/** What the painter needs besides the film itself. */
export type Supplies = {
  faces: Typefaces;
  words: Words;
  /** A picture from the media library, or null while it is not here. */
  picture: (media: string) => Still | null;
  /** The same in a small size, for thumbnails. */
  small?: (media: string) => Still | null;
};

const layouts = new Map<string, Layout>();
/** Call it when a typeface has arrived. */
export function forgetLayouts(): void {
  layouts.clear();
  forgetWidths();
}

function sizeOf(shot: Shot, supplies: Supplies): { width: number; height: number } | null {
  if (!shot.picture) return null;
  if ("sample" in shot.picture) return footageSizeOf(shot.picture.sample);
  return supplies.picture(shot.picture.media) ?? footageSize;
}

const frameOf = (film: Film, shot: Shot): Frame => shot.frame ?? film.look.frame;

export function layoutFor(c: Context, film: Film, shot: Shot, ratio: number, supplies: Supplies): Layout {
  const size = sizeOf(shot, supplies);
  const frame = frameOf(film, shot);
  // Every picture keeps its shape. Only a stripe that nobody could see is wider here than it is, and then cropped.
  const picture = size ? clamp(size.width / size.height, shot.page ? 0.005 : 0.01, 100) : null;
  const text = shot.text.trim();
  const key = [ratio.toFixed(4), shot.style, shot.place, picture?.toFixed(4), frame, shot.page ? "window" : "", text].join("|");
  const known = layouts.get(key);
  if (known) return known;
  const layout = layoutOf(ratio, { text, style: shot.style, place: shot.place, picture, window: !!shot.page, frame }, rulerFor(c, shot.style, text, supplies.faces));
  if (layouts.size > 400) layouts.clear();
  layouts.set(key, layout);
  return layout;
}

const isLight = (colour: string): boolean => /^#f/i.test(colour);
const cubicOut = (t: number): number => 1 - (1 - t) ** 3;
const quartOut = (t: number): number => 1 - (1 - t) ** 4;
const inOut = (t: number): number => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);

function outline(c: Context, x: number, y: number, width: number, height: number, radius: number | number[]): void {
  c.beginPath();
  c.roundRect(x, y, width, height, radius);
}

/** What holds the picture: a browser bar, a phone, a shadow, or nothing. Leaves the path of the picture itself, to clip with. */
function mount(c: Context, width: number, height: number, rim: number, frame: Frame, colours: Colours, shadow: number): void {
  const onDark = isLight(colours.ink);
  const cast = (alpha: number, blur: number, drop: number): void => {
    c.shadowColor = `rgb(12 14 18 / ${alpha * shadow})`;
    c.shadowBlur = blur;
    c.shadowOffsetY = drop;
  };
  const plain = (): void => {
    c.shadowColor = "transparent";
    c.shadowBlur = 0;
    c.shadowOffsetY = 0;
  };
  const corner = Math.min(12, width * 0.03);
  if (frame === "Browser") {
    c.fillStyle = onDark ? "#e4e4dd" : "#1d1f23";
    if (shadow) cast(0.3, 34, 12);
    outline(c, 0, -rim, width, height + rim, corner);
    c.fill();
    plain();
    c.fillStyle = onDark ? "#9b9d98" : "#5c6169";
    for (let dot = 0; dot < 3; dot += 1) {
      c.beginPath();
      c.arc(rim * (0.72 + dot * 0.62), -rim / 2, rim * 0.17, 0, Math.PI * 2);
      c.fill();
    }
    c.fillStyle = onDark ? "#ffffff" : "#33373d";
    outline(c, width * 0.28, -rim * 0.78, width * 0.44, rim * 0.56, rim * 0.28);
    c.fill();
    outline(c, 0, 0, width, height, [0, 0, corner, corner]);
  } else if (frame === "Phone") {
    c.fillStyle = "#15171a";
    if (shadow) cast(0.34, 44, 16);
    outline(c, -rim, -rim, width + 2 * rim, height + 2 * rim, rim * 2.6);
    c.fill();
    plain();
    c.strokeStyle = "#50555c";
    c.lineWidth = rim * 0.09;
    outline(c, -rim * 0.94, -rim * 0.94, width + 1.88 * rim, height + 1.88 * rim, rim * 2.5);
    c.stroke();
    outline(c, 0, 0, width, height, rim * 1.7);
  } else if (frame === "Shadow") {
    c.fillStyle = "#ffffff";
    if (shadow) cast(0.42, 70, 30);
    outline(c, 0, 0, width, height, corner);
    c.fill();
    plain();
    outline(c, 0, 0, width, height, corner);
  } else {
    outline(c, 0, 0, width, height, 0);
  }
}

/** `scrolled` is where a page stands behind its window, 0 to 1. */
function paintPicture(c: Context, layout: Layout, look: CameraLook, scrolled: number, shot: Shot, frame: Frame, colours: Colours, supplies: Supplies): void {
  const { picture, stage, rim } = layout;
  const middle = centre(layout, look.zoom);
  c.save();
  // A close camera fills its side of the frame, never the place of the headline.
  const over = intrusion(layout, middle, look);
  if (Math.abs(over.x) > 0.5 || Math.abs(over.y) > 0.5) {
    c.beginPath();
    c.rect(stage.x, stage.y, stage.width, stage.height);
    c.clip();
  }
  c.translate(middle.x, middle.y);
  c.rotate(look.turn);
  c.scale(look.zoom, look.zoom);
  c.translate(-look.x * picture.width, -look.y * picture.height);
  mount(c, picture.width, picture.height, rim, frame, colours, clamp((1.2 - look.zoom) / 0.15));
  c.clip();
  const media = shot.picture && "media" in shot.picture ? shot.picture.media : null;
  if (media === null) {
    const up = (layout.page - picture.height) * scrolled;
    c.translate(0, -up);
    const scale = picture.width / footageSize.width;
    c.scale(scale, scale);
    paintFootage(c, shot.picture && "sample" in shot.picture ? shot.picture.sample : 0, supplies.words, supplies.faces, [up / scale, (up + picture.height) / scale]);
  } else {
    const still = supplies.picture(media);
    if (still) {
      const { image } = still;
      // Behind a picture with holes there is a page, and pages are white.
      if (still.clear && frame !== "Plain") {
        c.fillStyle = "#ffffff";
        c.fillRect(0, 0, picture.width, picture.height);
      }
      // Of a page only the part behind the window, of the thinnest stripes only their middle.
      const squeezed = (still.width / still.height) * (layout.page / picture.width);
      const across = Math.min(1, 1 / squeezed);
      const seen = Math.min(1, squeezed) * (picture.height / layout.page);
      c.imageSmoothingEnabled = true;
      c.imageSmoothingQuality = "high";
      c.drawImage(image, (image.width * (1 - across)) / 2, image.height * (1 - seen) * scrolled, image.width * across, image.height * seen, 0, 0, picture.width, picture.height);
    } else {
      c.fillStyle = "#8b9095";
      c.fillRect(0, 0, picture.width, picture.height);
      c.strokeStyle = "#a9adb1";
      c.lineWidth = 6;
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(picture.width, picture.height);
      c.moveTo(picture.width, 0);
      c.lineTo(0, picture.height);
      c.stroke();
    }
  }
  c.restore();
}

/** The pointer of an aimed camera. It moves with the picture, but keeps its size. */
function paintPointer(c: Context, layout: Layout, look: CameraLook, shot: Shot, frame: Frame, colours: Colours, progress: number): void {
  const { camera, seconds } = shot;
  if (camera.move !== "Aimed" || !camera.pointer) return;
  const [start, end] = camera.part ?? [0, 1];
  const { at, since } = handAt(spotOf(layout, camera), mix(start, end, progress), seconds / Math.max(0.01, end - start));
  const { stage } = layout;
  c.save();
  c.beginPath();
  c.rect(stage.x, stage.y, stage.width, stage.height);
  c.clip();
  paintHand(c, seenAt(layout, look, at), since, frame === "Phone", luminance(readHex(colours.ground) ?? [0, 0, 0]) > 0.7 ? colours.ink : colours.ground);
  c.restore();
}

/** `elapsed` is the time since the headline came on, which may be a few shots ago. */
function paintText(c: Context, layout: Layout, style: TextStyle, over: boolean, colours: Colours, faces: Typefaces, elapsed: number): void {
  const { text } = layout;
  if (!text) return;
  const { box, size, lines, leading, cap, align } = text;
  const whole = lines.join(" ");
  const turned = directionOf(whole) === "rtl";
  const label = style === "Label";
  const plated = label || over;
  const x = align === "center" ? box.x + box.width / 2 : turned ? box.x + box.width : box.x;
  c.save();
  if (plated) {
    const air = { x: size * plateAir.x, y: size * plateAir.y };
    const width = (text.width + 2 * air.x) * quartOut(clamp(elapsed / 0.3));
    const full = text.width + 2 * air.x;
    const start = align === "center" ? box.x + (box.width - full) / 2 : turned ? box.x + box.width + air.x - full : box.x - air.x;
    c.fillStyle = label ? colours.ink : colours.ground;
    c.beginPath();
    c.rect(turned ? start + full - width : start, box.y - air.y, width, box.height + 2 * air.y);
    c.fill();
    c.clip();
  }
  c.fillStyle = label ? colours.ground : colours.ink;
  c.textAlign = align === "center" ? "center" : turned ? "right" : "left";
  c.direction = turned ? "rtl" : "ltr";
  setFont(c, style, whole, faces);
  lines.forEach((line, index) => {
    const arrived = quartOut(clamp((elapsed - 0.06 * index) / 0.45));
    if (arrived <= 0) return;
    const baseline = box.y + cap + index * leading;
    c.save();
    if (arrived < 1) {
      // Each line rises from behind an edge just below its own baseline.
      c.beginPath();
      c.rect(-10_000, baseline - Math.max(leading, size) * 1.05, 20_000, Math.max(leading, size) * 1.4);
      c.clip();
    }
    c.translate(x, baseline + (1 - arrived) * Math.max(leading, size) * 1.4);
    c.scale(size / setAt, size / setAt);
    c.fillText(line, 0, 0);
    c.restore();
  });
  c.restore();
}

/** A small tab on the lower edge that stays through the whole film. */
function paintBrand(c: Context, frame: { width: number; height: number }, brand: string, colours: Colours, faces: Typefaces): void {
  const text = brand.trim();
  if (!text) return;
  const wide = rulerFor(c, "Label", text, faces).width(text);
  const size = Math.min(19, (frame.width - 140) / wide);
  const width = wide * size + 32;
  const turned = directionOf(text) === "rtl";
  const x = turned ? frame.width - 44 - width : 44;
  c.save();
  c.fillStyle = colours.ground;
  c.fillRect(x, frame.height - 40, width, 40);
  c.fillStyle = colours.ink;
  c.textAlign = "center";
  c.direction = turned ? "rtl" : "ltr";
  setFont(c, "Label", text, faces);
  c.translate(x + width / 2, frame.height - 14);
  c.scale(size / setAt, size / setAt);
  c.fillText(text, 0, 0);
  c.restore();
}

const sameHeadline = (a: Shot, b: Shot): boolean => a.text === b.text && a.textKey === b.textKey && a.style === b.style && a.place === b.place && !!a.picture === !!b.picture;

/** How long this headline has been on screen. The first one is there from the start: the first frame is the thumbnail of the whole video. */
function headlineTime(film: Film, index: number, elapsed: number): number {
  let time = elapsed;
  for (let at = index; ; at -= 1) {
    if (at === 0) return 60;
    if (!sameHeadline(film.shots[at], film.shots[at - 1])) return time;
    time += film.shots[at - 1].seconds;
  }
}

export type PaintOptions = {
  /** Show this shot with the camera at rest, to point at its picture. */
  flat?: boolean;
};

function paintShot(c: Context, ratio: number, film: Film, index: number, elapsed: number, supplies: Supplies, { flat = false }: PaintOptions = {}): void {
  const shot = film.shots[index];
  const frame = frameSize(ratio);
  const progress = clamp(elapsed / shot.seconds);
  const backdrop: Backdrop = shot.backdrop ?? film.look.backdrop;
  const colours = coloursOf(backdrop);
  const layout = layoutFor(c, film, shot, ratio, supplies);
  const held = frameOf(film, shot);
  const [start, end] = shot.part ?? [0, 1];
  paintBackdrop(c, frame.width, frame.height, backdrop, mix(start, end, progress), elapsed + start * wholeOf(shot));
  if (shot.picture) {
    const look = flat ? { x: 0.5, y: 0.5, zoom: 1, turn: 0 } : lookAt(shot.camera, film.look.energy, progress, layout);
    // Whoever points at the picture points at the page as it is when the camera arrives.
    paintPicture(c, layout, look, shot.page ? pageAt(shot.page, shot.camera, flat ? 1 : progress) : 0, shot, held, colours, supplies);
    if (!flat) paintPointer(c, layout, look, shot, held, colours, progress);
  }
  paintText(c, layout, shot.style, shot.picture !== null && shot.place === "Over", colours, supplies.faces, flat ? 60 : headlineTime(film, index, elapsed));
  paintBrand(c, frame, film.look.brand, colours, supplies.faces);
}

const layers = new WeakMap<object, HTMLCanvasElement>();
function layerFor(c: Context, width: number, height: number): CanvasRenderingContext2D | null {
  const layer = layers.get(c.canvas) ?? document.createElement("canvas");
  layers.set(c.canvas, layer);
  if (layer.width !== width || layer.height !== height) {
    layer.width = width;
    layer.height = height;
  }
  return layer.getContext("2d");
}

/** The transition into the shot at this moment, and how far along it is. */
function entering(film: Film, index: number, elapsed: number): { enter: "Cut" | "Dissolve" | "Slide" | "Wipe"; amount: number } {
  const shot = film.shots[index];
  const enter = index ? (shot.enter ?? film.look.transition) : "Cut";
  // The first part of a split shot comes in as the whole one did, as long as it lasts.
  const [start, end] = shot.part ?? [0, 1];
  const most = start === 0 && end < 1 ? Math.min(shot.seconds, wholeOf(shot) / 2) : shot.seconds / 2;
  const amount = enter === "Cut" ? 1 : clamp(elapsed / Math.min(film.look.blend, most));
  return { enter, amount };
}

/** A moment that shows what the shot is about: past its transition and its headline, before its end. */
export function showpiece(film: Film, index: number): number {
  const shot = film.shots[index];
  const start = startsOf(film.shots)[index];
  const settled = Math.max((index ? (shot.enter ?? film.look.transition) : "Cut") === "Cut" ? 0 : film.look.blend, 0.62);
  return start + Math.min(shot.seconds * 0.7, Math.max(settled, shot.camera.move === "Aimed" ? shot.seconds * 0.7 : shot.seconds * 0.4));
}

/** Paints the film at `time` into a frame of this many pixels, from the origin of the context. */
export function paintFilm(c: Context, width: number, height: number, time: number, film: Film, supplies: Supplies, options: PaintOptions = {}): void {
  const ratio = shapeOf(film.format, width, height);
  const frame = frameSize(ratio);
  const { index, elapsed } = cue(film.shots, time);
  const { enter, amount } = options.flat ? { enter: "Cut", amount: 1 } : entering(film, index, elapsed);
  // The same, apart from the last fraction of a pixel.
  const scale = { x: width / frame.width, y: height / frame.height };
  c.save();
  c.scale(scale.x, scale.y);
  c.beginPath();
  c.rect(0, 0, frame.width, frame.height);
  c.clip();
  if (amount >= 1) {
    paintShot(c, ratio, film, index, elapsed, supplies, options);
    c.restore();
    return;
  }
  const before = (): void => paintShot(c, ratio, film, index - 1, film.shots[index - 1].seconds, supplies);
  const now = (): void => paintShot(c, ratio, film, index, elapsed, supplies);
  if (enter === "Slide") {
    const moved = cubicOut(amount);
    c.save();
    c.translate(-frame.width * 0.3 * moved, 0);
    before();
    c.restore();
    c.translate(frame.width * (1 - moved), 0);
    c.beginPath();
    c.rect(0, 0, frame.width, frame.height);
    c.clip();
    now();
  } else if (enter === "Wipe") {
    before();
    const slant = frame.height * 0.16;
    const edge = -slant + (frame.width + 2 * slant) * inOut(amount);
    c.beginPath();
    c.moveTo(-slant * 2, 0);
    c.lineTo(edge + slant, 0);
    c.lineTo(edge - slant, frame.height);
    c.lineTo(-slant * 2, frame.height);
    c.clip();
    now();
  } else {
    before();
    // Blend the finished shot once, so that its backdrop does not shine through its picture.
    const layer = layerFor(c, Math.round(width), Math.round(height));
    if (layer) {
      layer.save();
      layer.scale(scale.x, scale.y);
      paintShot(layer, ratio, film, index, elapsed, supplies);
      layer.restore();
      c.globalAlpha = amount;
      c.drawImage(layer.canvas, 0, 0, frame.width, frame.height);
    }
  }
  c.restore();
}
