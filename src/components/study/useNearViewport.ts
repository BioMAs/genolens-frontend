'use client';

/**
 * Un élément est-il près de l'écran ? `true` dès qu'il entre dans la marge de l'observateur, et
 * pour de bon ensuite : ce qui a été demandé une fois reste là.
 *
 * La table d'une grande étude aurait sinon demandé, au chargement, l'enrichissement de chaque
 * ligne et — seuils resserrés — son nuage de volcano. Une ligne ne les demande plus qu'à
 * l'approche (`rootMargin`, comme l'arbre GO de `GOTreePanel`) ; celles qu'on voit à l'arrivée
 * sont signalées par l'observateur dès sa première passe, donc chargées aussitôt.
 *
 * Sans `IntersectionObserver` (jsdom, navigateur ancien), tout charge comme avant, plutôt que
 * jamais.
 */

import { useEffect, useState, type RefObject } from 'react';

/** Assez pour qu'une ligne soit prête avant d'être vue, sans tirer toute la table. */
export const NEAR_VIEWPORT_MARGIN = '400px 0px';

export function useNearViewport(
  ref: RefObject<Element | null>,
  rootMargin: string = NEAR_VIEWPORT_MARGIN
): boolean {
  // Sans observateur côté client, tout est « près » d'emblée. Le serveur, lui, répond `false` : il
  // ne demande rien de toute façon, et un navigateur qui a l'observateur part aussi de `false`.
  const [near, setNear] = useState(
    () => typeof window !== 'undefined' && typeof IntersectionObserver === 'undefined'
  );

  useEffect(() => {
    const element = ref.current;
    if (near || !element) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          setNear(true);
        }
      },
      { rootMargin }
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [near, ref, rootMargin]);

  return near;
}
