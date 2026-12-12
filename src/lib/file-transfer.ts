import { ApiError } from './api-client';

// What api() does not cover: sending a form with a file, and saving a received file.

const messages: Record<number, string> = {
  401: 'Votre session a expiré. Reconnectez-vous.',
  403: 'Votre rôle ne permet pas cette action.',
  404: 'Fichier introuvable.',
  413: 'Le fichier est trop volumineux.',
};

async function transfer(path: string, init: RequestInit = {}) {
  const response = await fetch(path, { cache: 'no-store', ...init }).catch(() => { throw new ApiError(0, 'Connexion indisponible. Le transfert n’a pas abouti.'); });
  if (response.ok) return response;
  const body = await response.json().catch(() => ({}));
  throw new ApiError(response.status, messages[response.status] ?? (typeof body.error === 'string' ? body.error : 'Service momentanément indisponible. Réessayez.'), body);
}

export const uploadForm = (path: string, form: FormData) => transfer(path, { method: 'POST', body: form });

/** Fetched rather than linked, so that a refusal is shown on the page instead of replacing it. */
export async function downloadFile(path: string, init?: RequestInit) {
  const response = await transfer(path, init), header = response.headers.get('content-disposition') ?? '';
  const encoded = /filename\*=UTF-8''([^;]+)/.exec(header)?.[1], plain = /filename="([^"]+)"/.exec(header)?.[1];
  const link = document.createElement('a'), objectUrl = URL.createObjectURL(await response.blob());
  link.href = objectUrl;
  link.download = encoded ? decodeURIComponent(encoded) : plain ?? 'document';
  link.click();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
}
