'use client';

import { AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { usePhytoAddon } from '@/hooks/usePhytoAddon';
import { FIGURE_A_CAPTION } from './PhytoPanel';
import ProximityMap from './ProximityMap';
import { formatQ } from './phytoFormat';

interface Props {
  datasetId?: string;
  comparisonName: string;
  /** The CosmOmics add-on is unlocked: without it nothing is asked of the server. */
  enabled: boolean;
  /** Opens the full Phyto & positioning view. */
  onOpen: () => void;
}

/**
 * The phyto add-on on the reading page, under the nova: what the signature resembles (Figure A),
 * the closest natural actives, the review flag, and what still blocks the dossier export. Shown
 * only for a comparison the pipeline delivered an add-on for; everything else (Figure B, the
 * expected vs observed table, the decisions) is in the full view `onOpen` opens.
 */
export default function PhytoPreview({ datasetId, comparisonName, enabled, onOpen }: Props) {
  const { data } = usePhytoAddon(datasetId, comparisonName, enabled);
  if (!data || !data.configured || !data.shown?.payload) return null;

  const { shown } = data;
  const positioning = shown.payload!.section_positioning;
  const flag = positioning.review_flag;
  const natural = positioning.top_natural_actives_mimic.slice(0, 3);
  const stem = (data.contrast.short_label || data.contrast.label || comparisonName).replace(/[^\w.-]+/g, '_');

  return (
    <section aria-labelledby="phyto-preview-title" className="space-y-3 rounded-card border border-border p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 id="phyto-preview-title" className="text-title font-medium text-primary">
            Phyto &amp; positioning — closest reference perturbations
          </h3>
          {natural.length > 0 && (
            <p className="text-body-sm text-secondary">
              Closest natural actives:{' '}
              {natural.map((r, i) => (
                <span key={r.reference}>
                  {i > 0 && ', '}
                  {r.reference} (q {formatQ(r.q)})
                </span>
              ))}
              .
            </p>
          )}
        </div>
        <Button variant="outline" size="sm" onClick={onOpen}>
          Open phyto &amp; positioning
        </Button>
      </div>

      {flag && (
        <p role="note" className="flex items-start gap-2 text-body-sm text-danger-ink">
          <AlertTriangle className="mt-1 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Flag for review: the signature resembles {flag.references.join(', ')}. {flag.suggested_action}
          </span>
        </p>
      )}

      <ProximityMap url={shown.proximity_url} filename={`${stem}_proximity_map`} />
      <p className="text-caption text-muted">{FIGURE_A_CAPTION}</p>

      {data.export_blockers.length > 0 && (
        <div className="text-caption text-secondary">
          <p className="font-medium">Dossier export blocked until:</p>
          <ul className="list-disc pl-5">
            {data.export_blockers.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
