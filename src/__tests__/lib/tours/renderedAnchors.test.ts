/**
 * Chaque ancre que le registre des visites cite existe dans un composant RENDU.
 *
 * driver.js cherche sa cible par `querySelector`. Une ancre qui n'est dans aucun
 * composant monte ne leve aucune erreur : l'etape s'affiche, flottante, au
 * milieu de la page, a parler d'un element qui n'existe pas. C'est ce qui est
 * arrive aux onglets du projet et a la liste des analyses quand l'etude les a
 * remplaces (lot 4), puis aux destinations de la barre du haut (lot 5).
 *
 * « Rendu » ne veut pas dire « ecrit dans un fichier » : un composant que plus
 * aucune route n'importe porte encore son `data-tour`, et un simple `grep` le
 * croirait present. On part donc des routes (`src/app`) et on suit les imports ;
 * l'ancre doit etre dans un fichier ATTEIGNABLE.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { TOURS } from '@/lib/tours/registry';

const SOURCES: string[] = readdirSync('src', { recursive: true, encoding: 'utf8' })
  .map((f) => join('src', f))
  .filter((f) => /\.tsx?$/.test(f) && !f.includes('__tests__'));

const stripComments = (src: string): string =>
  src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

const code = new Map(SOURCES.map((f) => [f, stripComments(readFileSync(f, 'utf8'))]));

function resolveImport(from: string, specifier: string): string | null {
  let base: string;
  if (specifier.startsWith('@/')) base = join('src', specifier.slice(2));
  else if (specifier.startsWith('.')) base = join(dirname(from), specifier);
  else return null;
  const candidates = [`${base}.tsx`, `${base}.ts`, join(base, 'index.tsx'), join(base, 'index.ts')];
  return candidates.find((c) => existsSync(c)) ?? null;
}

/** `import … from '…'`, `import '…'` et `import('…')` (composants charges a la demande). */
const IMPORT = /(?:\bfrom|\bimport)\s*\(?\s*['"]([^'"]+)['"]/g;

/** Les fichiers que Next peut servir : tout ce qui est dans `src/app` est une racine. */
function reachableFromRoutes(): Set<string> {
  const seen = new Set<string>();
  const queue = SOURCES.filter((f) => f.startsWith(join('src', 'app') + '/'));
  while (queue.length > 0) {
    const file = queue.pop() as string;
    if (seen.has(file)) continue;
    seen.add(file);
    for (const [, specifier] of (code.get(file) ?? '').matchAll(IMPORT)) {
      const target = resolveImport(file, specifier);
      if (target && !seen.has(target)) queue.push(target);
    }
  }
  return seen;
}

const REACHABLE = reachableFromRoutes();

/** Les fichiers atteignables qui posent `data-tour="<key>"` (attribut JSX ou donnee d'un menu). */
function renderersOf(key: string): string[] {
  const attribute = new RegExp(`data-tour['"]?\\s*[=:]\\s*['"]${key}['"]`);
  return [...REACHABLE].filter((f) => attribute.test(code.get(f) ?? ''));
}

const anchorKeys = (): string[] => {
  const keys = new Set<string>();
  for (const tour of Object.values(TOURS)) {
    for (const step of tour.steps) {
      if (typeof step.element !== 'string') continue;
      const key = step.element.match(/^\[data-tour="([a-z-]+)"\]$/)?.[1];
      if (key) keys.add(key);
    }
  }
  return [...keys];
};

describe('le registre des visites ne cite que des ancres rendues', () => {
  it('temoin positif : le parcours des imports atteint la barre du haut et la page d’etude', () => {
    expect(REACHABLE.has('src/components/shell/TopNav.tsx')).toBe(true);
    expect(REACHABLE.has('src/components/study/StudyPage.tsx')).toBe(true);
    // Un fichier present que plus aucune route n'importe n'est pas rendu.
    expect(SOURCES).toContain('src/utils/__mocks__/api.ts');
    expect(REACHABLE.has('src/utils/__mocks__/api.ts')).toBe(false);
    expect(SOURCES.length).toBeGreaterThan(300);
  });

  it('cite au moins une ancre par visite (sinon la boucle ne verifierait rien)', () => {
    expect(anchorKeys().length).toBeGreaterThanOrEqual(5);
  });

  it.each(anchorKeys())('l’ancre « %s » est posee par un composant atteignable', (key) => {
    expect(renderersOf(key)).not.toEqual([]);
  });

  it('ne cite plus les destinations retirees de la barre du haut', () => {
    expect(anchorKeys()).not.toContain('nav-workspace');
    expect(SOURCES.filter((f) => /data-tour['"]?\s*[=:]\s*['"]nav-workspace['"]/.test(code.get(f) ?? ''))).toEqual([]);
  });
});
