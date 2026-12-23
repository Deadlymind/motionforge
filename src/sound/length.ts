// How long an MP3 is, or a bare AAC file. Neither of them says so. A browser
// that is asked guesses it from the first moments, and a quiet beginning makes
// a song seem to last for hours. Here the frames are counted, without decoding.

/** Kilobits a second of an MP3, for its usual sample rates and for the low ones. */
const usual = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const low = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
const rates = [44_100, 48_000, 32_000];
/** Layer 3 of the first version, of the second one, and of what people made of that for even lower sample rates: how much slower they are. */
const layers: Readonly<Record<number, number>> = { 0xfa: 1, 0xf2: 2, 0xe2: 4 };
const aacRates = [96_000, 88_200, 64_000, 48_000, 44_100, 32_000, 24_000, 22_050, 16_000, 12_000, 11_025, 8000, 7350];

/** `kind` is what stays the same in all frames of a file. */
type Frame = { size: number; seconds: number; kind: number };

function frameAt(bytes: Uint8Array, at: number): Frame | null {
  if (bytes[at] !== 0xff || at + 7 > bytes.length) return null;
  const type = bytes[at + 1] & 0xfe;
  const third = bytes[at + 2];
  if (type === 0xf0 || type === 0xf8) {
    const rate = aacRates[(third >> 2) & 15];
    const size = ((bytes[at + 3] & 3) << 11) | (bytes[at + 4] << 3) | (bytes[at + 5] >> 5);
    return rate && size > 7 ? { size, seconds: (((bytes[at + 6] & 3) + 1) * 1024) / rate, kind: type * 256 + (third & 0x3c) } : null;
  }
  const slower = layers[type];
  if (!slower) return null;
  const bits = (slower === 1 ? usual : low)[third >> 4];
  const rate = rates[(third >> 2) & 3] / slower;
  if (!bits || !rate) return null;
  const samples = slower === 1 ? 1152 : 576;
  return { size: Math.floor((samples * bits * 125) / rate) + ((third >> 1) & 1), seconds: samples / rate, kind: type * 256 + (third & 0x0c) };
}

/** The length in seconds, or null for every other kind of file. */
export function countedLength(bytes: Uint8Array): number | null {
  let at = 0;
  // The title, the cover and so on stand in front.
  while (bytes[at] === 0x49 && bytes[at + 1] === 0x44 && bytes[at + 2] === 0x33) at += 10 + bytes.subarray(at + 6, at + 10).reduce((sum, byte) => sum * 128 + (byte & 127), 0) + (bytes[at + 5] & 16 ? 10 : 0);
  let kind: number | undefined;
  for (const end = at + 65_536; kind === undefined; at += 1) {
    if (at >= Math.min(end, bytes.length)) return null;
    // Three frames in a row are no accident.
    const one = frameAt(bytes, at);
    const two = one && frameAt(bytes, at + one.size);
    const three = two && frameAt(bytes, at + one.size + two.size);
    if (one?.kind === two?.kind && two?.kind === three?.kind) kind = three?.kind;
    if (kind !== undefined) break;
  }
  let seconds = 0;
  while (at < bytes.length) {
    const frame = frameAt(bytes, at);
    const fits = frame?.kind === kind;
    if (frame && fits) seconds += frame.seconds;
    at += frame && fits ? frame.size : 1;
  }
  return seconds;
}
