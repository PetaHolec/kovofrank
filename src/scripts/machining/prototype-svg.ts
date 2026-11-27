/** Výkres prototypu: postupné kreslení čar (stroke-dashoffset) a prolnutí do skutečné fotky. */
import { SceneUI } from './ui';
import type { SvgScene } from './shared';

const clamp = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const span = (t: number, a: number, b: number) => clamp((t - a) / (b - a));

export interface Drawing {
  /** t = 0..1 průběh kreslení */
  draw(t: number): void;
  svg: SVGSVGElement;
}

export function drawing(section: HTMLElement): Drawing {
  const svg = section.querySelector<SVGSVGElement>('[data-pr-dwg]')!;
  const g = (n: string) => svg.querySelector<SVGElement>(`[data-g="${n}"]`)!;
  const outline = [...g('outline').querySelectorAll<SVGPathElement>('.dr')];
  const dims = [...g('dims').querySelectorAll<SVGPathElement>('.dr')];
  const hatch = g('hatch'), arrows = g('arrows'), label = g('label'), title = g('title'), frame = g('frame');
  const axClip = svg.querySelector<SVGRectElement>('[data-pr-axclip]')!;
  return {
    svg,
    draw(t) {
      frame.style.opacity = String(span(t, 0, 0.1) * 0.5);
      axClip.setAttribute('width', String(800 * span(t, 0.02, 0.3)));
      outline.forEach((el, i) => {
        const a = 0.04 + i * 0.035;
        el.style.strokeDashoffset = String(1 - span(t, a, a + 0.32));
      });
      hatch.style.opacity = String(span(t, 0.42, 0.6));
      dims.forEach((el, i) => {
        const a = 0.55 + i * 0.07;
        el.style.strokeDashoffset = String(1 - span(t, a, a + 0.2));
      });
      arrows.style.opacity = String(span(t, 0.72, 0.86));
      label.style.opacity = String(span(t, 0.8, 0.92));
      title.style.opacity = String(span(t, 0.86, 1));
    },
  };
}

/** Normální tok (mobil, bez WebGL): výkres se nakreslí a prolne do fotky. */
export function create(section: HTMLElement): SvgScene {
  const d = drawing(section);
  const photo = section.querySelector<HTMLElement>('[data-pr-photo]')!;
  const tag = section.querySelector<HTMLElement>('[data-pr-tag]')!;
  const ui = new SceneUI(section);
  return {
    update(p) {
      d.draw(span(p, 0, 0.5));
      const ph = span(p, 0.62, 0.86);
      photo.style.opacity = String(ph);
      d.svg.style.opacity = String(1 - ph * 0.85);
      tag.textContent = ph > 0.5 ? 'skutečný výrobek' : 'ilustrační';
      ui.step(p < 0.42 ? 0 : p < 0.62 ? 1 : 2);
    },
  };
}
