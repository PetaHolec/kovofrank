/**
 * Prototyp: obrys dílu změřený z fotky gallery/dvouchody-trapezovy-zavit-levy-d65mm-1.jpg (800 × 600).
 * Jednotky = pixely fotky, osa y = 300. Jediný skutečný rozměr je d 65 mm (= 150 px, ~2,31 px/mm).
 * Výkres i 3D model jsou ilustrační, fotka je skutečný díl.
 */
export const AXIS_Y = 300;
export const PHOTO_W = 800, PHOTO_H = 600;
/** Vzdálenost fotoaparátu odhadnutá z vyboulení čel (perspektiva fotky), v px. */
export const PHOTO_D = 1230;

/**
 * Matice: obrys (x, r). Polohy čel jsou skutečné (ortografické): na fotce se čela kvůli perspektivě
 * vyboulí ven (x_foto = 400 + (x − 400) · D / (D − r)), a to dorovná kamera před prolnutím.
 */
export const NUT: [number, number][] = [
  [71, 0], [71, 108], [75, 112],
  [174, 112], [174, 119],
  [226, 119], [226, 158], [232, 163],
  [400, 163], [405, 158], [405, 117],
  [454, 117], [454, 115],
  [484, 115], [484, 110], [488, 110], [488, 111],
  [616, 111], [620, 107], [620, 0],
];
/** Šroub: velký průměr závitu (d 65 mm) a malý průměr. */
export const SHAFT_R = 75;
export const SHAFT_R_MINOR = 62;
export const SHAFT_X0 = 620;
export const SHAFT_X1 = 860;
export const PITCH_PX = 23.1; // ~10 mm, dvouchodý → stoupání 2 × rozteč
export const LEAD_PX = PITCH_PX * 2;

/** Svislé hrany (viditelné hrany schodů) pro výkres. */
export function edgesX(): number[] {
  const xs = new Set<number>();
  for (let i = 1; i < NUT.length - 1; i++) {
    const [x0] = NUT[i], [x1] = NUT[i + 1];
    if (x0 === x1) xs.add(x0);
  }
  return [...xs];
}

const f = (v: number) => +v.toFixed(2);
/** Horní nebo dolní obrys matice jako cesta SVG. */
export function outlinePath(sign: 1 | -1): string {
  return NUT.map(([x, r], i) => `${i ? 'L' : 'M'}${f(x)} ${f(AXIS_Y - sign * r)}`).join('');
}
/** Plocha řezu horní poloviny (od profilu po velký průměr šroubu). */
export function sectionPath(): string {
  const pts = NUT.filter(([, r]) => r > 0).map(([x, r]) => `L${f(x)} ${f(AXIS_Y - r)}`).join('');
  const x0 = NUT[1][0], x1 = NUT[NUT.length - 2][0];
  return `M${f(x0)} ${f(AXIS_Y - SHAFT_R)}${pts}L${f(x1)} ${f(AXIS_Y - SHAFT_R)}Z`;
}
