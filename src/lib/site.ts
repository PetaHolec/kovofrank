/** Ověřené údaje o firmě: zdroj docs/fakta.md */
export const firm = {
  name: 'Kovovýroba Frank',
  legal: 'Jiří Frank',
  street: 'Černovická 619/13',
  zip: '617 00',
  city: 'Brno',
  district: 'Komárov',
  phone: '602 536 359',
  phoneHref: 'tel:+420602536359',
  email: 'info@kovofrank.cz',
  ico: '16322665',
  dic: 'CZ5407241829',
  hours: 'Po–Pá 7:00–14:00',
};

/** Cesta s ohledem na `base` (GitHub Pages běží pod /kovofrank). Na kovofrank.cz je base „/“. */
const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');
export const u = (p: string) => BASE + p;
/** Odstraní base z cesty stránky, např. pro porovnání s navigací. */
export const stripBase = (p: string) => (BASE && p.startsWith(BASE) ? p.slice(BASE.length) || '/' : p);
/** Náhledová verze (GitHub Pages): bez PHP backendu, neindexuje se. */
export const preview = import.meta.env.PUBLIC_PREVIEW === '1';

export const nav = [
  { href: '/sluzby', label: 'Služby' },
  { href: '/produkty', label: 'Výrobky' },
  { href: '/vybaveni', label: 'Stroje' },
  { href: '/fotogalerie', label: 'Z výroby' },
  { href: '/o-firme', label: 'O firmě' },
  { href: '/kontakt', label: 'Kontakt' },
];
