'use client';

import { useState } from 'react';
import { Database, Info, Loader2, Lock } from 'lucide-react';
import { useCosmOmicsNova } from '@/hooks/useCosmOmicsNova';
import { useUserProfile } from '@/hooks/useUserProfile';
import { SegmentedControl } from '@/components/ui/tabs';
import CosmOmicsAIPanel from './CosmOmicsAIPanel';
import CosmOmicsMessage from './CosmOmicsMessage';
import CosmOmicsNovaView from './CosmOmicsNovaView';
import PhytoPanel from './phyto/PhytoPanel';

interface Props {
  datasetId?: string;
  comparisonName: string;
  /** The tab shown first: the nova, unless the reader came for the phyto add-on. */
  initialTab?: Tab;
}

/** Same rule as every add-on surface: the per-user Skin claims flag, or an admin role. */
export function hasCosmeticsAccess(
  profile: { role?: string; has_cosmetics_module?: boolean } | null | undefined,
): boolean {
  return (
    !!profile &&
    (profile.role === 'ADMIN' || profile.role === 'SCILICIUM_ADMIN' || profile.has_cosmetics_module === true)
  );
}

const Message = CosmOmicsMessage;

type Tab = 'nova' | 'phyto';

const TABS: { value: Tab; label: string }[] = [
  { value: 'nova', label: 'Pathway nova' },
  { value: 'phyto', label: 'Phyto & positioning' },
];

function Spinner() {
  return (
    <div className="flex items-center justify-center py-16 text-muted" aria-label="Loading">
      <Loader2 className="h-6 w-6 animate-spin" />
    </div>
  );
}

/** The pathway nova, then its AI reading. */
function NovaTab({
  datasetId,
  comparisonName,
  nova: { data, isLoading, error },
}: {
  datasetId: string;
  comparisonName: string;
  nova: ReturnType<typeof useCosmOmicsNova>;
}) {
  if (isLoading) return <Spinner />;

  if (error || !data) {
    return (
      <Message icon={<Database className="h-10 w-10" />} title="No CosmOmics results">
        The nova could not be computed for this comparison. Make sure functional enrichment has been run.
      </Message>
    );
  }

  if (data.status === 'no_enrichment') {
    return (
      <Message icon={<Database className="h-10 w-10" />} title="No enrichment results for this comparison">
        No enrichment of the up- or down-regulated genes is stored for it, so there is nothing to map onto the
        claims. Run functional enrichment for this comparison first.
      </Message>
    );
  }

  if (!data.claims.length) {
    const n = data.coverage?.n_terms_significant ?? 0;
    return (
      <Message icon={<Info className="h-10 w-10" />} title="No claim has a significant pathway">
        {n} enriched term{n === 1 ? '' : 's'} at adjusted p &lt; {data.alpha ?? 0.05}, none of them in the claim
        referential for this comparison.
      </Message>
    );
  }

  return (
    <div className="space-y-6">
      <CosmOmicsNovaView
        data={data}
        seed={`${datasetId}|${comparisonName}`}
        filename={`CosmOmics_nova_${comparisonName}`}
      />
      <CosmOmicsAIPanel datasetId={datasetId} comparisonName={comparisonName} alpha={data.alpha} />
    </div>
  );
}

/** CosmOmics module of a comparison: the pathway nova and the phyto & positioning add-on. */
export default function CosmOmicsPanel({ datasetId, comparisonName, initialTab = 'nova' }: Props) {
  const { data: profile, isLoading: profileLoading } = useUserProfile();
  const unlocked = hasCosmeticsAccess(profile);
  // Never fetched without the add-on.
  const nova = useCosmOmicsNova(datasetId, comparisonName, unlocked);
  const [tab, setTab] = useState<Tab>(initialTab);

  if (profileLoading) return <Spinner />;

  if (!unlocked) {
    return (
      <Message icon={<Lock className="h-10 w-10" />} title="CosmOmics is an add-on">
        The CosmOmics pathway nova is part of the Skin claims add-on. Ask your administrator to enable it.
      </Message>
    );
  }

  if (!datasetId) {
    return (
      <Message icon={<Database className="h-10 w-10" />} title="No DEG data">
        CosmOmics needs a DEG dataset with enrichment results for this comparison.
      </Message>
    );
  }

  return (
    <div className="space-y-6">
      <SegmentedControl items={TABS} value={tab} onValueChange={setTab} label="CosmOmics view" />
      {tab === 'nova' ? (
        <NovaTab datasetId={datasetId} comparisonName={comparisonName} nova={nova} />
      ) : (
        <PhytoPanel datasetId={datasetId} comparisonName={comparisonName} />
      )}
    </div>
  );
}
