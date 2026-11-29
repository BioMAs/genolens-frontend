import type { Metadata } from "next";
import { IBM_Plex_Mono, Titillium_Web } from "next/font/google";
import "./globals.css";
import QueryProvider from "@/components/QueryProvider";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { ThemeProvider } from "@/contexts/ThemeContext";
import AppFrame from "@/components/AppFrame";
import { getServerUser } from "@/utils/auth/server";
import { cn } from '@/lib/cn';

// Deux familles :
//   - Titillium Web (400, 600, 700) : toute l'interface, titres compris. Elle
//                                     n'existe pas en 500 : `font-medium` prend
//                                     le 400 (le gras synthetique est coupe dans
//                                     globals.css), les titres prennent le 600.
//   - IBM Plex Mono (400, 500)      : symboles de genes, log2FC, padj, ids, raccourcis.
//
// Les variables sont posees sur <body> par next/font. globals.css les relie aux
// utilitaires Tailwind (font-sans / font-display / font-mono) et garde les
// anciens noms (--font-dm-sans, --font-syne, --font-geist-mono) comme alias, au
// meme endroit : il doit etre sur body, pas sur :root, la ou les variables
// next/font sont definies.
const titillium = Titillium_Web({
  variable: "--font-titillium",
  subsets: ["latin"],
  weight: ["400", "600", "700"],
  display: "swap",
});

const plexMono = IBM_Plex_Mono({
  variable: "--font-plex-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
  display: "swap",
});

/**
 * Pose la classe `dark` AVANT le premier paint.
 *
 * `globals.css` ne sélectionne le thème sombre que par la classe `.dark` — pas
 * de `prefers-color-scheme`. Cette classe était posée par un `useEffect` du
 * `ThemeProvider`, donc APRÈS le premier rendu : un utilisateur en thème
 * sombre voyait un flash de thème clair à chaque chargement complet.
 *
 * Règle : sombre SEULEMENT si l'utilisateur l'a choisi (`localStorage.theme`
 * vaut `dark`) ; le système n'est pas consulté, le fond est blanc par défaut.
 *
 * Ce script s'exécute pendant l'analyse du document, avant que quoi que ce
 * soit ne soit peint. Il duplique volontairement la règle de `resolveTheme`
 * (`src/contexts/ThemeContext.tsx`) : il tourne avant React, il ne peut pas
 * l'importer. Toute modification de l'une doit être reportée dans l'autre.
 *
 * Le `try/catch` n'est pas décoratif : `localStorage` lève en navigation
 * privée sur certains navigateurs, et une exception ici casserait le rendu de
 * toute la page pour une question de couleur.
 */
const THEME_BOOT_SCRIPT = `
try {
  if (localStorage.getItem('theme') === 'dark') document.documentElement.classList.add('dark');
} catch (e) {}
`;

export const metadata: Metadata = {
  title: "GenoLens — Transcriptomics Platform",
  description: "Advanced transcriptomics data visualization and analysis powered by AI",
  // Icons come from the App Router file convention (favicon.ico / icon.png /
  // apple-icon.png / opengraph-image.png in this directory). Declaring them in
  // `icons` as well emits a second, duplicate <link> for favicon.ico, which Next
  // always injects from the convention regardless.
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const user = await getServerUser();

  return (
    // `suppressHydrationWarning` : le script ci-dessous ajoute une classe sur
    // <html> avant l'hydratation, et c'est le but. Sans ça React signalerait
    // l'attribut `class` comme un écart.
    <html lang="en" className="h-full" suppressHydrationWarning>
      <body
        className={cn(
          titillium.variable,
          plexMono.variable,
          'antialiased'
        )}
      >
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
        <ErrorBoundary>
          <QueryProvider>
            <ThemeProvider>
              {user ? (
                <AppFrame user={user} userRole={user.role}>
                  {children}
                </AppFrame>
              ) : (
                <main>{children}</main>
              )}
            </ThemeProvider>
          </QueryProvider>
        </ErrorBoundary>
      </body>
    </html>
  );
}
