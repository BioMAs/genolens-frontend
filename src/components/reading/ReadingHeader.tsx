'use client';

/**
 * L'identité de la comparaison lue, et ce qu'on peut en faire d'emblée.
 *
 * Quatre éléments, pas un de plus :
 *   - le titre, qui est le nom de la comparaison (le seul `h1` de la page) ;
 *   - une phrase qui dit CE QUI est comparé — les deux conditions et leurs effectifs, la strate où
 *     la comparaison est faite et ce que le modèle corrige quand le plan a plusieurs facteurs ;
 *   - la pastille des seuils, qui dit à quelles valeurs tout ce qui suit est compté et ouvre le
 *     dialogue qui les change ;
 *   - le rapport, seule action marquée : c'est ce que l'on emporte de cette page. À côté, un
 *     bouton discret « Report layout » ouvre l'éditeur de mise en page (la vue agrandie
 *     `report`), que l'ancien onglet « Report » montait ; les deux suivent le même verrou.
 *
 * Ce qui n'y est plus, par rapport à `ComparisonHeader` : le bouton « AI Assistant » (la lecture
 * IA est un chapitre de la page) et le menu « Reprocess DEG », rangé dans le volet « Method and
 * quality » de l'étude — un recalcul rare et long n'a pas sa place à côté de l'action d'arrivée.
 * Le fil d'Ariane ramène toujours à l'étude, même quand la comparaison est lue dans une analyse :
 * la page d'analyse redirige vers elle depuis le lot 4.
 * Les trois métadonnées (projet, date, calcul en cours) tombent aussi : le fil d'Ariane dit déjà
 * le projet, et la page n'attend plus de statistiques pour s'afficher.
 */

import { useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import type { Project, SelfServiceAnalysis } from '@/types';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
import ComparisonReportButton from '@/components/ComparisonReportButton';
import ThresholdsDialog from '@/components/reading/ThresholdsDialog';
import { useThresholds } from '@/contexts/ComparisonSelectionContext';
import { countingRule, ruleText, type AnalysisThresholds } from '@/utils/volcano';
import type { ModuleAccess } from '@/hooks/useModuleAccess';

export interface ReadingConditions {
  a: string;
  na: number;
  b: string;
  nb: number;
  /** Les valeurs que les deux côtés partagent (« T6 ») : une comparaison multi-facteurs la dit. */
  stratum?: string | null;
  /** « adjusted for donor » : ce que le modèle corrige, quand il corrige quelque chose. */
  adjusted?: string | null;
}

/**
 * « KO (3 samples) against WT (3) », puis « , at T6 » quand les deux côtés partagent des valeurs,
 * puis « · adjusted for donor » quand le modèle corrige quelque chose. Sans strate ni ajustement,
 * c'est la phrase d'une comparaison à un facteur, mot pour mot.
 */
function conditionsSentence({ a, na, b, nb, stratum, adjusted }: ReadingConditions): string {
  return [
    `${a} (${na} samples) against ${b} (${nb})`,
    stratum ? `, at ${stratum}` : '',
    adjusted ? ` · ${adjusted}` : '',
  ].join('');
}

interface Props {
  projectId: string;
  project: Project;
  /** Saved run settings; absent for imported DEG tables and older unlinked results. */
  analysis?: SelfServiceAnalysis | null;
  /** Le nom de la comparaison tel que l'URL le porte : le titre et le dernier maillon du fil. */
  decodedName: string;
  /** Les deux conditions et leurs effectifs ; `null` tant qu'on ne les connaît pas (pas de phrase). */
  conditions: ReadingConditions | null;
  access: ModuleAccess;
  /** Le jeu DEG de la comparaison ; `null` tant qu'il n'est pas résolu (pas de rapport). */
  degDatasetId: string | null;
  /**
   * La clé de la comparaison telle que le serveur la stocke, quand elle diffère de l'URL (un lien
   * qui porte le nom d'affichage du jeu, « DEG Analysis — KO vs WT », plutôt que « KO_vs_WT »).
   * C'est elle que le rapport demande : avec le nom de l'URL il chercherait une clé qui n'existe pas.
   */
  actualComparisonName?: string;
  /** Ouvre l'éditeur de mise en page du rapport (la vue agrandie `report`). */
  onOpenReportLayout: () => void;
  /**
   * Les seuils propres de l'analyse (`analysisThresholdsOf`), auxquels les comptes de la page sont
   * pris : la pastille dit la règle qu'ils appliquent (`countingRule`), pas seulement le réglage.
   */
  analysisThresholds?: AnalysisThresholds | null;
}

export default function ReadingHeader({
  projectId,
  project,
  analysis,
  decodedName,
  conditions,
  access,
  degDatasetId,
  actualComparisonName,
  onOpenReportLayout,
  analysisThresholds = null,
}: Props) {
  const rule = countingRule(useThresholds(), analysisThresholds);
  const [thresholdsOpen, setThresholdsOpen] = useState(false);

  // Le verrou du rapport est celui de l'ancien en-tête : sa mise en page se personnalise avec le
  // module « report ». Tant que le profil n'est pas arrivé `access.report` est faux, donc le
  // bouton n'apparaît pas pour disparaître ensuite.
  const showReport = degDatasetId !== null && access.report;

  return (
    <>
      <PageHeader
        title={decodedName}
        titleVariant="name"
        crumbs={[
          { label: 'Home', href: '/dashboard' },
          { label: project.name, href: `/projects/${projectId}` },
          { label: decodedName },
        ]}
        description={conditions ? conditionsSentence(conditions) : undefined}
        meta={
          <Button
            variant="outline"
            size="sm"
            aria-haspopup="dialog"
            onClick={() => setThresholdsOpen(true)}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden />
            {`Thresholds: ${ruleText(rule)}`}
          </Button>
        }
        actions={[
          ...(access.report
            ? [
                {
                  node: (
                    <Button variant="ghost" size="sm" aria-haspopup="dialog" onClick={onOpenReportLayout}>
                      Report layout
                    </Button>
                  ),
                },
              ]
            : []),
          ...(showReport
            ? [
                {
                  node: (
                    <ComparisonReportButton
                      datasetId={degDatasetId}
                      comparisonName={actualComparisonName ?? decodedName}
                    />
                  ),
                },
              ]
            : []),
        ]}
      />
      {analysis && (
        <details className="mt-3 rounded-control border border-line bg-surface px-4 py-2">
          <summary className="cursor-pointer text-caption font-medium text-secondary">
            Analysis method and settings
          </summary>
          <dl className="mt-3 grid gap-x-6 gap-y-2 border-t border-line pt-3 sm:grid-cols-2">
            <Setting label="Differential expression method" value={analysis.params?.de_method} />
            <Setting label="Design setting" value={analysis.params?.design} />
            <Setting
              label="FDR threshold"
              value={analysis.params?.fdr == null ? undefined : `< ${analysis.params.fdr}`}
            />
            <Setting
              label="Minimum absolute log2 fold change"
              value={analysis.params?.min_log2fc == null ? undefined : `> ${analysis.params.min_log2fc}`}
            />
            <Setting
              label="Minimum reads per sample"
              value={analysis.params?.min_reads == null ? undefined : Number(analysis.params.min_reads).toLocaleString()}
            />
            <Setting
              label="Minimum detected genes per sample"
              value={analysis.params?.min_genes == null ? undefined : Number(analysis.params.min_genes).toLocaleString()}
            />
          </dl>
        </details>
      )}
      <ThresholdsDialog open={thresholdsOpen} onClose={() => setThresholdsOpen(false)} />
    </>
  );
}

function Setting({ label, value }: { label: string; value: unknown }) {
  const text = value == null || value === '' ? 'Not recorded' : String(value);
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-caption text-muted">{label}</dt>
      <dd className="font-mono text-caption font-semibold text-primary">{text}</dd>
    </div>
  );
}
