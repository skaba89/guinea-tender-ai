/// <reference types="bun-types" />
import { expect, test } from 'bun:test';
import { interpretDaoOcr, readDaoPdf } from './dao-gateway-ocr';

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

test('preserves low-confidence text and degraded native pages for review', () => {
  const result = interpretDaoOcr({
    mime_type: 'application/pdf',
    pages: [
      { number: 2, method: 'text_layer', text: 'En-tête DAO' },
      { number: 1, method: 'tesseract', text: 'Date limite : 20/12/2026', confidence: 43.1 },
      { number: 3, method: 'tesseract', text: 'Attestation fiscale', confidence: 96 },
    ],
    warnings: ['page 2: pas de couche texte et OCR indisponible'],
  });
  expect(result.pages).toEqual([{ page: 3, method: 'tesseract', text: 'Attestation fiscale', confidence: 96 }]);
  expect(result.unresolvedPages).toEqual([
    { page: 1, method: 'tesseract', text: 'Date limite : 20/12/2026', confidence: 43.1, reason: 'ocr_confidence_low' },
    { page: 2, method: 'text_layer', text: 'En-tête DAO', confidence: null, reason: 'gateway_warning' },
  ]);
  expect(result.inventoryComplete).toBe(false);
});

test('keeps pages with no readable content or no confidence signal', () => {
  const result = interpretDaoOcr({ mime_type: 'application/pdf', pages: [
    { number: 1, method: 'text_layer', text: '' },
    { number: 2, method: 'paddleocr', text: 'Caution bancaire' },
  ] });
  expect(result.pages).toEqual([]);
  expect(result.unresolvedPages.map(({ reason }) => reason)).toEqual(['text_missing', 'ocr_confidence_missing']);
  expect(result.requiresHumanReview).toBe(true);
});

test('rejects a gap in the reported page sequence', () => {
  expect(() => interpretDaoOcr({ mime_type: 'application/pdf', pages: [
    { number: 1, method: 'text_layer', text: 'Attestation' },
    { number: 3, method: 'text_layer', text: 'Date limite' },
  ] })).toThrow('Invalid Gateway OCR page sequence');
});
