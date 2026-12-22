// What one frame costs, taken from the moments at which an encoder put out a
// few of them.

export const mean = (list: readonly number[]): number => (list.length ? list.reduce((sum, value) => sum + value, 0) / list.length : 0);

/** Milliseconds for a frame that stands for itself, and for one that only tells what has changed. */
export function paceOf(started: number, moments: readonly number[], samples: readonly { key: boolean }[]): { key: number; other: number } {
  const last = moments.at(-1) ?? started;
  const all = (last - started) / Math.max(1, moments.length);
  // The first frame waits for the encoder to wake up. A long film pays for that only once.
  const steady = last - (moments[0] ?? started);
  // Some encoders hand out everything at the end. Then only the whole time says something.
  if (moments.length < 4 || steady < (last - started) / 2) return { key: all, other: all };
  const gaps = moments.slice(1).map((moment, index) => ({ key: samples[index + 1].key, gap: moment - moments[index] }));
  const cost = (key: boolean): number => mean(gaps.filter((one) => one.key === key).map(({ gap }) => gap));
  const other = cost(false);
  return { key: Math.max(cost(true), other), other };
}
