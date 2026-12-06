import { calculateQuotation,type QuoteLine } from './quotation';
function cell(s:string){return '"'+(/^[\s]*[=+\-@]|^[\t\r\n]/u.test(s)?"'"+s:s).replace(/"/g,'""')+'"'}
export function exportFinancialOffer(currency:string,lines:readonly QuoteLine[]){
 const totals=calculateQuotation(currency,lines);
 const rows=[['Line','Currency','Quantity','Unit price (minor units)','Total (minor units)'],...lines.map(l=>[l.id,currency,String(l.quantity),String(l.unitPriceMinor),String(l.quantity*l.unitPriceMinor)]),['TOTAL',currency,'','',String(totals.revenueMinor)]];
 return '\uFEFF'+rows.map(row=>row.map(cell).join(';')).join('\r\n')+'\r\n';
}
