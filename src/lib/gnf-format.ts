// GNF has zero ISO minor-unit decimals. No conversion or exchange-rate assumptions.
export function formatGuineanFranc(amount: number){
 if(!Number.isSafeInteger(amount)||amount<0)throw Error('Invalid GNF amount');
 return new Intl.NumberFormat('fr-GN',{style:'currency',currency:'GNF',minimumFractionDigits:0,maximumFractionDigits:0,currencyDisplay:'code'}).format(amount);
}
