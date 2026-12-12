// Browser-side calls to the JSON routes, with messages that a user can act on.

export class ApiError extends Error {
  constructor(readonly status: number, message: string, readonly body: Record<string, unknown>) { super(message); this.name = 'ApiError'; }
}

const messages: Record<number, string> = {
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

export async function api<T>(path: string, init: { method?: 'GET' | 'POST'; query?: Record<string, string | number | undefined>; json?: unknown; form?: FormData; signal?: AbortSignal } = {}): Promise<T> {
  const query = new URLSearchParams(Object.entries(init.query ?? {}).flatMap(([key, value]) => value === undefined || value === '' ? [] : [[key, String(value)]]));
  let response: Response;
  try {
    response = await fetch(query.size > 0 ? `${path}?${query}` : path, {
      method: init.method ?? 'GET', cache: 'no-store', signal: init.signal,
      headers: init.json === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: init.form ?? (init.json === undefined ? undefined : JSON.stringify(init.json)),
    });
  } catch (error) {
    if (init.signal?.aborted) throw error;
    throw new ApiError(0, 'Connexion impossible : vérifiez le réseau.', {});
  }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    // A refusal with a code carries a message written for the user; the others are generic.
    const explained = typeof body?.code === 'string' && typeof body.error === 'string' ? body.error : null;
    throw new ApiError(response.status, explained ?? messages[response.status] ?? 'Une erreur est survenue. Réessayez.', body && typeof body === 'object' ? body : {});
  }
  return body as T;
}

export const errorText = (error: unknown) => error instanceof ApiError ? error.message : 'Une erreur est survenue. Réessayez.';
