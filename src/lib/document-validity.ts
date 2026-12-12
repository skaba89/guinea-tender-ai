// Date-only policy: calendar dates in Guinea, valid through expiry date.
function dateOnly(value:string){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(value))throw Error('Invalid calendar date');
 const time=Date.parse(value+'T00:00:00Z');
 if(!Number.isFinite(time)||new Date(time).toISOString().slice(0,10)!==value)throw Error('Invalid calendar date');
 return time;
}
export function assessDocumentValidity(input:{issuedOn:string|null;expiresOn:string|null},asOf:string,warningDays=30){
 if(!Number.isSafeInteger(warningDays)||warningDays<0||warningDays>365)throw Error('Invalid warning threshold');
 const today=dateOnly(asOf),issued=input.issuedOn===null?null:dateOnly(input.issuedOn),expiry=input.expiresOn===null?null:dateOnly(input.expiresOn);
 if(expiry!==null&&issued!==null&&expiry<issued)throw Error('Invalid validity period');
 const remainingDays=expiry===null?null:(expiry-today)/86400000;
 const status=issued!==null&&issued>today?'not_yet_valid':remainingDays===null?'expiry_unknown':remainingDays<0?'expired':remainingDays<=warningDays?'expiring':'valid';
 return {status,remainingDays,requiresHumanReview:true as const,submissionAuthorized:false as const};
}

// Assessment of an already authorized tenant inventory; not a storage or approval service.
export function assessAdministrativeInventory(requiredKinds:readonly string[],documents:readonly {id:string;kind:string;issuedOn:string|null;expiresOn:string|null}[],asOf:string,warningDays=30){
 dateOnly(asOf);if(!Number.isSafeInteger(warningDays)||warningDays<0||warningDays>365||requiredKinds.length>100||documents.length>500)throw Error('Invalid inventory scope');
 const kinds=new Set(requiredKinds),ids=new Set<string>();if(kinds.size!==requiredKinds.length||requiredKinds.some(k=>!k.trim()||k.length>100))throw Error('Invalid required kinds');
 const assessed=documents.map(d=>{if(!d.id.trim()||d.id.length>200||!d.kind.trim()||d.kind.length>100||ids.has(d.id))throw Error('Invalid document identity');ids.add(d.id);return {id:d.id,kind:d.kind,...assessDocumentValidity(d,asOf,warningDays)};});
 const requirements=requiredKinds.map(kind=>{const matches=assessed.filter(d=>d.kind===kind);return {kind,status:matches.some(d=>d.status==='valid'||d.status==='expiring')?'document_present':matches.length?'review_required':'missing',documentIds:matches.map(d=>d.id)};});
 return {documents:assessed,requirements,requiresHumanReview:true as const,submissionAuthorized:false as const};
}
