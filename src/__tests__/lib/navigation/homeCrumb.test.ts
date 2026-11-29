/**
 * Aucune page ne déclare plus de miette vers `/projects` : la racine est « Home », vers `/dashboard`.
 *
 * `/projects` redirige vers l'accueil depuis le lot 5. Une page qui déclarait encore
 * `{ label: 'Projects', href: '/projects' }` aurait ramené chaque clic de retour par une
 * redirection, sous un mot qui ne nomme plus rien. La table de routes (`breadcrumbs.ts`) a son
 * test ; ceci couvre les pages qui déclarent leur propre piste (`crumbs={…}`, `useSetBreadcrumb`),
 * qui sont une dizaine et dont une seule oubliée suffirait. On lit les sources : une page qu'on
 * ne rend dans aucun test serait sinon passée.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const SOURCES = readdirSync('src', { recursive: true, encoding: 'utf8' })
  .map((f) => join('src', f))
  .filter((f) => /\.tsx?$/.test(f) && !f.includes('__tests__'));

/** Une miette en littéral d'objet : `{ label: '…', href: '/projects' }` (`'` ou `"`). */
const CRUMB_TO_PROJECTS = /href:\s*['"]\/(?:projects|comparisons)['"]/;
const HOME_CRUMB = /\{\s*label:\s*'Home',\s*href:\s*'\/dashboard'\s*\}/;

describe('la racine du fil d’Ariane', () => {
  it('temoin positif : le balayage lit bien les pages qui declarent une piste', () => {
    expect(SOURCES).toContain(join('src', 'components', 'study', 'StudyPage.tsx'));
    expect(SOURCES.length).toBeGreaterThan(300);
  });

  it('n’est declaree vers /projects ni /comparisons par aucune source', () => {
    const offenders = SOURCES.filter((f) => CRUMB_TO_PROJECTS.test(readFileSync(f, 'utf8')));
    expect(offenders).toEqual([]);
  });

  it.each([
    ['src/components/study/StudyPage.tsx'],
    ['src/components/study/ComparePage.tsx'],
    ['src/components/reading/ReadingHeader.tsx'],
    ['src/components/new-analysis/NewAnalysisPage.tsx'],
  ])('%s la declare « Home », vers /dashboard', (file) => {
    expect(readFileSync(file, 'utf8')).toMatch(HOME_CRUMB);
  });
});
