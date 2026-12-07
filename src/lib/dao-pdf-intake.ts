import {createHash} from 'node:crypto';
export async function inspectDaoPdf(stream:ReadableStream<Uint8Array>,maxBytes=20*1024*1024){
 if(!Number.isSafeInteger(maxBytes)||maxBytes<5||maxBytes>20*1024*1024)throw Error('Invalid PDF limit');
 const reader=stream.getReader(),chunks:Uint8Array[]=[];let total=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>maxBytes){await reader.cancel();throw Error('PDF exceeds limit')}chunks.push(value)}}finally{reader.releaseLock()}
 const bytes=Buffer.concat(chunks);
 if(bytes.length<5||bytes.subarray(0,5).toString('ascii')!=='%PDF-')throw Error('Invalid PDF signature');
 return {bytes,sha256:createHash('sha256').update(bytes).digest('hex'),size:bytes.length,requiresSandbox:true as const,requiresHumanReview:true as const};
}
