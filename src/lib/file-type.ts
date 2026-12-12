export const fileTypes = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
} as const;
export type FileType = keyof typeof fileTypes;

/** Entry names of a ZIP central directory; null when the structure is not a plain ZIP. */
function zipEntryNames(bytes: Buffer): string[] | null {
  const tail = bytes.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'));
  if (tail < 0 || tail + 22 > bytes.length || bytes.length - tail > 65557) return null;
  const count = bytes.readUInt16LE(tail + 10);
  let offset = bytes.readUInt32LE(tail + 16);
  if (count === 0 || count > 5000) return null;
  const names: string[] = [];
  for (let index = 0; index < count; index += 1) {
    if (offset + 46 > tail || bytes.readUInt32LE(offset) !== 0x02014b50) return null;
    const nameLength = bytes.readUInt16LE(offset + 28);
    names.push(bytes.subarray(offset + 46, offset + 46 + nameLength).toString('utf8'));
    offset += 46 + nameLength + bytes.readUInt16LE(offset + 30) + bytes.readUInt16LE(offset + 32);
  }
  return names;
}

/** Decides the type from the content. The declared name and media type are not trusted. */
export function detectFileType(bytes: Buffer): FileType | null {
  if (bytes.subarray(0, 5).toString('latin1') === '%PDF-') {
    return bytes.subarray(-2048).includes('%%EOF') ? 'pdf' : null;
  }
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return bytes.subarray(12, 16).toString('latin1') === 'IHDR' && bytes.subarray(-12).includes('IEND') ? 'png' : null;
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    // Some phones append data after the end marker, so it is searched, not expected last.
    return bytes.includes(Buffer.from([0xff, 0xd9])) ? 'jpg' : null;
  }
  if (bytes.subarray(0, 4).toString('latin1') === 'PK\x03\x04') {
    const names = zipEntryNames(bytes);
    // Macro-enabled documents are refused, whatever their extension.
    if (!names?.includes('[Content_Types].xml') || names.some(name => /vbaProject\.bin$/i.test(name))) return null;
    if (names.includes('word/document.xml')) return 'docx';
    if (names.includes('xl/workbook.xml')) return 'xlsx';
  }
  return null;
}

/** Keeps the last path segment without control characters, and refuses a misleading extension. */
export function safeFileName(name: string, type: FileType): string | null {
  const clean = (name.split(/[\\/]/).pop() ?? '').replace(/[\p{Cc}\p{Cf}<>:"|?*]/gu, '').trim();
  const extension = /\.([a-z0-9]{1,5})$/i.exec(clean)?.[1].toLowerCase();
  const matches = extension === type || (type === 'jpg' && extension === 'jpeg');
  return matches && clean.length <= 200 && clean.length > extension!.length + 1 ? clean : null;
}

/** RFC 6266: ASCII fallback plus the exact UTF-8 name. */
export function attachmentHeader(name: string) {
  const ascii = name.normalize('NFD').replace(/[^\x20-\x7e]/g, '').replace(/["\\]/g, '') || 'document';
  const encoded = encodeURIComponent(name).replace(/['()*]/g, char => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}
