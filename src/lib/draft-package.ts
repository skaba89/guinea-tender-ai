import { deflateRawSync } from 'node:zlib';
import { createHash } from 'node:crypto';
function crc32(data:Buffer){let crc=0xffffffff;for(const byte of data){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)}return (crc^0xffffffff)>>>0}
export function buildDraftPackage(files:readonly {name:string;content:Buffer}[]){
 if(!files.length||files.length>100)throw new Error('Invalid package size');
 const seen=new Set<string>(),local:Buffer[]=[],central:Buffer[]=[];let offset=0,total=0;
 const manifest=files.map(f=>{if(!/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,100}$/.test(f.name)||f.name.toLowerCase()==='manifest.json'||seen.has(f.name.toLowerCase()))throw new Error('Invalid file name');seen.add(f.name.toLowerCase());total+=f.content.length;if(total>20*1024*1024)throw new Error('Package too large');return {name:f.name,sha256:createHash('sha256').update(f.content).digest('hex')}});
 const entries=[...files,{name:'manifest.json',content:Buffer.from(JSON.stringify({status:'DRAFT',submissionAuthorized:false,requiresHumanReview:true,files:manifest},null,2))}];
 for(const f of entries){const name=Buffer.from(f.name),data=deflateRawSync(f.content),crc=crc32(f.content),h=Buffer.alloc(30),c=Buffer.alloc(46);
 h.writeUInt32LE(0x04034b50,0);h.writeUInt16LE(20,4);h.writeUInt16LE(8,8);h.writeUInt16LE(33,12);h.writeUInt32LE(crc,14);h.writeUInt32LE(data.length,18);h.writeUInt32LE(f.content.length,22);h.writeUInt16LE(name.length,26);
 c.writeUInt32LE(0x02014b50,0);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt16LE(8,10);c.writeUInt16LE(33,14);c.writeUInt32LE(crc,16);c.writeUInt32LE(data.length,20);c.writeUInt32LE(f.content.length,24);c.writeUInt16LE(name.length,28);c.writeUInt32LE(offset,42);
 local.push(h,name,data);central.push(c,name);offset+=h.length+name.length+data.length;
 }
 const directory=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);end.writeUInt32LE(directory.length,12);end.writeUInt32LE(offset,16);
 return Buffer.concat([...local,directory,end]);
}
