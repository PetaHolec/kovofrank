/** Kroky a odečty ve scéně (HTML, ne canvas). Sdílí je 3D i SVG režim. */
export class SceneUI {
  private steps: HTMLElement[];
  private readout: HTMLElement | null;
  private cur = -1;
  private lastText = '';
  constructor(private section: HTMLElement) {
    this.steps = [...section.querySelectorAll<HTMLElement>('[data-step]')];
    this.readout = section.querySelector('[data-readout]');
  }
  step(i: number) {
    if (i === this.cur) return;
    this.cur = i;
    this.steps.forEach((el, k) => {
      el.classList.toggle('is-on', k === i);
      el.classList.toggle('is-done', k < i);
      if (k === i) el.setAttribute('aria-current', 'step');
      else el.removeAttribute('aria-current');
    });
    this.section.dataset.step = String(i);
  }
  read(text: string) {
    if (!this.readout || text === this.lastText) return;
    this.lastText = text;
    this.readout.textContent = text;
  }
}
