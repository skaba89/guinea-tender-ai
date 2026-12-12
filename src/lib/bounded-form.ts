import { RequestBodyError } from './bounded-json';

/**
 * Reads a multipart request holding one JSON field "data" and one "file". The size is
 * enforced while the body arrives, before the form is parsed.
 */
export async function readBoundedUpload(request: Request, maxFileBytes: number) {
  const contentType = request.headers.get('content-type') ?? '';
  if (!/^multipart\/form-data;/i.test(contentType)) throw new RequestBodyError(415, 'Expected a form');
  if (!request.body) throw new RequestBodyError(400, 'Missing body');
  const limit = maxFileBytes + 64 * 1024, chunks: Uint8Array[] = [], reader = request.body.getReader();
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) { await reader.cancel(); throw new RequestBodyError(413, 'Request too large'); }
    chunks.push(value);
  }
  let data: unknown, file: FormDataEntryValue | null;
  try {
    const form = await new Response(Buffer.concat(chunks), { headers: { 'content-type': contentType } }).formData();
    data = JSON.parse(String(form.get('data')));
    file = form.get('file');
  } catch { throw new RequestBodyError(400, 'Informations invalides. Vérifiez les champs.'); }
  if (!(file instanceof File)) throw new RequestBodyError(400, 'Choisissez un fichier.');
  return { data, file: { name: file.name, bytes: Buffer.from(await file.arrayBuffer()) } };
}
