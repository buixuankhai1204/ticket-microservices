export function firstLoadScripts(html) {
  const tags = html.match(/<(script|link)\b[^>]*>/g) ?? [];
  return tags.flatMap((tag) => {
    const script = tag.startsWith('<script');
    if (!script && !tag.includes('rel="modulepreload"')) {
      return [];
    }
    const found = tag.match(
      script ? /\ssrc="([^"]+\.js)"/ : /\shref="([^"]+\.js)"/,
    );
    return found ? [found[1]] : [];
  });
}
