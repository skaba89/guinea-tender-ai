// Single browser-side client for the JSON routes, with messages a user can act on.

const messages: Record<number, string> = {
  0: 'Connexion impossible : vérifiez le réseau.',
  400: 'Données refusées : vérifiez la saisie.',
  401: 'Session expirée : reconnectez-vous.',
  403: 'Votre rôle ne permet pas cette action.',
  404: 'Élément introuvable ou supprimé.',
  409: 'Modifié entre-temps par une autre personne : actualisez avant de recommencer.',
  413: 'Contenu trop volumineux.',
  415: 'Format de fichier refusé.',
  429: 'Quota atteint ou service occupé : réessayez plus tard.',
  503: 'Service momentanément indisponible.',
};
const unexpected = 'Une erreur est survenue. Réessayez.';

/** `status` is 0 when the server could not be reached; `message` can be shown as is. */
export class ApiError extends Error {
  constructor(readonly status: number, readonly body: Record<string, unknown> = {}) {
    // A refusal with a code carries a message written for the user; the others are generic.
    super(typeof body.code === 'string' && typeof body.error === 'string' ? body.error : messages[status] ?? unexpected);
    this.name = 'ApiError';
  }
}
export const errorText = (error: unknown) => error instanceof ApiError ? error.message : unexpected;

export function withQuery(path: string, values: Record<string, string | number | undefined>) {
  const query = new URLSearchParams(Object.entries(values).flatMap(([key, value]) => value === undefined || value === '' ? [] : [[key, String(value)]]));
  return `${path}?${query}`;
}

type Init = { method?: 'GET'; signal?: AbortSignal } | { method: 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body: unknown; signal?: AbortSignal };

/** Same-origin call from the browser. A FormData body is sent as is, anything else as JSON. */
export async function fetchJson<T>(url: string, init: Init = {}): Promise<T> {
  const request: RequestInit = { method: init.method ?? 'GET', cache: 'no-store', signal: init.signal };
  if ('body' in init) {
    request.body = init.body instanceof FormData ? init.body : JSON.stringify(init.body);
    if (!(init.body instanceof FormData)) request.headers = { 'Content-Type': 'application/json' };
  }
  let response: Response;
  try { response = await fetch(url, request); } catch (error) {
    if (init.signal?.aborted) throw error;
    throw new ApiError(0);
  }
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    throw new ApiError(response.status, body !== null && typeof body === 'object' ? body as Record<string, unknown> : {});
  }
  return response.json() as Promise<T>;
}
