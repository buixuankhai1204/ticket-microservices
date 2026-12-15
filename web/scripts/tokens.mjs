const palettes = [
  'slate',
  'gray',
  'zinc',
  'neutral',
  'stone',
  'red',
  'orange',
  'amber',
  'yellow',
  'lime',
  'green',
  'emerald',
  'teal',
  'cyan',
  'sky',
  'blue',
  'indigo',
  'violet',
  'purple',
  'fuchsia',
  'pink',
  'rose',
].join('|');

const utilities = [
  'bg',
  'text',
  'border',
  'border-[xytblrse]',
  'ring',
  'outline',
  'divide',
  'from',
  'via',
  'to',
  'fill',
  'stroke',
  'shadow',
  'decoration',
  'accent',
  'caret',
  'placeholder',
].join('|');

const rawColour = new RegExp(
  `(?<![\\w-])(?:${utilities})-(?:(?:${palettes})-\\d{2,3}|white|black)(?![\\w-])`,
  'g',
);

const rawScale = new RegExp(
  [
    '(?:text-(?:xs|sm|base|lg|xl|[2-9]xl))',
    '(?:rounded(?:-(?:[trblse]|tl|tr|bl|br|ss|se|es|ee))?(?:-(?:none|xs|sm|md|lg|xl|2xl|3xl|full))?)',
    '(?:shadow(?:-(?:xs|sm|md|lg|xl|2xl|inner|none))?)',
  ]
    .map((part) => `(?<![\\w-])${part}(?![\\w-])`)
    .join('|'),
  'g',
);

export const scannedFolders = ['shared/ui/'];

function scanned(files) {
  return files.filter(
    (file) =>
      scannedFolders.some((folder) => file.path.startsWith(folder)) &&
      !/\.test\.tsx?$/.test(file.path),
  );
}

function findMatches(files, pattern, kind) {
  return scanned(files).flatMap((file) =>
    file.source
      .split('\n')
      .flatMap((line, index) =>
        [...line.matchAll(pattern)].map(
          (match) => `${file.path}:${index + 1}: raw ${kind} ${match[0]}`,
        ),
      ),
  );
}

export function findRawColours(files) {
  return findMatches(files, rawColour, 'colour');
}

export function findRawScale(files) {
  return findMatches(files, rawScale, 'size, radius or shadow');
}

export function findTokenViolations(files) {
  return [...findRawColours(files), ...findRawScale(files)];
}

function channel(value) {
  const unit = value / 255;
  return unit <= 0.03928 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4;
}

export function luminance(hex) {
  const [red, green, blue] = [1, 3, 5].map((start) =>
    parseInt(hex.slice(start, start + 2), 16),
  );
  return (
    0.2126 * channel(red) + 0.7152 * channel(green) + 0.0722 * channel(blue)
  );
}

export function contrast(first, second) {
  const [high, low] = [luminance(first), luminance(second)].sort(
    (a, b) => b - a,
  );
  return (high + 0.05) / (low + 0.05);
}

export function readColourTokens(css) {
  const raw = new Map(
    [...css.matchAll(/--color-([\w-]+):\s*([^;]+);/g)].map((match) => [
      match[1],
      match[2].trim(),
    ]),
  );
  const resolve = (name) => {
    const value = raw.get(name);
    const alias = value?.match(/^var\(--color-([\w-]+)\)$/);
    return alias ? resolve(alias[1]) : value;
  };
  return new Map([...raw.keys()].map((name) => [name, resolve(name)]));
}
