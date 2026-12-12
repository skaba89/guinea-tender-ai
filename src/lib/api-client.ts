export class ApiError extends Error {
  constructor(readonly status: number, message: string, readonly body: Record<string, unknown> = {}) { super(message); }
}

const messages: Record<number, string> = {
  400: 'Les informations saisies ne sont pas valides.',
  401: 'Votre session a expiré. Reconnectez-vous.',
  403: 'Votre rôle ne permet pas cette action.',
  413: 'Le contenu envoyé est trop volumineux.',
  429: 'Trop de demandes. Réessayez plus tard.',
};
// Generic English answers of the shared route helpers, replaced by the text above.
const generic = new Set(['Invalid request', 'Forbidden', 'Unauthorized', 'Service unavailable', 'Request too large', 'Invalid JSON']);

export async function api<T>(path: string, options: { method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: options.method ?? 'GET', cache: 'no-store', credentials: 'same-origin', signal: options.signal,
      ...(options.body === undefined ? {} : options.body instanceof FormData ? { body: options.body } : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(options.body) }),
    });
  } catch {
    throw new ApiError(0, 'Connexion indisponible. Rien n’a été enregistré.');
  }
  const body = await response.json().catch(() => ({}));
  if (response.ok) return body as T;
  const detail = typeof body.error === 'string' && !generic.has(body.error) ? body.error : null;
  throw new ApiError(response.status, detail ?? messages[response.status] ?? 'Service momentanément indisponible. Réessayez.', body);
}

/** Adds the parameters that have a value to a path. */
export function withQuery(path: string, values: Record<string, string | number | undefined>) {
  const query = new URLSearchParams(Object.entries(values).flatMap(([key, value]) => value === undefined || value === '' ? [] : [[key, String(value)]]));
  return `${path}?${query}`;
}

export const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'Erreur inattendue.';
