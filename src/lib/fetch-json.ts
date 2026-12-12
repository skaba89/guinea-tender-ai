export class ApiError extends Error {
  constructor(readonly status: number) { super(`HTTP ${status}`); }
}

/** Same-origin JSON call from the browser. Throws ApiError with the status on refusal. */
export async function fetchJson<T>(url: string, init?: { method: 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body: unknown }): Promise<T> {
  const response = await fetch(url, init
    ? { method: init.method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(init.body) }
    : { cache: 'no-store' });
  if (!response.ok) throw new ApiError(response.status);
  return response.json() as Promise<T>;
}
