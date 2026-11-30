import { useEffect, useLayoutEffect, useRef, useState } from 'react';

/** `useLayoutEffect` au navigateur (départ avant la peinture), `useEffect` au serveur. */
const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/**
 * Faut-il animer ? Non sans `matchMedia` (serveur, jsdom), non si l'utilisateur a demandé moins de
 * mouvement, non si l'onglet est caché : `requestAnimationFrame` y est gelé et le chiffre resterait
 * à zéro jusqu'au retour.
 */
export function prefersMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  if (typeof document !== 'undefined' && document.hidden) return false;
  return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;

/**
 * Un nombre qui monte jusqu'à sa valeur, de la dernière valeur montrée (zéro la première fois).
 *
 * Le premier rendu, serveur compris, porte la valeur FINALE : le HTML et l'hydratation disent la
 * même chose. Le départ se fait dans un effet de mise en page, avant la peinture, donc la valeur
 * finale ne clignote pas avant de repartir de zéro. `null` (donnée pas encore là) passe tel quel.
 */
export function useCountUp(target: number | null, duration = 900): number | null {
  const [shown, setShown] = useState<number | null>(target);
  // La dernière valeur peinte : une nouvelle cible repart d'ici, même au milieu d'une montée.
  const current = useRef(0);

  useIsoLayoutEffect(() => {
    if (target === null) {
      setShown(null);
      return;
    }
    const start = current.current;
    if (!prefersMotion() || start === target) {
      current.current = target;
      setShown(target);
      return;
    }
    let frame = 0;
    const t0 = performance.now();
    const paint = (value: number) => {
      current.current = value;
      setShown(value);
    };
    const tick = (now: number) => {
      const t = Math.min(1, (now - t0) / duration);
      paint(Math.round(start + (target - start) * easeOutCubic(t)));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    paint(start);
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, duration]);

  return shown;
}
