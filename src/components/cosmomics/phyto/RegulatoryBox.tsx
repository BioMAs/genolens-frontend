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

/** CosIng entries of the organisms and annexes of their constituents, matched by name. */
export default function RegulatoryBox({ section }: { section: Section }) {
  return (
    <section aria-label="Regulatory" className="space-y-3 rounded-card border border-line bg-surface p-4 text-body-sm">
      <h4 className="font-semibold text-primary">Regulatory</h4>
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
      <div>
        <p className="mb-1 text-caption font-semibold text-secondary">Constituents</p>
        <ul className="space-y-1">
          {section.constituents.map((c) => (
            <li key={c.compound} className="text-primary">
              {c.compound}
              <span className="text-caption text-secondary"> — {c.cosing ? c.cosing : 'not cited'}</span>
            </li>
          ))}
          {!section.constituents.length && <li className="text-caption text-muted">No constituent listed.</li>}
        </ul>
      </div>
      {section.regulation && <p className="text-caption text-secondary">{section.regulation}</p>}
      <p className="text-caption text-muted">
        Matching is by name: confirm each entry on the CosIng record and against the supplier&apos;s composition.
      </p>
    </section>
  );
}
