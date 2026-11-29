import { redirect } from 'next/navigation';
import { legacyProjectRedirect, type LegacyQuery } from '@/lib/navigation/legacyProjectRoutes';
import { newAnalysisHref } from '@/lib/navigation/newAnalysisRoute';

/**
 * Former entry point of a multi-method launcher that posted to an endpoint the
 * backend never had. The new analysis now lives on one page, `/new`; this route
 * stays only so old links and bookmarks land there too, with the study
 * pre-selected. The target comes from the table of legacy routes.
 */
export default async function NewAnalysisPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<LegacyQuery>;
}) {
  const { id } = await params;
  const query = await searchParams;
  redirect(legacyProjectRedirect(`/projects/${id}/analyses/new`, query) ?? newAnalysisHref(id));
}
