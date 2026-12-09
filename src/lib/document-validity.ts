// Date-only policy: calendar dates in Guinea, valid through expiry date.
function dateOnly(value:string){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(value))throw Error('Invalid calendar date');
 const time=Date.parse(value+'T00:00:00Z');
 if(!Number.isFinite(time)||new Date(time).toISOString().slice(0,10)!==value)throw Error('Invalid calendar date');
 return time;
}
export function assessDocumentValidity(input:{issuedOn:string;expiresOn:string|null},asOf:string,warningDays=30){
 if(!Number.isSafeInteger(warningDays)||warningDays<0||warningDays>365)throw Error('Invalid warning threshold');
 const today=dateOnly(asOf),issued=dateOnly(input.issuedOn),expiry=input.expiresOn===null?null:dateOnly(input.expiresOn);
 if(expiry!==null&&expiry<issued)throw Error('Invalid validity period');
 const remainingDays=expiry===null?null:(expiry-today)/86400000;
 const status=issued>today?'not_yet_valid':remainingDays===null?'expiry_unknown':remainingDays<0?'expired':remainingDays<=warningDays?'expiring':'valid';
 return {status,remainingDays,requiresHumanReview:true as const,submissionAuthorized:false as const};
}
