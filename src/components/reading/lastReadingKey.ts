/**
 * La clé de la dernière lecture, seule dans son module : `signOut` (client d'authentification, chargé
 * par la page de connexion) doit la connaître pour l'effacer, sans tirer `lastReading` et, avec lui, le
 * vocabulaire de la lecture (`readingRoutes`, les réponses).
 */
export const LAST_READING_KEY = 'gl-last-reading';
