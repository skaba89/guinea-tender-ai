import {PrismaClient} from '@prisma/client';
import {collectWithSnapshots} from '../src/lib/publisher-snapshot';
import {procurementSources,type ProcurementSourceId} from '../src/lib/public-source-collector';
if(process.env.ENABLE_LIVE_COLLECTION_CLI!=='true')throw Error('Live collection disabled');
const ids=process.argv.slice(2);
if(!ids.length||ids.length>2||new Set(ids).size!==ids.length||ids.some(id=>!Object.hasOwn(procurementSources,id)))throw Error('Select one or two authorized sources');
const db=new PrismaClient();
try{await collectWithSnapshots(db,ids as ProcurementSourceId[]);console.log('Collection attempt ended; consult persisted audit records before qualification.')}finally{await db.$disconnect()}
