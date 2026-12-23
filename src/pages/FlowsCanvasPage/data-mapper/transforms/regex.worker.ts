import type { RegexJob } from './regexInWorker';

// "started" comes first: the time to load this file is not the pattern's.
self.onmessage = ({ data: { pattern, flags, replacement, input } }: MessageEvent<RegexJob>) => {
  self.postMessage({ started: true });
  self.postMessage({ value: input.replace(new RegExp(pattern, flags), replacement) });
};
