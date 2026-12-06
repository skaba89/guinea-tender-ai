import {PrismaClient} from '@prisma/client';
import {readFile,stat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {normalizeSourceFeed} from '../src/lib/source-feed';
import {ingestStructuredFeed} from '../src/lib/ingestion-orchestrator';
// Trusted operator pilot, deliberately demo-only until source mapping is verified.
async function main(){
 if(process.env.ENABLE_REVIEWED_FEED_IMPORT!=='true')throw Error('Import disabled');
 const [file]=process.argv.slice(2);if(!file||(await stat(file)).size>2*1024*1024)throw Error('Invalid fixture');
 const raw=await readFile(file);if(raw.length>2*1024*1024)throw Error('Invalid fixture');
 const source={id:'reviewed-feed-pilot',origin:'https://example.invalid',country:'GN',provenance:'demo' as const};
 const payload=JSON.parse(raw.toString('utf8')),fetchedAt=new Date().toISOString();
 const validated=normalizeSourceFeed(payload,source,fetchedAt);
 const db=new PrismaClient();
 try{
 const result=await ingestStructuredFeed(db,payload,source,fetchedAt);
 console.log(JSON.stringify({...result,validated:validated.length,sha256:createHash('sha256').update(raw).digest('hex'),published:false}));
 }finally{await db.$disconnect()}
}
main().catch(()=>{console.error('Reviewed feed import rejected');process.exitCode=1});
