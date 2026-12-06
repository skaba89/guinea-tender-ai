import { calculateQuotation,type QuoteLine } from './quotation';
export type TaxLine={id:string;rateBasisPoints:number};
function safeNumber(n:bigint){if(n<BigInt(0)||n>BigInt(Number.MAX_SAFE_INTEGER))throw new Error('Monetary overflow');return Number(n)}
// Rate supplied by a reviewed business policy; no country tax rates are inferred.
export function calculateTaxSchedule(currency:string,lines:readonly QuoteLine[],taxes:readonly TaxLine[]){
 const base=calculateQuotation(currency,lines),ids=new Set<string>();
 const details=taxes.map(t=>{
 if(!t.id.trim()||ids.has(t.id)||!Number.isSafeInteger(t.rateBasisPoints)||t.rateBasisPoints<0||t.rateBasisPoints>10000)throw new Error('Invalid tax rule');
 ids.add(t.id);
 const amountMinor=safeNumber((BigInt(base.revenueMinor)*BigInt(t.rateBasisPoints)+BigInt(5000))/BigInt(10000));
 return {...t,amountMinor};
 });
 const taxMinor=safeNumber(details.reduce((sum,t)=>sum+BigInt(t.amountMinor),BigInt(0)));
 return {currency,netMinor:base.revenueMinor,taxMinor,grossMinor:safeNumber(BigInt(base.revenueMinor)+BigInt(taxMinor)),details,rounding:'half_up_per_tax' as const};
}
