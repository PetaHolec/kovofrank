import data from '../data/catalog.json';

export interface Product {
  slug: string;
  title: string;
  category: string;
  material: string | null;
  photos: string[];
  dims: [number, number][];
}

export interface Category {
  key: string;
  name: string;
  desc: string;
}

export const categories: Category[] = data.categories;
const order = data.categories.map((c) => c.key);
/** Výrobky seřazené podle typu dílu, uvnitř typu v pořadí z původního webu. */
export const products = [...(data.products as Product[])].sort(
  (a, b) => order.indexOf(a.category) - order.indexOf(b.category),
);

/** Filtr materiálu slučuje hliníkové slitiny (AlMgSi, dural) do jedné skupiny. */
export const materialGroups = [
  { key: 'ocel', name: 'Ocel', match: ['ocel'] },
  { key: 'hlinik', name: 'Hliníkové slitiny', match: ['slitina hliníku', 'AlMgSi', 'dural'] },
  { key: 'mosaz', name: 'Mosaz', match: ['mosaz'] },
];

export function materialGroup(material: string | null): string | null {
  if (!material) return null;
  return materialGroups.find((g) => g.match.includes(material))?.key ?? null;
}

export function categoryName(key: string): string {
  return categories.find((c) => c.key === key)?.name ?? key;
}

export function bySlug(slug: string): Product | undefined {
  return products.find((p) => p.slug === slug);
}

export function productPhoto(p: Product, i = 0): string {
  return `products/${p.photos[i]}`;
}
