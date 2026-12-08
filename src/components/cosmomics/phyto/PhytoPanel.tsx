'use client';

import { AlertCircle, AlertTriangle, Database, Leaf, Loader2, Lock, RotateCw } from 'lucide-react';
import type { PhytoComputeRequest, PhytoConfigured, PhytoResultSummary } from '@/types/phyto';
import {
  httpStatusOf,
  isComputing,
  useAutoStartPhyto,
  useComputePhyto,
  usePhytoAddon,
  usePhytoResultStatus,
  useRecordPhytoReviewDecision,
  useValidatePhytoOrganisms,
} from '@/hooks/usePhytoAddon';
import { Button } from '@/components/ui/button';
import { apiErrorMessage } from '@/utils/plan';
import CosmOmicsMessage from '../CosmOmicsMessage';
import ClaimsMap from './ClaimsMap';
import ClosestActives, { displayName } from './ClosestActives';
import ExpectedObservedTable from './ExpectedObservedTable';
import OrganismsField from './OrganismsField';
import { PhytoDownloads, PhytoTraceability } from './PhytoFiles';
import ProximityMap from './ProximityMap';
import RegulatoryBox from './RegulatoryBox';
import ReviewFlagBanner from './ReviewFlagBanner';

interface Props {
  datasetId: string;
  comparisonName: string;
}

export const COMPUTING_TEXT = 'Computing… about 10 s';
export const NOT_CONFIGURED_TEXT = 'This comparison has no fold-changes the phyto add-on can read.';
export const NOT_INSTALLED_TEXT =
  'The reference signature database is not installed on this server: the add-on cannot be recomputed.';
export const FIGURE_A_CAPTION =
  'Reference signatures come mostly from cell lines at pharmacological doses: proximity suggests a shared mechanism, it does not demonstrate one.';
export const NO_ORGANISMS_TEXT =
  "Add the organisms of the ingredient's INCI to check whether their known compounds' effects show up in your data.";
export const MAPS_NOTE =
  'Figure B places the ingredient among reference perturbations; it does not score it. The official OmicSkin score remains the one in the dossier.';

function computeErrorText(err: unknown): string {
  if (httpStatusOf(err) === 503) return NOT_INSTALLED_TEXT;
  return apiErrorMessage(err) ?? 'The recomputation could not be started.';
}

function fileStem(comparisonName: string): string {
  return `phyto_${comparisonName.replace(/[^A-Za-z0-9._-]+/g, '_')}`;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h3 className="text-body font-semibold text-primary">{title}</h3>
      {children}
    </section>
  );
}

function ComputingStatus() {
  return (
    <p role="status" className="flex items-center gap-2 text-body-sm text-secondary">
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
      {COMPUTING_TEXT}
    </p>
  );
}

function FailedBanner({ result, onRetry, retrying }: { result: PhytoResultSummary; onRetry: () => void; retrying: boolean }) {
  return (
    <div role="alert" className="flex flex-wrap items-start gap-3 rounded-card border border-danger/25 bg-danger-soft p-3 text-body-sm text-danger">
      <AlertCircle className="mt-1 h-4 w-4 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">The computation failed.</p>
        {result.error && <p className="break-words">{result.error}</p>}
      </div>
      <Button type="button" size="sm" variant="outline" onClick={onRetry} disabled={retrying}>
        <RotateCw className="h-3.5 w-3.5" aria-hidden />
        Retry
      </Button>
    </div>
  );
}

function Configured({
  state,
  datasetId,
  comparisonName,
}: {
  state: PhytoConfigured;
  datasetId: string;
  comparisonName: string;
}) {
  const live = usePhytoResultStatus(datasetId, comparisonName, state.current);
  const compute = useComputePhyto(datasetId, comparisonName);
  const validate = useValidatePhytoOrganisms(datasetId, comparisonName);
  const decide = useRecordPhytoReviewDecision(datasetId, comparisonName);

  const { contrast, shown } = state;
  const computing = isComputing(live) || compute.isPending;
  const canRecompute = state.data_installed && !computing;
  const failed = live?.status === 'failed' ? live : null;

  // The parameters in force: the request being sent, else the result being shown or computed.
  const params = (compute.isPending ? compute.variables : undefined) ?? live?.params ?? shown?.params ?? null;
  const claimX = params?.claim_x ?? contrast.claim_x;
  const claimY = params?.claim_y ?? contrast.claim_y;
  const organisms = params?.organisms ?? contrast.organisms;
  const nTop = params?.n_top ?? contrast.n_top;

  const run = (request: Partial<PhytoComputeRequest>) =>
    compute.mutate({ organisms, claim_x: claimX, claim_y: claimY, n_top: nTop, ...request });

  const payload = shown?.payload;
  const stem = fileStem(comparisonName);
  const label = contrast.short_label || contrast.label;
  // A pipeline delivery feeds the dossier: its organisms and flag wait for a person's decision.
  const delivered = contrast.source !== 'genolens';

  return (
    <div className="space-y-6" data-phyto-panel>
      <div className="space-y-1">
        <p className="text-caption text-secondary">
          <span className="font-semibold text-primary">{contrast.label}</span>
          {contrast.cell_model ? ` · ${contrast.cell_model}` : ''}
        </p>
        {computing && <ComputingStatus />}
      </div>

      {!state.data_installed && (
        <p className="rounded-card border border-line bg-surface-2 p-3 text-body-sm text-secondary">
          {NOT_INSTALLED_TEXT}
        </p>
      )}

      {failed && <FailedBanner result={failed} onRetry={() => run({})} retrying={!canRecompute} />}
      {compute.error ? (
        <p role="alert" className="text-body-sm text-danger">
          {computeErrorText(compute.error)}
        </p>
      ) : null}

      {!shown || !payload ? (
        computing ? null : (
          <CosmOmicsMessage icon={<Leaf className="h-10 w-10" />} title="No result yet">
            Nothing has been computed for these parameters.{' '}
            {state.data_installed && (
              <button type="button" className="font-semibold text-accent-ink hover:underline" onClick={() => run({})}>
                Compute now
              </button>
            )}
          </CosmOmicsMessage>
        )
      ) : (
        <>
          <div className="relative space-y-8" aria-busy={computing}>
            {computing && (
              <div className="absolute inset-0 z-10 flex items-start justify-center rounded-card bg-surface/70 pt-24 backdrop-blur-[1px]">
                <div className="rounded-card border border-line bg-surface px-4 py-3 shadow-sm">
                  <ComputingStatus />
                </div>
              </div>
            )}
            <ClosestActives positioning={payload.section_positioning} label={label} limit={10} />
            {payload.section_positioning.review_flag &&
              (delivered ? (
                <ReviewFlagBanner
                  key={contrast.review_flag_decision ?? ''}
                  flag={payload.section_positioning.review_flag}
                  decision={contrast.review_flag_decision}
                  decidedAt={contrast.review_flag_decided_at}
                  canDecide={state.can_decide}
                  onRecord={(decision) => decide.mutate(decision)}
                  recording={decide.isPending}
                  recordError={decide.error}
                />
              ) : (
                <p role="note" className="flex items-start gap-2 text-body-sm text-danger-ink">
                  <AlertTriangle className="mt-1 h-4 w-4 shrink-0" aria-hidden />
                  <span>
                    The signature also resembles{' '}
                    {payload.section_positioning.review_flag.references.map(displayName).join(', ')}.{' '}
                    {payload.section_positioning.review_flag.suggested_action}
                  </span>
                </p>
              ))}
            <Section title="Figure A — Proximity to reference perturbations">
              <ProximityMap url={shown.proximity_url} filename={`${stem}_proximity_map`} />
              <p className="text-caption text-muted">{FIGURE_A_CAPTION}</p>
            </Section>
            <Section title="Figure B — Claims map">
              <ClaimsMap
                url={shown.claims_map_url}
                label={label}
                filename={`${stem}_claims_map`}
                claims={state.claims}
                claimX={claimX}
                claimY={claimY}
                selectorsDisabled={!canRecompute}
                onClaimsChange={(x, y) => run({ claim_x: x, claim_y: y })}
              />
            </Section>
            <p className="rounded-card border border-line bg-surface-2 p-3 text-body-sm text-secondary" data-testid="phyto-maps-note">
              {MAPS_NOTE}
            </p>
          </div>

          <Section title="What the ingredient's organisms predicted">
            {organisms.length === 0 && (
              <p className="text-body-sm text-secondary">{NO_ORGANISMS_TEXT}</p>
            )}
            <OrganismsField
              key={contrast.organisms.join('\n')}
              contrast={contrast}
              canDecide={state.can_decide}
              validationRequired={delivered}
              canRecompute={canRecompute}
              onRecompute={(list) => run({ organisms: list })}
              recomputing={compute.isPending}
              onValidate={() => validate.mutate()}
              validating={validate.isPending}
              validateError={validate.error}
            />
            {organisms.length > 0 && <ExpectedObservedTable section={payload.section_expected_vs_observed} />}
          </Section>

          {organisms.length > 0 && <RegulatoryBox section={payload.section_regulatory} />}

          <PhytoDownloads shown={shown} stem={stem} />
          <PhytoTraceability shown={shown} meta={payload.meta} />

          {delivered && state.export_blockers.length > 0 && (
            <div className="rounded-card border border-warning/30 bg-warning-soft p-3 text-caption text-warning">
              <p className="font-semibold">Before the OmicSkin dossier can be exported:</p>
              <ul className="list-disc pl-5">
                {state.export_blockers.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** Phyto & positioning tab of the CosmOmics module. */
export default function PhytoPanel({ datasetId, comparisonName }: Props) {
  const { data, isLoading, error, refetch } = usePhytoAddon(datasetId, comparisonName, true);
  const start = useAutoStartPhyto(datasetId, comparisonName, data);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-16 text-muted" aria-label="Loading">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    );
  }

  if (error || !data) {
    const status = httpStatusOf(error);
    if (status === 403) {
      return (
        <CosmOmicsMessage icon={<Lock className="h-10 w-10" />} title="CosmOmics is an add-on">
          The phyto & positioning add-on is part of the CosmOmics add-on. Ask your administrator to enable it.
        </CosmOmicsMessage>
      );
    }
    if (status === 503) {
      return (
        <CosmOmicsMessage icon={<Database className="h-10 w-10" />} title="Reference data not installed">
          {NOT_INSTALLED_TEXT}
        </CosmOmicsMessage>
      );
    }
    return (
      <CosmOmicsMessage icon={<AlertCircle className="h-10 w-10" />} title="The phyto add-on could not be loaded">
        {apiErrorMessage(error) ?? 'Please try again.'}{' '}
        <button type="button" className="font-semibold text-accent-ink hover:underline" onClick={() => refetch()}>
          Retry
        </button>
      </CosmOmicsMessage>
    );
  }

  if (!data.configured && data.can_start && !start.isError) {
    return (
      <div className="py-16">
        <ComputingStatus />
      </div>
    );
  }

  if (!data.configured) {
    if (start.isError) {
      return (
        <CosmOmicsMessage icon={<AlertCircle className="h-10 w-10" />} title="The phyto add-on could not start">
          {computeErrorText(start.error)}
        </CosmOmicsMessage>
      );
    }
    return (
      <CosmOmicsMessage icon={<Leaf className="h-10 w-10" />} title="No phyto add-on">
        {NOT_CONFIGURED_TEXT}
      </CosmOmicsMessage>
    );
  }

  return <Configured state={data} datasetId={datasetId} comparisonName={comparisonName} />;
}
