// What a film is made of. Plain data only, so the same value goes into the undo
// history, the draft on this device and the project file.

export const formats = ["16:9", "1:1", "4:5", "9:16"] as const;
export type Format = (typeof formats)[number];

/** A point, in shares of the picture, 0 to 1. */
export type Spot = { x: number; y: number };
/** Where the camera looks, and how close it is. 1 shows the whole picture. */
export type Aim = Spot & { zoom: number };

export const moves = ["Push in", "Pull back", "Pan right", "Pan left", "Drift", "Static"] as const;
export type Move = (typeof moves)[number];
/** After a split both halves travel the same path, each its own part of it. */
export type Part = { part?: readonly [number, number] };
export type Aimed = {
  move: "Aimed";
  from: Aim;
  to: Aim;
  /** The very point someone chose. Without it, the middle of the last frame. */
  spot?: Spot | undefined;
  /** A pointer goes there and clicks. */
  pointer?: true | undefined;
} & Part;
export type Camera = ({ move: Move } & Part) | Aimed;

/**
 * For a picture that is longer than a screen, such as the whole of a website. It is seen through a window, and the page
 * moves up behind it. 0 is the top of the page, 1 its end.
 */
export type Page = { from: number; to: number } & Part;

export const textStyles = ["Clean", "Poster", "Label"] as const;
export type TextStyle = (typeof textStyles)[number];
export const textPlaces = ["Above", "Below", "Left", "Right", "Over"] as const;
export type TextPlace = (typeof textPlaces)[number];

export const transitions = ["Cut", "Dissolve", "Slide", "Wipe"] as const;
export type Transition = (typeof transitions)[number];

export const frames = ["Browser", "Phone", "Shadow", "Plain"] as const;
export type Frame = (typeof frames)[number];

export const backdropNames = ["Tangerine", "Straw", "Teal", "Rose", "Rain", "Chalk", "Graphite", "Orchid", "Cobalt", "Ember", "Moss", "Ink"] as const;
export type BackdropName = (typeof backdropNames)[number];
/** One of the named backdrops, or a colour of one's own. */
export type Backdrop = BackdropName | `#${string}`;

/** One of the built-in sample screens, a file in the media library, or nothing: a title card. */
export type Picture = { sample: number } | { media: string } | null;

export type Shot = {
  id: string;
  /** After a split: which part of the one shot this was, 0 to 1. Its backdrop goes on from there, and its way in keeps its pace. */
  part?: readonly [number, number];
  picture: Picture;
  /** The name of the file, for people. */
  name: string;
  text: string;
  /** An untouched sample headline. It is shown in the visitor's language. */
  textKey?: string;
  style: TextStyle;
  place: TextPlace;
  camera: Camera;
  /** Without it, the whole picture is seen at once. */
  page?: Page;
  seconds: number;
  /** How this shot takes over from the one before. Without it, the film's own transition. */
  enter?: Transition;
  /** Without it, the film's own backdrop. */
  backdrop?: Backdrop;
  /** Without it, the film's own frame. A logo with a see-through ground stands free. */
  frame?: Frame;
};

export type Look = {
  backdrop: Backdrop;
  frame: Frame;
  /** How far the ready-made camera moves travel, 0 to 100. */
  energy: number;
  transition: Transition;
  /** Seconds a transition takes. */
  blend: number;
  brand: string;
};

export type Sound = {
  /** A file in the media library, or null for the built-in soundtrack. */
  media: string | null;
  name: string;
  volume: number;
  /** Where in the track the film begins, in seconds. */
  start: number;
  /** Fade out over the last moments of the film. */
  fade: boolean;
};

export type Film = {
  title: string;
  shots: readonly Shot[];
  format: Format;
  look: Look;
  sound: Sound | null;
};

/** The longest headline a shot takes. */
export const longestText = 90;
export const longestBrand = 40;

export const clamp = (value: number, low = 0, high = 1): number => Math.max(low, Math.min(high, value));
export const mix = (from: number, to: number, amount: number): number => from + (to - from) * amount;

/** Three decimals are finer than any frame, and keep sums and files tidy. */
export const tidy = (value: number): number => Math.round(value * 1000) / 1000;

let made = 0;
export function newId(): string {
  made += 1;
  return `${Date.now().toString(36)}${made.toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}
