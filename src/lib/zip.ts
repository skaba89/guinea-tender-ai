import { deflateRawSync } from 'node:zlib';

const crcTable = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1;
  return value >>> 0;
});
function crc32(bytes: Buffer) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Minimal ZIP32 writer for files produced by this application. Paths are plain ASCII
 * chosen by the caller, so that no archive tool has to guess an encoding and no entry
 * can leave the folder it is extracted to. Same input, same bytes.
 */
export function buildZip(files: readonly { path: string; bytes: Buffer }[]): Buffer {
  if (!files.length || files.length > 500) throw Error('Invalid archive size');
  const seen = new Set<string>(), local: Buffer[] = [], central: Buffer[] = [];
  let offset = 0;
  for (const { path, bytes } of files) {
    const safe = /^[A-Za-z0-9_[\].-]+(?:\/[A-Za-z0-9_[\].-]+)*$/.test(path) && !path.split('/').some(part => /^\.+$/.test(part));
    if (!safe || path.length > 240 || seen.has(path.toLowerCase())) throw Error('Invalid archive path');
    seen.add(path.toLowerCase());
    const name = Buffer.from(path), data = deflateRawSync(bytes), header = Buffer.alloc(30), entry = Buffer.alloc(46);
    header.writeUInt32LE(0x04034b50, 0); header.writeUInt16LE(20, 4); header.writeUInt16LE(8, 8); header.writeUInt16LE(33, 12);
    header.writeUInt32LE(crc32(bytes), 14); header.writeUInt32LE(data.length, 18); header.writeUInt32LE(bytes.length, 22); header.writeUInt16LE(name.length, 26);
    entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(20, 4);
    header.copy(entry, 6, 4, 28);
    entry.writeUInt32LE(offset, 42);
    local.push(header, name, data); central.push(entry, name);
    offset += header.length + name.length + data.length;
  }
  const directory = Buffer.concat(central), end = Buffer.alloc(22);
  if (offset + directory.length > 0xffffffff) throw Error('Archive too large');
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, directory, end]);
}
