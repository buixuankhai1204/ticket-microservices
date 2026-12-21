import { type Page } from '@playwright/test';

const BRIGHTEST_POSTER = [
  'var(--color-poster-glow)',
  'var(--color-poster-stripe)',
  'hsl(60 70% 42%)',
]
  .map((colour) => `linear-gradient(${colour}, ${colour})`)
  .join(', ');

export async function brightenPosters(page: Page) {
  await page.evaluate((brightest) => {
    for (const poster of document.querySelectorAll<HTMLElement>(
      '[style*="radial-gradient"]',
    )) {
      poster.style.backgroundImage = brightest;
    }
  }, BRIGHTEST_POSTER);
}

export async function measureContrast(page: Page, selector: string) {
  const element = page.locator(selector);
  const text = await element.evaluate((node: HTMLElement) => {
    node.scrollIntoView({ block: 'center' });
    const rects = [...node.childNodes]
      .filter(
        (child) =>
          child.nodeType === Node.TEXT_NODE && child.textContent?.trim(),
      )
      .flatMap((child) => {
        const range = document.createRange();
        range.selectNodeContents(child);
        return [...range.getClientRects()];
      })
      .map(({ x, y, width, height }) => ({ x, y, width, height }));
    const style = getComputedStyle(node);
    const size = parseFloat(style.fontSize);
    const large =
      size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
    const paint = new OffscreenCanvas(1, 1).getContext('2d')!;
    paint.fillStyle = style.color;
    paint.fillRect(0, 0, 1, 1);
    const [red = 0, green = 0, blue = 0, alpha = 0] = paint.getImageData(
      0,
      0,
      1,
      1,
    ).data;
    const colour = { red, green, blue, alpha };
    const inline = node.style.color;
    node.style.color = 'transparent';
    return { rects, colour, inline, required: large ? 3 : 4.5 };
  });

  const behind: string[] = [];
  for (const clip of text.rects) {
    behind.push((await page.screenshot({ clip })).toString('base64'));
  }
  await element.evaluate((node: HTMLElement, inline) => {
    node.style.color = inline;
  }, text.inline);

  const ratio = await page.evaluate(
    async ({ images, colour: { red, green, blue, alpha } }) => {
      const channel = (value: number) =>
        value <= 10.31
          ? value / 3294.6
          : ((value / 255 + 0.055) / 1.055) ** 2.4;
      const luminance = (r: number, g: number, b: number) =>
        0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
      const opacity = alpha / 255;
      const over = (ink: number, paper: number) =>
        ink * opacity + paper * (1 - opacity);
      let lowest = images.length > 0 ? 21 : 0;
      for (const image of images) {
        const bytes = Uint8Array.from(atob(image), (byte) =>
          byte.charCodeAt(0),
        );
        const bitmap = await createImageBitmap(
          new Blob([bytes], { type: 'image/png' }),
        );
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        const context = canvas.getContext('2d')!;
        context.drawImage(bitmap, 0, 0);
        const { data } = context.getImageData(
          0,
          0,
          bitmap.width,
          bitmap.height,
        );
        for (let at = 0; at < data.length; at += 4) {
          const [r = 0, g = 0, b = 0] = data.subarray(at, at + 3);
          const ink = luminance(over(red, r), over(green, g), over(blue, b));
          const paper = luminance(r, g, b);
          lowest = Math.min(
            lowest,
            (Math.max(ink, paper) + 0.05) / (Math.min(ink, paper) + 0.05),
          );
        }
      }
      return lowest;
    },
    { images: behind, colour: text.colour },
  );

  return { ratio, required: text.required };
}
