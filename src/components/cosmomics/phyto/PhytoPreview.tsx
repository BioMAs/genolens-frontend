'use client';

import { useState } from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { isComputing, useAutoStartPhyto, usePhytoAddon, usePhytoResultStatus } from '@/hooks/usePhytoAddon';
import ClosestActives, { displayName } from './ClosestActives';
import { FIGURE_A_CAPTION } from './PhytoPanel';
import ProximityMap from './ProximityMap';

interface Props {
  datasetId?: string;
  comparisonName: string;
  /** The CosmOmics add-on is unlocked: without it nothing is asked of the server. */
  enabled: boolean;
  /** Opens the full Phyto & positioning view. */
  onOpen: () => void;
}

export const FINDING_TEXT = 'Finding the closest natural actives… about 10 s';

/**
 * The phyto add-on on the reading page, under the nova: which natural actives act most like the
 * tested ingredient (or against it). A comparison without a pipeline delivery is computed from
 * its own DE table the first time it is shown, with nothing to validate. The map, the claims,
 * the organisms and the dossier decisions are in the full view `onOpen` opens.
 */
export default function PhytoPreview({ datasetId, comparisonName, enabled, onOpen }: Props) {
  const { data } = usePhytoAddon(datasetId, comparisonName, enabled);
  const start = useAutoStartPhyto(datasetId, comparisonName, data);
  const current = data?.configured ? data.current : null;
  const live = usePhytoResultStatus(datasetId, comparisonName, current);
  const [showMap, setShowMap] = useState(false);

  if (!data) return null;
  const shown = data.configured ? data.shown : null;
  const payload = shown?.payload;
  const finding = start.isPending || (!payload && isComputing(live));

  if (!payload) {
    if (finding) {
      return (
        <section className="rounded-card border border-border p-4">
          <p role="status" className="flex items-center gap-2 text-body-sm text-secondary">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            {FINDING_TEXT}
          </p>
        </section>
      );
    }
    if (live?.status === 'failed' || start.isError) {
      return (
        <section className="rounded-card border border-border p-4">
          <p role="alert" className="text-body-sm text-secondary">
            The closest natural actives could not be computed for this comparison.
          </p>
        </section>
      );
    }
    return null;
  }

  const contrast = data.configured ? data.contrast : null;
  const label = contrast?.short_label || contrast?.label || comparisonName;
  const flag = payload.section_positioning.review_flag;
  const stem = label.replace(/[^\w.-]+/g, '_');

  return (
    <section aria-label="Phyto & positioning" className="space-y-4 rounded-card border border-border p-4">
      <ClosestActives positioning={payload.section_positioning} label={label} compact />

      {flag && (
        <p role="note" className="flex items-start gap-2 text-body-sm text-danger-ink">
          <AlertTriangle className="mt-1 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            The signature also resembles {flag.references.map(displayName).join(', ')}: check the tested lot for
            endotoxin or microbial contamination before reading inflammatory claims.
          </span>
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" onClick={() => setShowMap((v) => !v)} aria-expanded={showMap}>
          {showMap ? 'Hide the map' : 'Show the proximity map'}
        </Button>
        <Button variant="ghost" size="sm" onClick={onOpen}>
          Claims, organisms and details
        </Button>
      </div>

      {showMap && shown?.proximity_url && (
        <div className="space-y-2">
          <ProximityMap url={shown.proximity_url} filename={`${stem}_proximity_map`} />
          <p className="text-caption text-muted">{FIGURE_A_CAPTION}</p>
        </div>
      )}
    </section>
  );
}
