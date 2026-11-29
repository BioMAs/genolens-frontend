import {
  buildPlotlyLayout,
  mergePlotlyLayout,
  withDemoImageExport,
} from '@/utils/plotlyLayout';
import type { Config, ModeBarButton } from 'plotly.js';
import type { ChartTheme } from '@/utils/chartTheme';
import { getPalette } from '@/utils/chartPalettes';

/**
 * La fabrique de mise en page Plotly.
 *
 * Testée en fonction pure, et pas au rendu : Plotly dessine en canvas/WebGL, et
 * jsdom n'a ni l'un ni l'autre. C'est exactement le raisonnement déjà écrit
 * dans le test de `cytoscapeAdapters`, et c'est pourquoi toute décision de
 * couleur est poussée dans une fonction qui prend un thème explicite. Une
 * faute de token est invisible sur un canvas ; elle est bruyante dans un diff.
 */
const THEME: ChartTheme = {
  ink: '#INK', inkMuted: '#MUTED', inkSubtle: '#SUBTLE',
  grid: '#GRID', axis: '#AXIS',
  surface: '#SURF', surfaceRaised: '#RAISED', hover: '#HOVER',
  accent: '#ACCENT', accentSoft: '#ACCENTSOFT',
  up: '#UP', down: '#DOWN', ns: '#NS', zero: '#ZERO',
  fontFamily: 'TestFont',
};

describe('buildPlotlyLayout', () => {
  it('impose la police du produit', () => {
    // Aucun des huit composants ne fixait `font.family` : Plotly dessinait donc
    // en Open Sans, une police absente du reste de l'application.
    const l = buildPlotlyLayout(THEME);
    expect((l.font as Record<string, unknown>).family).toBe('TestFont');
  });

  it('rend le fond transparent plutôt que blanc', () => {
    const l = buildPlotlyLayout(THEME);
    expect(l.paper_bgcolor).toBe('rgba(0,0,0,0)');
    expect(l.plot_bgcolor).toBe('rgba(0,0,0,0)');
  });

  it('déclare une palette catégorielle et un survol thémés', () => {
    const l = buildPlotlyLayout(THEME);
    expect(Array.isArray(l.colorway)).toBe(true);
    expect((l.hoverlabel as Record<string, unknown>).bgcolor).toBe('#RAISED');
  });

  it('la palette catégorielle par défaut suit le mode clair / sombre du thème', () => {
    // Elle etait figee sur la palette CLAIRE : une trace sans couleur propre sortait en tons de
    // fond blanc sur un panneau sombre.
    const light = buildPlotlyLayout({ ...THEME, mode: 'light' }).colorway;
    const dark = buildPlotlyLayout({ ...THEME, mode: 'dark' }).colorway;
    expect(light).toEqual(getPalette('standard', 'light').categorical);
    expect(dark).toEqual(getPalette('standard', 'dark').categorical);
    expect(dark).not.toEqual(light);
  });

  it('sans mode connu, retombe sur la palette claire', () => {
    expect(buildPlotlyLayout(THEME).colorway).toEqual(getPalette('standard', 'light').categorical);
  });

  it("fusionne un axe en profondeur plutôt que de l'écraser", () => {
    // Un simple étalement perdrait gridcolor et tickfont — la classe de défaut
    // que cette fabrique existe pour supprimer.
    const l = buildPlotlyLayout(THEME, { xaxis: { title: { text: 'log2FC' } } });
    const x = l.xaxis as Record<string, unknown>;
    expect(x.title).toEqual({ text: 'log2FC' });
    expect(x.gridcolor).toBe('#GRID');
    expect(x.automargin).toBe(true);
  });
});

describe('mergePlotlyLayout — mise en page arbitraire', () => {
  /**
   * L'ancienne chat/PlotlyFigure (retirée) faisait `{...défauts, ...layout}` :
   * la spec entrante écrasait TOUT. Sans conséquence tant qu'il n'y avait pas de
   * défauts de thème ; fatale dès que cette fabrique serait branchée.
   */
  const HOSTILE = {
    paper_bgcolor: 'white',
    plot_bgcolor: '#ffffff',
    font: { family: 'Comic Sans MS', color: '#000000' },
    colorway: ['#ff0000'],
    hoverlabel: { bgcolor: 'white' },
    xaxis: { gridcolor: '#000000', title: { text: 'garde-moi' } },
    title: { text: 'garde-moi aussi' },
    barmode: 'stack',
    height: 480,
  };

  it('écarte le fond, la police et la palette envoyés par l’appelant', () => {
    const l = mergePlotlyLayout(THEME, HOSTILE);
    expect(l.paper_bgcolor).toBe('rgba(0,0,0,0)');
    expect(l.plot_bgcolor).toBe('rgba(0,0,0,0)');
    expect((l.font as Record<string, unknown>).family).toBe('TestFont');
    expect(l.colorway).not.toEqual(['#ff0000']);
    expect((l.hoverlabel as Record<string, unknown>).bgcolor).toBe('#RAISED');
  });

  it('écarte aussi une couleur de grille imposée sur un axe', () => {
    const l = mergePlotlyLayout(THEME, HOSTILE);
    expect((l.xaxis as Record<string, unknown>).gridcolor).toBe('#GRID');
  });

  it('conserve ce qui relève de la sémantique du graphique', () => {
    const l = mergePlotlyLayout(THEME, HOSTILE);
    expect(l.title).toEqual({ text: 'garde-moi aussi' });
    expect(l.barmode).toBe('stack');
    expect((l.xaxis as Record<string, unknown>).title).toEqual({ text: 'garde-moi' });
  });

  it('conserve ce qui relève de la présentation', () => {
    const l = mergePlotlyLayout(THEME, HOSTILE);
    expect(l.height).toBe(480);
  });

  it('résiste à une clé inconnue émise par une version future de l’agent', () => {
    // La chrome est réappliquée EN DERNIER, inconditionnellement : c'est ce
    // détail d'ordre qui rend la garantie durable plutôt que ponctuelle.
    const l = mergePlotlyLayout(THEME, { ...HOSTILE, template: { layout: { paper_bgcolor: 'white' } } });
    expect(l.paper_bgcolor).toBe('rgba(0,0,0,0)');
    expect(l.template).toBeUndefined();
  });

  it('accepte une mise en page vide', () => {
    expect(() => mergePlotlyLayout(THEME)).not.toThrow();
    expect(mergePlotlyLayout(THEME).paper_bgcolor).toBe('rgba(0,0,0,0)');
  });
});

describe('fonds des SOUS-GRAPHIQUES', () => {
  /**
   * `paper_bgcolor` ne couvre pas tout. Plotly dessine le polaire, la scene 3D,
   * le ternaire et la carte dans leur propre conteneur, avec leur propre fond —
   * BLANC par defaut.
   *
   * Le radar d'enrichissement rendait donc un disque blanc de 200px au milieu
   * d'un panneau sombre, et rien ne le signalait : les tests n'assertaient que
   * `paper_bgcolor` / `plot_bgcolor`, et la garde statique ne cherche qu'un
   * `'white'` ECRIT — or personne ne l'ecrit, c'est le defaut de la
   * bibliotheque. Il a fallu regarder les pixels pour le voir.
   */
  it('rend le fond polaire transparent', () => {
    const l = buildPlotlyLayout(THEME, { polar: { radialaxis: { range: [0, 5] } } });
    expect((l.polar as Record<string, unknown>).bgcolor).toBe('rgba(0,0,0,0)');
  });

  it('conserve ce que l’appelant met dans le polaire', () => {
    // Le radar passe `polar: { radialaxis: { range } }` : une fusion d'un seul
    // niveau remplacerait tout l'objet `polar` et emporterait le fond avec lui.
    const l = buildPlotlyLayout(THEME, { polar: { radialaxis: { range: [0, 5] } } });
    const radial = (l.polar as Record<string, unknown>).radialaxis as Record<string, unknown>;
    expect(radial.range).toEqual([0, 5]);
    expect(radial.gridcolor).toBe('#GRID');
  });

  it('eteint les parois de la scene 3D', () => {
    // En 3D le fond est porte par CHAQUE axe, pas par la scene.
    const l = buildPlotlyLayout(THEME, { scene: { xaxis: { title: { text: 'PC1' } } } });
    const scene = l.scene as Record<string, Record<string, unknown>>;
    for (const axis of ['xaxis', 'yaxis', 'zaxis']) {
      expect(scene[axis].showbackground).toBe(false);
      expect(scene[axis].backgroundcolor).toBe('rgba(0,0,0,0)');
    }
    expect(scene.xaxis.title).toEqual({ text: 'PC1' });
  });

  it('couvre aussi le ternaire et la carte', () => {
    const l = buildPlotlyLayout(THEME, { ternary: {}, geo: {} });
    expect((l.ternary as Record<string, unknown>).bgcolor).toBe('rgba(0,0,0,0)');
    expect((l.geo as Record<string, unknown>).bgcolor).toBe('rgba(0,0,0,0)');
  });

  it("n'invente pas de sous-graphique absent", () => {
    // Ajouter `polar` a une mise en page qui n'en a pas creerait un
    // sous-graphique vide et decalerait tout le reste.
    const l = buildPlotlyLayout(THEME);
    expect(l.polar).toBeUndefined();
    expect(l.scene).toBeUndefined();
  });

  it('applique la chrome aussi sur le chemin de l’agent', () => {
    const l = mergePlotlyLayout(THEME, { polar: { radialaxis: { range: [0, 3] } } });
    expect((l.polar as Record<string, unknown>)?.bgcolor).toBe('rgba(0,0,0,0)');
  });
});

describe('withDemoImageExport — export image d’un compte demo', () => {
  /**
   * Le bouton natif `toImage` telecharge sans point d'accroche : pour un compte
   * demo il est remplace par un bouton maison qui filigrane le PNG. Le rendu
   * canvas passe par `Plotly.toImage`, que jsdom ne peut pas executer ; ce qui
   * se verifie ici est la configuration produite.
   */
  const base: Partial<Config> = {
    displayModeBar: true,
    displaylogo: false,
    responsive: true,
    modeBarButtonsToRemove: ['select2d', 'lasso2d'],
    toImageButtonOptions: { format: 'png', filename: 'volcano_A_vs_B', height: 600, width: 900, scale: 2 },
  };

  it('rend la configuration INCHANGEE hors compte demo — meme reference', () => {
    expect(withDemoImageExport(base, false, 'volcano')).toBe(base);
  });

  it('retire le bouton natif et conserve les retraits de l’appelant', () => {
    const config = withDemoImageExport(base, true, 'volcano');
    expect(config.modeBarButtonsToRemove).toEqual(['select2d', 'lasso2d', 'toImage']);
  });

  it('ajoute un bouton maison qui garde l’icone appareil photo', () => {
    const config = withDemoImageExport(base, true, 'volcano');
    const buttons = config.modeBarButtonsToAdd as ModeBarButton[];
    expect(buttons).toHaveLength(1);
    expect(buttons[0].name).toBe('demoToImage');
    expect(typeof buttons[0].click).toBe('function');
    expect(buttons[0].icon).toEqual(expect.objectContaining({ width: 1000, height: 1000 }));
  });

  it('ne modifie pas la configuration recue', () => {
    const before = JSON.stringify(base);
    withDemoImageExport(base, true, 'volcano');
    expect(JSON.stringify(base)).toBe(before);
  });

  it('s’applique aussi a une configuration vide', () => {
    const config = withDemoImageExport({}, true, 'radar');
    expect(config.modeBarButtonsToRemove).toEqual(['toImage']);
    expect(config.modeBarButtonsToAdd).toHaveLength(1);
  });
});
