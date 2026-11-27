import type { ImageMetadata } from 'astro';

const all = import.meta.glob<{ default: ImageMetadata }>('/src/assets/**/*.{jpg,png}', { eager: true });

/** Vrátí metadata obrázku podle cesty relativní k src/assets, např. "products/ozubena-kola.jpg". */
export function asset(path: string): ImageMetadata {
  const mod = all[`/src/assets/${path}`];
  if (!mod) throw new Error(`Chybí obrázek: ${path}`);
  return mod.default;
}

/** Šířky pro srcset: nikdy nad původní velikost fotky. */
export function widthsFor(meta: ImageMetadata, candidates = [320, 480, 640, 800, 1000]): number[] {
  const list = candidates.filter((w) => w < meta.width);
  return [...list, meta.width];
}
