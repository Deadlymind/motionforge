// Small helpers for writing binary files.
export type Bytes = Uint8Array<ArrayBuffer>;

export function join(parts: readonly Uint8Array[]): Bytes {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

export const ascii = (text: string): Bytes => Uint8Array.from(text, (letter) => letter.charCodeAt(0));

/** A whole number in this many bytes, most significant first. */
export function big(value: number, size: number): Bytes {
  const out = new Uint8Array(size);
  let left = value;
  for (let at = size - 1; at >= 0; at -= 1) {
    out[at] = left % 256;
    left = Math.floor(left / 256);
  }
  return out;
}

export const u8 = (...values: number[]): Bytes => Uint8Array.from(values);
export const u16 = (value: number): Bytes => big(value, 2);
export const u32 = (value: number): Bytes => big(value, 4);
export const u64 = (value: number): Bytes => big(value, 8);
export const i16 = (value: number): Bytes => u16(value & 0xffff);
export const i32 = (value: number): Bytes => u32(value >>> 0);

/** Many whole numbers of four bytes each. A long film has a hundred thousand of them, too many to hand to a function one by one. */
export function all32(values: readonly number[]): Bytes {
  const out = new Uint8Array(values.length * 4);
  const view = new DataView(out.buffer);
  values.forEach((value, index) => {
    view.setUint32(index * 4, value);
  });
  return out;
}

export function bytesOf(source: AllowSharedBufferSource): Bytes {
  const view = ArrayBuffer.isView(source) ? new Uint8Array(source.buffer, source.byteOffset, source.byteLength) : new Uint8Array(source);
  return Uint8Array.from(view);
}
