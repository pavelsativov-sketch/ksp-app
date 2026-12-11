/** Без персональных данных: email, длинные числа (телефоны, ИИН) и токены в пути вырезаются. */
export function scrubClientError(text: string): string {
  return text
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, "[email]")
    .replace(/\+?\d[\d\s()-]{8,}\d/g, "[number]")
    .slice(0, 500);
}

export function scrubPath(path: string): string {
  const pathname = path.split(/[?#]/)[0] ?? "/";
  // Длинные сегменты — id и секретные токены (/my/<token>): в мониторинг не уходят.
  return pathname
    .split("/")
    .map((segment) => (segment.length >= 16 && /^[\w-]+$/.test(segment) ? ":id" : segment))
    .join("/")
    .slice(0, 200);
}

