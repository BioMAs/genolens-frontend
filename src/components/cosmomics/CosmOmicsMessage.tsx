/** Centred state message of the CosmOmics module (locked, empty, not computed…). */
export default function CosmOmicsMessage({
  icon,
  title,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="py-14 text-center">
      <div className="mx-auto mb-3 flex justify-center text-muted">{icon}</div>
      <h3 className="mb-1 text-title font-medium text-primary">{title}</h3>
      <p className="mx-auto max-w-md text-body-sm text-secondary">{children}</p>
    </div>
  );
}
