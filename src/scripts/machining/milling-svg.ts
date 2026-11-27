/** SVG alternativa frézování: půdorys, fréza čistí kapsu po skutečné dráze, pak vrták. */
import { planPolyline, toolAt, stageOf, CUTTER_R, DRILL_R, HOLES, PATH } from './milling-model';
import { SceneUI } from './ui';
import type { SvgScene } from './shared';

const S = 4, CX = 300, CZ = 230;

export function create(section: HTMLElement): SvgScene {
  const svg = section.querySelector<SVGSVGElement>('[data-milling-svg]')!;
  const swept = svg.querySelector<SVGPathElement>('[data-m-swept]')!;
  const tool = svg.querySelector<SVGGElement>('[data-m-tool]')!;
  const toolC = svg.querySelector<SVGCircleElement>('[data-m-toolc]')!;
  const rot = svg.querySelector<SVGGElement>('[data-m-rot]')!;
  const holes = [...svg.querySelectorAll<SVGCircleElement>('[data-m-hole]')];
  const ui = new SceneUI(section);
  const pl = planPolyline();
  // postup, kdy vrták dojede na dno každé díry
  const drillEnds = PATH.filter((q) => q.tool === 1 && q.cut).map((q) => q.p);
  const holeDone = HOLES.map((_, i) => drillEnds[i] ?? 1);
  return {
    update(p) {
      const t = toolAt(p);
      let d = '';
      let first = true;
      for (let i = 0; i < pl.length; i++) {
        const q = pl[i];
        if (q.p > p) {
          if (i === t.i && q.cut && q.tool === 0 && !first) d += `L${(CX + t.x * S).toFixed(1)} ${(CZ + t.z * S).toFixed(1)}`;
          break;
        }
        if (q.tool !== 0 || !q.cut) continue;
        d += `${first ? 'M' : 'L'}${(CX + q.x * S).toFixed(1)} ${(CZ + q.z * S).toFixed(1)}`;
        first = false;
      }
      swept.setAttribute('d', d || 'M0 0');
      tool.setAttribute('transform', `translate(${(CX + t.x * S).toFixed(1)} ${(CZ + t.z * S).toFixed(1)})`);
      toolC.setAttribute('r', String((t.tool ? DRILL_R : CUTTER_R) * S));
      rot.style.display = t.tool ? 'none' : '';
      rot.setAttribute('transform', `rotate(${(p * 360 * 14).toFixed(1)})`);
      tool.style.opacity = t.y > 30 ? '0.3' : '1';
      holes.forEach((h, i) => (h.style.opacity = p >= holeDone[i] - 0.005 ? '1' : '0'));
      ui.step(stageOf(p));
      ui.read(t.label);
    },
  };
}
