export class RequestBodyError extends Error {
  constructor(public readonly status:400|413|415,message:string){super(message)}
}
export async function readBoundedJson(request:Request|Response,maxBytes=65536):Promise<unknown>{
  if(!Number.isSafeInteger(maxBytes)||maxBytes<1) throw new Error('Invalid limit');
  if(request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json') throw new RequestBodyError(415,'Expected JSON');
  const declared=request.headers.get('content-length');
  if(declared!==null && (!/^\d+$/.test(declared)||Number(declared)>maxBytes)) throw new RequestBodyError(413,'Request too large');
  if(!request.body) throw new RequestBodyError(400,'Missing body');
  const reader=request.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});
  let total=0,text='';
  try{
    while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>maxBytes){await reader.cancel();throw new RequestBodyError(413,'Request too large')}text+=decoder.decode(value,{stream:true})}
    text+=decoder.decode();return JSON.parse(text);
  }catch(e){if(e instanceof RequestBodyError)throw e;throw new RequestBodyError(400,'Invalid JSON')}
  finally{reader.releaseLock()}
}
