import type { CosingEntry, PhytoPayload } from '@/types/phyto';

type Section = PhytoPayload['section_regulatory'];

/** A CosIng entry as the JSON gives it: a string, or its scalar fields side by side. */
export function cosingEntryText(entry: CosingEntry): string {
  if (typeof entry === 'string') return entry;
  if (!entry || typeof entry !== 'object') return String(entry ?? '');
  return Object.entries(entry)
    .filter(([, v]) => v !== null && v !== undefined && v !== '' && typeof v !== 'object')
    .map(([k, v]) => `${k.replace(/_/g, ' ')}: ${String(v)}`)
    .join(' · ');
}

/**
 * CosIng watch-points, and where they come from.
 *
 * The list under the organisms has two possible provenances, and reading one as the other would
 * mislead. With organisms declared, it is the compounds those organisms are documented to
 * contain: they are *in the product*, so an annex is a regulatory fact about it. With none — every
 * analysis a client starts by itself — the backend fills the list from the natural actives the
 * signature was matched with: those are reference perturbations, not ingredients, so an annex is a
 * watch-point about the active and says nothing about the client's formula. `constituents_source`
 * tells the two apart; a payload computed before 2026-12-16 has no such key and is the first kind.
 */
export default function RegulatoryBox({ section }: { section: Section }) {
  const fromActives = section.constituents_source === 'matched_actives';
  const considered = section.constituents_considered ?? 0;
  return (
    <section aria-label="Regulatory" className="space-y-3 rounded-card border border-line bg-surface p-4 text-body-sm">
      <h4 className="font-semibold text-primary">Regulatory</h4>
      {/* With no organism to show, "No organism." would be the only thing in this sub-block. */}
      {(!fromActives || section.organisms.length > 0) && (
        <div>
          <p className="mb-1 text-caption font-semibold text-secondary">Organisms in CosIng</p>
          <ul className="space-y-1">
            {section.organisms.map((o) => (
              <li key={o.organism} className="text-primary">
                <span className="italic">{o.organism}</span>
                {o.cosing_entries.length ? (
                  <ul className="ml-4 list-disc text-caption text-secondary">
                    {o.cosing_entries.map((e, i) => (
                      <li key={i}>{cosingEntryText(e)}</li>
                    ))}
                  </ul>
                ) : (
                  <span className="text-caption text-muted"> — not cited</span>
                )}
              </li>
            ))}
            {!section.organisms.length && <li className="text-caption text-muted">No organism.</li>}
          </ul>
        </div>
      )}
      <div>
        <p className="mb-1 text-caption font-semibold text-secondary">
          {fromActives ? 'Matched natural actives in CosIng' : 'Constituents'}
        </p>
        {fromActives && (
          <p className="mb-1 text-caption text-muted">
            This analysis declares no organism, so this is not the ingredient&apos;s composition: these
            are reference actives its signature resembles or reverses.
          </p>
        )}
        <ul className="space-y-1">
          {section.constituents.map((c) => (
            <li key={c.compound} className="text-primary">
              {c.compound}
              {fromActives && c.direction && (
                <span className="text-caption text-secondary"> — your signature {c.direction} it</span>
              )}
              <span className="text-caption text-secondary"> — {c.cosing ? c.cosing : 'not cited'}</span>
            </li>
          ))}
          {!section.constituents.length && (
            <li className="text-caption text-muted">
              {fromActives && considered > 0
                ? `None of the ${considered} matched actives is cited in an annex.`
                : 'No constituent listed.'}
            </li>
          )}
        </ul>
      </div>
      {section.regulation && <p className="text-caption text-secondary">{section.regulation}</p>}
      <p className="text-caption text-muted">
        {fromActives
          ? 'An annex here restricts that reference active, not this ingredient. Matching is by name: confirm each entry on the CosIng record.'
          : 'Matching is by name: confirm each entry on the CosIng record and against the supplier’s composition.'}
      </p>
    </section>
  );
}
