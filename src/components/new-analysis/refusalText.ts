/**
 * Le texte d'un refus de l'API, quelle que soit la forme de `response.data.detail`.
 *
 * La plupart des refus portent une chaîne ; certains non : le 403 `license_expired` porte un objet
 * (`{ error, expires_at, message }`), un 422 de FastAPI une liste d'erreurs de validation
 * (`[{ loc, msg, type }]`). Mis tels quels dans la page, ils la font tomber (« Objects are not valid
 * as a React child »). Dans l'ordre : la chaîne, les `msg` de la liste joints par « ; », le
 * `message` de l'objet, sinon `fallback` — comme la carte d'envoi lit ses refus.
 */

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';

export function refusalText(err: unknown, fallback: string): string {
  const detail = (err as { response?: { data?: { detail?: unknown } | null } } | null | undefined)
    ?.response?.data?.detail;
  if (nonEmpty(detail)) return detail;
  if (Array.isArray(detail)) {
    const messages = detail
      .map((item) => (nonEmpty(item) ? item : isRecord(item) && nonEmpty(item.msg) ? item.msg : null))
      .filter(nonEmpty);
    if (messages.length > 0) return messages.join('; ');
  }
  if (isRecord(detail) && nonEmpty(detail.message)) return detail.message;
  return fallback;
}
