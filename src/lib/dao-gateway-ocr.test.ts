/// <reference types="bun-types" />
import { expect, test } from 'bun:test';
import { readDaoPdf } from './dao-gateway-ocr';

const upload = (parts: FormData) => new Request('http://localhost/dao', { method: 'POST', body: parts });

function submission(content: string) {
  const form = new FormData();
  form.set('companyId', 'company-01');
  form.set('file', new Blob([content], { type: 'application/pdf' }), 'dao.pdf');
  return form;
}

test('reads the file and company from a bounded PDF upload', async () => {
  const result = await readDaoPdf(upload(submission('%PDF-1.7')));
  expect(result.companyId).toBe('company-01');
  expect(await result.file.text()).toBe('%PDF-1.7');
});

test('rejects a plain document with the wrong format and ambiguous file fields', async () => {
  await expect(readDaoPdf(upload(submission('Document administratif')))).rejects.toMatchObject({ status: 415 });
  const form = submission('%PDF-1.7');
  form.append('file', new Blob(['%PDF-1.7']), 'second.pdf');
  await expect(readDaoPdf(upload(form))).rejects.toMatchObject({ status: 400 });
});
