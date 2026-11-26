import StudyPage from '@/components/study/StudyPage';

/** L'étude : une page, à la place des onglets du projet et de la page d'analyse. */
export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <StudyPage projectId={id} />;
}
