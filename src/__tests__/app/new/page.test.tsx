/**
 * `/new` : la nouvelle analyse sur une page. L'adresse peut pré-choisir l'étude (`?project=`) ;
 * `?rerun=` arrive des anciens liens « Re-run » mais n'est pas lu (l'assistant ne le lisait pas).
 */
import NewRoute from '@/app/new/page';
import NewAnalysisPage from '@/components/new-analysis/NewAnalysisPage';

describe('/new', () => {
  it('rend la nouvelle analyse avec l’étude de ?project=', async () => {
    const page = await NewRoute({ searchParams: Promise.resolve({ project: 'p1', rerun: 'a1' }) });
    expect(page.type).toBe(NewAnalysisPage);
    expect(page.props).toEqual({ projectId: 'p1' });
  });

  it('sans étude, ou avec une valeur vide, n’en pré-choisit aucune', async () => {
    expect((await NewRoute({ searchParams: Promise.resolve({}) })).props).toEqual({
      projectId: undefined,
    });
    expect((await NewRoute({ searchParams: Promise.resolve({ project: '' }) })).props).toEqual({
      projectId: undefined,
    });
  });

  it('repart d’un formulaire vierge quand l’étude de l’adresse change', async () => {
    const first = await NewRoute({ searchParams: Promise.resolve({ project: 'p1' }) });
    const second = await NewRoute({ searchParams: Promise.resolve({ project: 'p2' }) });
    const none = await NewRoute({ searchParams: Promise.resolve({}) });
    expect(new Set([first.key, second.key, none.key]).size).toBe(3);
  });

  it('une étude répétée : la première', async () => {
    const page = await NewRoute({ searchParams: Promise.resolve({ project: ['p1', 'p2'] }) });
    expect(page.props).toEqual({ projectId: 'p1' });
  });
});
