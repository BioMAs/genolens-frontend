/**
 * Le layout des routes d'un projet.
 *
 * Il posait la barre du projet (`ProjectNav`, ses cinq onglets) au-dessus de chaque page. La page
 * d'étude la remplace (lot 4) : une seule page tient ce que les onglets séparaient, et le fil
 * d'Ariane ramène à l'étude depuis une comparaison. Le layout ne rend plus que la page ; il reste
 * pour que les routes du projet gardent un point d'ancrage commun.
 */
export default function ProjectLayout({
  children,
}: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  return <>{children}</>;
}
