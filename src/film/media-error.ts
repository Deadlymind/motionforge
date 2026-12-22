// A problem with a file that can be explained to people. The message is an
// English text that is translated when it is shown; other errors may carry
// anything, so they get a general text instead.
export class MediaError extends Error {}

export const explain = (error: unknown, otherwise = "The browser could not process that file."): string => (error instanceof MediaError ? error.message : otherwise);
