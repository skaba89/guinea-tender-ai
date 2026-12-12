// Browser side of tenant-route: turns a failed answer into a sentence for the user.
const generic: Record<number, string> = {
  400: 'Informations invalides. Vérifiez les champs.',
  401: 'Votre session a expiré. Reconnectez-vous.',
  403: 'Votre rôle ne donne pas accès à cette fonction.',
  404: 'Élément introuvable.',
  413: 'Envoi trop volumineux.',
};
const internal = new Set(['Invalid request', 'Forbidden', 'Unauthorized', 'Service unavailable', 'Request too large', 'Invalid JSON', 'Expected JSON', 'Missing body', 'Invalid form', 'Expected a form', 'Missing file']);

export class ApiError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

async function call(url: string, init?: RequestInit) {
  let response: Response;
  try { response = await fetch(url, { cache: 'no-store', ...init }); }
  catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError(0, 'Serveur injoignable. Vérifiez votre connexion.');
  }
  if (response.ok) return response;
  const body = await response.json().catch(() => null) as { error?: string } | null;
  const message = body?.error && !internal.has(body.error) ? body.error : generic[response.status] ?? 'Service indisponible. Réessayez plus tard.';
  throw new ApiError(response.status, message);
}

export const apiGet = async <T>(url: string, signal?: AbortSignal) => (await call(url, { signal })).json() as Promise<T>;

export const apiSend = async <T>(method: 'POST' | 'PATCH' | 'PUT' | 'DELETE', url: string, body: unknown) =>
  (await call(url, body instanceof FormData ? { method, body } : { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json() as Promise<T>;

/** Fetched rather than linked, so that a refusal is shown on the page instead of replacing it. */
export async function apiDownload(url: string, init?: RequestInit) {
  const response = await call(url, init), header = response.headers.get('content-disposition') ?? '';
  const encoded = /filename\*=UTF-8''([^;]+)/.exec(header)?.[1], plain = /filename="([^"]+)"/.exec(header)?.[1];
  const link = document.createElement('a'), objectUrl = URL.createObjectURL(await response.blob());
  link.href = objectUrl;
  link.download = encoded ? decodeURIComponent(encoded) : plain ?? 'document';
  link.click();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
}

export const errorMessage = (error: unknown) => error instanceof ApiError ? error.message : 'Une erreur inattendue est survenue.';
