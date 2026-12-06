import { encodeBase32 } from './totp';
// This URI contains a secret. Never log, persist in plaintext, or send to an external QR service.
export function authenticatorEnrollmentUri(secret:Uint8Array,account:string,issuer='Tender360 Africa'){
 if(secret.length!==20||!account.trim()||!issuer.trim()||account.length>254||issuer.length>100||account.includes(':')||issuer.includes(':'))throw new Error('Invalid enrollment parameters');
 const label=encodeURIComponent(issuer)+':'+encodeURIComponent(account);
 const params=new URLSearchParams({secret:encodeBase32(secret),issuer,algorithm:'SHA1',digits:'6',period:'30'});
 return 'otpauth://totp/'+label+'?'+params.toString();
}
