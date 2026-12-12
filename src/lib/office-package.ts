import { buildZip } from './zip';

export function xmlText(s: string) {
  return s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/gu, '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]!));
}

// Controlled OOXML parts only; never accepts arbitrary uploaded files.
export function packageOfficeParts(parts: Readonly<Record<string, string>>) {
  const entries = Object.entries(parts).map(([path, xml]) => ({ path, bytes: Buffer.from(xml, 'utf8') }));
  if (!entries.length || entries.length > 40) throw Error('Invalid office package');
  if (entries.reduce((total, entry) => total + entry.bytes.length, 0) > 10 * 1024 * 1024) throw Error('Office package too large');
  return buildZip(entries);
}
