function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function handleColor(handleType: string | readonly string[]): string {
  const key = Array.isArray(handleType)
    ? [...handleType].sort().join('|')
    : (handleType as string);
  const hue = fnv1a(key) % 360;
  return `hsl(${hue}, 65%, 55%)`;
}
