// Guards that the dashboard tour's anchor keys are the ones the home page and the top bar render,
// so steps never point at missing targets. The home page wraps its studies, loaded or not, in
// `home-studies`; the top bar carries `search`, `new-analysis` and `help-button`.
import { TOURS } from '@/lib/tours/registry';

describe('dashboard tour anchors', () => {
  it('references only the keys we render in HomePage/TopNav', () => {
    const rendered = new Set(['search', 'new-analysis', 'home-studies', 'help-button']);
    for (const step of TOURS.dashboard.steps) {
      if (typeof step.element === 'string') {
        const key = step.element.replace(/^\[data-tour="|"\]$/g, '');
        expect(rendered.has(key)).toBe(true);
      }
    }
  });

  it('cites each of them once', () => {
    const keys = TOURS.dashboard.steps
      .map((step) => (typeof step.element === 'string' ? step.element : null))
      .filter((element): element is string => element !== null);
    expect(keys).toEqual([
      '[data-tour="search"]',
      '[data-tour="new-analysis"]',
      '[data-tour="home-studies"]',
      '[data-tour="help-button"]',
    ]);
  });
});
