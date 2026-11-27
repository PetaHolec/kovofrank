/** SVG alternativa soustružení: řez osou, nůž odebírá materiál podle posunu stránky. */
import { profileAt, sectionPath, threadPhi, helixPhase, toolAt, stageOf, STAGE_AT, type Profile } from './turning-model';
import { SceneUI } from './ui';
import type { SvgScene } from './shared';

const S = 3, OX = 40 * S, OY = 210;

export function create(section: HTMLElement): SvgScene {
  const svg = section.querySelector<SVGSVGElement>('[data-turning-svg]')!;
  const part = svg.querySelector<SVGPathElement>('[data-t-part]')!;
  const tool = svg.querySelector<SVGGElement>('[data-t-tool]')!;
  const rough = svg.querySelector<SVGGElement>('[data-t-rough]')!;
  const thread = svg.querySelector<SVGGElement>('[data-t-thread]')!;
  const dim = svg.querySelector<SVGGElement>('[data-t-dim]')!;
  const ui = new SceneUI(section);
  const c = helixPhase(0);
  let prof: Profile | undefined;
  return {
    update(p) {
      prof = profileAt(p, prof);
      part.setAttribute('d', sectionPath(prof, threadPhi(p) ?? 0, c, S, OX, OY));
      const t = toolAt(p);
      tool.setAttribute('transform', `translate(${(OX + t.x * S).toFixed(1)} ${(OY + t.r * S).toFixed(1)})`);
      const th = t.threadTool > 0.5;
      rough.style.display = th ? 'none' : '';
      thread.style.display = th ? '' : 'none';
      dim.style.opacity = p >= STAGE_AT[2] ? '1' : '0';
      ui.step(stageOf(p));
      ui.read(t.label);
    },
  };
}
