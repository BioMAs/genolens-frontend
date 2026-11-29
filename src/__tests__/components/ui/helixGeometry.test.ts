/**
 * L'helice de donnees : la geometrie que l'etat vide dessine, calculee sans DOM.
 *
 * Teste sans DOM, parce que c'est la que vivent les erreurs qui ne se voient
 * pas a l'oeil : une paire « up » dessinee du mauvais cote, un barreau qui
 * sort de la largeur utile, un brin qui n'a pas de face arriere.
 */
import { computeFrame, layoutFor } from '@/components/ui/helixGeometry';

describe('computeFrame', () => {
  const layout = layoutFor(600, 200, 12);

  it('places the two ends of every rung symmetrically about the axis', () => {
    const frame = computeFrame(layout, 0.7, []);
    for (const r of frame.rungs) {
      expect(r.yA + r.yB).toBeCloseTo(layout.height, 6);
    }
  });

  it('splits each rung at its up share, measured from strand A', () => {
    const pairs = Array.from({ length: 12 }, () => ({ up: 3, down: 1 }));
    const frame = computeFrame(layout, 1.1, pairs);
    for (const r of frame.rungs) {
      expect(r.ySplit).toBeCloseTo(r.yA + (r.yB - r.yA) * 0.75, 6);
    }
  });

  it('splits an empty pair evenly rather than dividing by zero', () => {
    const frame = computeFrame(layout, 0.4, Array.from({ length: 12 }, () => ({ up: 0, down: 0 })));
    for (const r of frame.rungs) {
      expect(Number.isFinite(r.ySplit)).toBe(true);
      expect(r.ySplit).toBeCloseTo((r.yA + r.yB) / 2, 6);
    }
  });

  it('keeps every rung inside the usable width', () => {
    const frame = computeFrame(layout, 0, []);
    expect(frame.rungs[0].x).toBeGreaterThan(layout.padX);
    expect(frame.rungs[frame.rungs.length - 1].x).toBeLessThan(layout.width - layout.padX);
  });

  it('splits each strand into a front and a back trace', () => {
    const frame = computeFrame(layout, 0.3, []);
    for (const s of [frame.strandA, frame.strandB]) {
      expect(s.front).toMatch(/^M/);
      expect(s.back).toMatch(/^M/);
    }
  });
});
