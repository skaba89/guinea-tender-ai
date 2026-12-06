import { deflateRawSync } from 'node:zlib';
export function xmlText(s:string){
 return s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/gu,'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]!));
}
function crc32(data:Buffer){let crc=0xffffffff;for(const byte of data){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)}return (crc^0xffffffff)>>>0}
// Minimal ZIP32 for controlled OOXML parts; never accepts arbitrary uploaded files.
export function packageOfficeParts(parts:Readonly<Record<string,string>>){
 const entries=Object.entries(parts);
 if(!entries.length||entries.length>40)throw Error('Invalid office package');
 const local:Buffer[]=[],central:Buffer[]=[];let offset=0,total=0;
 for(const [path,xml] of entries){
 if(!/^[A-Za-z0-9_\[\].-]+(?:\/[A-Za-z0-9_\[\].-]+)*$/.test(path)||path.split('/').some(s=>s==='.'||s==='..'))throw Error('Invalid office part');
 const name=Buffer.from(path),raw=Buffer.from(xml,'utf8');total+=raw.length;if(total>10*1024*1024)throw Error('Office package too large');
 const data=deflateRawSync(raw),crc=crc32(raw),h=Buffer.alloc(30),c=Buffer.alloc(46);
 h.writeUInt32LE(0x04034b50,0);h.writeUInt16LE(20,4);h.writeUInt16LE(8,8);h.writeUInt16LE(33,12);h.writeUInt32LE(crc,14);h.writeUInt32LE(data.length,18);h.writeUInt32LE(raw.length,22);h.writeUInt16LE(name.length,26);
 c.writeUInt32LE(0x02014b50,0);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt16LE(8,10);c.writeUInt16LE(33,14);c.writeUInt32LE(crc,16);c.writeUInt32LE(data.length,20);c.writeUInt32LE(raw.length,24);c.writeUInt16LE(name.length,28);c.writeUInt32LE(offset,42);
 local.push(h,name,data);central.push(c,name);offset+=h.length+name.length+data.length;
 }
 const directory=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);end.writeUInt32LE(directory.length,12);end.writeUInt32LE(offset,16);return Buffer.concat([...local,directory,end]);
}
