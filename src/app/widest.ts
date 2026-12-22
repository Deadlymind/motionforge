// A guess at how much room the large type needs. It is the same on the server
// and in the browser and does not wait for a font.

/** Between these letters, a line may end anywhere. */
const single = /[\s\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}]+/u;

/** The width of a letter in times its size. */
function widthOf(letter: string): number {
  if (/\p{M}/u.test(letter)) return 0;
  if (/[ijltfrIìíîïıłіїг1\p{P}]/u.test(letter)) return 0.3;
  if (/[mwшщжюмыф]/iu.test(letter)) return 0.7;
  return /[\p{sc=Latin}\p{sc=Cyrillic}\d]/u.test(letter) ? 0.48 : 0.72;
}

/** At least the width of the longest word of a text, in times the size of its letters. */
export function widest(text: string): number {
  const words = text.split(single).map((word) => [...word].reduce((sum, letter) => sum + widthOf(letter), 0));
  // One word in a hundred is up to a tenth wider than the guess.
  return Math.round(Math.max(1, ...words) * 110) / 100;
}
