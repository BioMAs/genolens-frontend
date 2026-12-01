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
 *
 * Il vit hors de `layout.tsx` parce que le middleware en a besoin aussi : la
 * Content-Security-Policy (`src/utils/csp.ts`) autorise ce script par son
 * empreinte SHA-256, calculée sur cette chaîne même. Le modifier ne demande
 * donc rien d'autre.
 */
export const THEME_BOOT_SCRIPT = `
try {
  if (localStorage.getItem('theme') === 'dark') document.documentElement.classList.add('dark');
} catch (e) {}
`;
