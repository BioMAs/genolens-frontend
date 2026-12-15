'use client';

import { useId } from 'react';
import { ExternalLink, FlaskConical, Loader2 } from 'lucide-react';
import type { PhytoActiveCard, PhytoActiveClaim, PhytoCompound } from '@/types/phyto';
import { Dialog } from '@/components/ui/dialog';
import { usePhytoActive, useStructureImage } from '@/hooks/usePhytoAddon';
import { CLASS_NATURAL, DISC_FILL, classColor, formatQ } from './phytoFormat';

interface Props {
  /** The result's `status_url`: the card is asked of the result that listed the reference. */
  resultUrl: string | undefined;
  /** The reference clicked; null when the card is closed. */
  reference: string | null;
  /** Its name as the list shows it. */
  title: string;
  onClose: () => void;
}

/** LOTUS cites DOIs; Duke cites books and years (« Duke, 1992 »), which are not links. */
export function isDoi(ref: string): boolean {
  return /^10\.\d{4,9}\/\S+$/.test(ref.trim());
}

/** The bar of a claim the reference works against: the same grey as the opposite-effect list. */
const OPPOSED_COLOR = '#7C8CA3';

export const NOT_IN_GRAPH_TEXT =
  'This reference is not a compound of the phyto referential: no structure, effects or plants to show.';

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h4 className="text-body-sm font-semibold text-primary">{title}</h4>
      {children}
    </section>
  );
}

function Structure({ compound }: { compound: PhytoCompound }) {
  const { src, isLoading } = useStructureImage(compound.structure_url);
  return (
    // A PubChem drawing is black on white: it keeps its white ground in both themes, as a figure.
    <div
      className="flex h-48 w-48 shrink-0 items-center justify-center rounded-card border border-line"
      style={{ background: DISC_FILL }}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- an object URL, not a static asset
        <img src={src} alt={`2D structure of ${compound.name}`} className="max-h-full max-w-full" />
      ) : isLoading ? (
        <Loader2 className="h-5 w-5 animate-spin text-muted" aria-label="Loading the structure" />
      ) : (
        <span className="flex flex-col items-center gap-1 text-caption text-muted">
          <FlaskConical className="h-6 w-6" aria-hidden />
          No structure
        </span>
      )}
    </div>
  );
}

function Identity({ compound }: { compound: PhytoCompound }) {
  const chemClass = [compound.chemical_class, compound.chemical_superclass].filter(Boolean).join(' · ');
  return (
    <div className="min-w-0 space-y-2 text-body-sm">
      {chemClass && <p className="text-secondary">{chemClass}</p>}
      {compound.skin_categories.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="Skin categories">
          {compound.skin_categories.map((c) => (
            <li key={c} className="rounded-pill border border-line px-2 py-1 text-caption text-primary">
              {c}
            </li>
          ))}
        </ul>
      )}
      <p className="flex flex-wrap gap-x-3 gap-y-1 text-caption">
        {compound.pubchem_cid && (
          <a
            href={`https://pubchem.ncbi.nlm.nih.gov/compound/${compound.pubchem_cid}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-accent-ink hover:underline"
          >
            PubChem {compound.pubchem_cid}
            <ExternalLink className="h-3 w-3" aria-hidden />
          </a>
        )}
        {compound.chembl_ids.slice(0, 2).map((id) => (
          <a
            key={id}
            href={`https://www.ebi.ac.uk/chembl/compound_report_card/${id}/`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-accent-ink hover:underline"
          >
            {id}
            <ExternalLink className="h-3 w-3" aria-hidden />
          </a>
        ))}
      </p>
      {compound.occurrence_flag && (
        <p className="rounded-card border border-warning/30 bg-warning-soft px-3 py-2 text-caption text-warning">
          {compound.occurrence_flag}
        </p>
      )}
    </div>
  );
}

export const NO_CLAIMS_TEXT =
  'The claims of this reference were not computed for this result: recompute it to fill them in.';

/** How unusual a claim score is among the reference signatures, in words. */
export function rankText(rank: number | null): string | null {
  if (rank === null) return null;
  const top = Math.round((1 - rank) * 100);
  if (top <= 1) return 'Top 1% of references';
  if (top <= 25) return `Top ${top}% of references`;
  const bottom = Math.round(rank * 100);
  if (bottom <= 1) return 'Bottom 1% of references';
  if (bottom <= 25) return `Bottom ${bottom}% of references`;
  return 'Mid-range among references';
}

/** Whether the tested ingredient moves the same claim the same way. */
export function ingredientText(claim: PhytoActiveClaim): string | null {
  const theirs = claim.ingredient_score;
  if (theirs === null || theirs === 0) return null;
  const same = theirs > 0 === claim.supports;
  return same
    ? `your ingredient ${claim.supports ? 'supports' : 'works against'} it too`
    : `your ingredient does the opposite`;
}

function ClaimRow({ claim, max }: { claim: PhytoActiveClaim; max: number }) {
  const rank = rankText(claim.rank);
  const ingredient = ingredientText(claim);
  return (
    <li className="space-y-1">
      <p className="text-body-sm font-medium text-primary">{claim.claim}</p>
      <div className="h-1.5 rounded-pill bg-surface-2" aria-hidden>
        <div
          className="h-full rounded-pill"
          style={{
            width: `${max > 0 ? Math.max(6, (Math.abs(claim.score) / max) * 100) : 0}%`,
            background: claim.supports ? classColor(CLASS_NATURAL) : OPPOSED_COLOR,
          }}
        />
      </div>
      <p className="text-caption text-muted">
        {[rank, ingredient].filter(Boolean).join(' · ') || 'Measured on its own signature'}
      </p>
    </li>
  );
}

function ClaimSide({
  title,
  hint,
  claims,
  max,
  emptyText,
}: {
  title: string;
  hint: string;
  claims: PhytoActiveClaim[];
  max: number;
  emptyText: string;
}) {
  const headingId = useId();
  return (
    <div className="space-y-3 rounded-card border border-line bg-surface p-4">
      <div>
        <h5 id={headingId} className="text-body-sm font-semibold text-primary">
          {title}
        </h5>
        <p className="text-caption text-muted">{hint}</p>
      </div>
      {claims.length === 0 ? (
        <p className="text-body-sm text-secondary">{emptyText}</p>
      ) : (
        <ul aria-labelledby={headingId} className="space-y-3">
          {claims.map((c) => (
            <ClaimRow key={c.claim} claim={c} max={max} />
          ))}
        </ul>
      )}
    </div>
  );
}

export const NO_SUPPORTED_CLAIM_TEXT = 'No claim its signature moves in favour.';
export const NO_OPPOSED_CLAIM_TEXT = 'No claim its signature works against.';

/** The claims a reference supports and those it works against, side by side: a single ranked list
 * buries the supported ones, because a reference is often strongest against a claim. */
function Claims({ claims }: { claims: PhytoActiveClaim[] }) {
  const max = Math.max(...claims.map((c) => Math.abs(c.score)), 0);
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <ClaimSide
        title="Supports"
        hint="Its signature moves the claim's genes in its favour."
        claims={claims.filter((c) => c.supports)}
        max={max}
        emptyText={NO_SUPPORTED_CLAIM_TEXT}
      />
      <ClaimSide
        title="Works against"
        hint="It moves them the other way."
        claims={claims.filter((c) => !c.supports)}
        max={max}
        emptyText={NO_OPPOSED_CLAIM_TEXT}
      />
    </div>
  );
}

function CardBody({ card }: { card: PhytoActiveCard }) {
  const { reference: ref, compound } = card;
  const similar = ref.score >= 0;
  return (
    <div className="space-y-6">
      <p className="flex flex-wrap items-center gap-2 text-body-sm text-secondary">
        <span className="h-2 w-2 rounded-pill" style={{ background: classColor(ref.class) }} aria-hidden />
        {ref.class} · {similar ? 'similar effect' : 'opposite effect'} · q {formatQ(ref.q)}
      </p>

      {compound ? (
        <div className="flex flex-col gap-4 sm:flex-row">
          <Structure compound={compound} />
          <Identity compound={compound} />
        </div>
      ) : (
        <p className="text-body-sm text-secondary">{NOT_IN_GRAPH_TEXT}</p>
      )}

      <Block title="In your data">
        <p className="text-body-sm text-secondary">
          {ref.n_genes || ref.n_genes_driving} of your genes move {similar ? 'the same way' : 'the opposite way'} as in
          its reference signature{ref.genes.length < ref.n_genes ? ` (first ${ref.genes.length} shown)` : ''}.
        </p>
        {ref.genes.length > 0 && (
          <p className="font-mono text-caption leading-relaxed text-primary">{ref.genes.join(' ')}</p>
        )}
      </Block>

      <Block title="Claims it moves">
        {card.claims.length > 0 ? (
          <>
            <Claims claims={card.claims} />
            <p className="text-caption text-muted">
              From the pathway genes of the OmicSkin claims moved by its reference signature, not
              from the tested ingredient&apos;s own data.
            </p>
          </>
        ) : (
          <p className="text-body-sm text-secondary">{NO_CLAIMS_TEXT}</p>
        )}
      </Block>

      {compound && compound.activities.length > 0 && (
        <Block title="Known effects">
          <dl className="space-y-2 text-body-sm">
            {compound.activities.map((a) => (
              <div key={a.category}>
                <dt className="font-medium text-primary">{a.category}</dt>
                <dd className="text-secondary">{a.activities.join(', ')}</dd>
              </div>
            ))}
          </dl>
          <p className="text-caption text-muted">Activities reported in Dr. Duke&apos;s phytochemical database.</p>
        </Block>
      )}

      {compound && compound.targets.length > 0 && (
        <Block title="Protein targets">
          <ul className="flex flex-wrap gap-2">
            {compound.targets.map((t) => (
              <li
                key={t.gene}
                className="rounded-pill border border-line px-2 py-1 font-mono text-caption text-primary"
                title={t.pchembl !== null ? `pChEMBL ${t.pchembl}` : undefined}
              >
                {t.gene}
                {t.pchembl !== null && <span className="text-muted"> {t.pchembl.toFixed(1)}</span>}
              </li>
            ))}
          </ul>
          <p className="text-caption text-muted">Strongest measured activities in ChEMBL (pChEMBL: higher is more potent).</p>
        </Block>
      )}

      {compound && (
        <Block title="Found in">
          {compound.plants.length === 0 ? (
            <p className="text-body-sm text-secondary">No plant or alga is reported to contain it in the referential.</p>
          ) : (
            <>
              <ul className="space-y-2 text-body-sm">
                {compound.plants.map((p) => (
                  <li key={p.plant}>
                    <span className="italic text-primary">{p.plant}</span>
                    {p.family && <span className="text-muted"> · {p.family}</span>}
                    {p.traditional_skin_uses && (
                      <span className="block text-caption text-secondary">
                        Traditional skin uses: {p.traditional_skin_uses}
                      </span>
                    )}
                    {p.doi.length > 0 && (
                      <span className="block text-caption">
                        {p.sources && <span className="text-muted">{p.sources} · </span>}
                        {p.doi.map((ref, i) => (
                          <span key={ref}>
                            {i > 0 && ', '}
                            {isDoi(ref) ? (
                              <a
                                href={`https://doi.org/${ref}`}
                                target="_blank"
                                rel="noreferrer"
                                className="text-accent-ink hover:underline"
                              >
                                {ref}
                              </a>
                            ) : (
                              <span className="text-secondary">{ref}</span>
                            )}
                          </span>
                        ))}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
              {compound.n_plants > compound.plants.length && (
                <p className="text-caption text-muted">
                  And {(compound.n_plants - compound.plants.length).toLocaleString('en-US')} other plants, the most
                  documented first.
                </p>
              )}
            </>
          )}
        </Block>
      )}

      {compound && compound.cosing.length > 0 && (
        <Block title="CosIng">
          <ul className="space-y-1 text-body-sm text-secondary">
            {compound.cosing.map((c) => (
              <li key={c.entry}>
                {c.annex ? `${c.annex}: ` : ''}
                {c.entry}
              </li>
            ))}
          </ul>
        </Block>
      )}
    </div>
  );
}

/** What is known about one close reference: its structure, its effects, the plants that carry it. */
export default function ActiveCard({ resultUrl, reference, title, onClose }: Props) {
  const { data, isLoading, isError } = usePhytoActive(resultUrl, reference);
  return (
    <Dialog open={!!reference} onClose={onClose} title={title} size="lg">
      {isLoading ? (
        <p role="status" className="flex items-center gap-2 text-body-sm text-secondary">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          Loading…
        </p>
      ) : isError || !data ? (
        <p role="alert" className="text-body-sm text-secondary">
          The card of this reference could not be loaded.
        </p>
      ) : (
        <CardBody card={data} />
      )}
    </Dialog>
  );
}
