export interface Poster {
  from: string;
  to: string;
  glowX: number;
  glowY: number;
}

function hash(text: string): number {
  let value = 0x811c9dc5;
  for (const char of text) {
    value = Math.imul(value ^ char.charCodeAt(0), 0x01000193);
  }
  return value >>> 0;
}

export function posterOf(seed: string): Poster {
  const value = hash(seed);
  const hue = value % 360;
  return {
    from: `hsl(${hue} 70% 42%)`,
    to: `hsl(${(hue + 60) % 360} 65% 16%)`,
    glowX: (value >>> 9) % 101,
    glowY: (value >>> 17) % 61,
  };
}
