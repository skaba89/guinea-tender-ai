import {proposalRequestSchema} from './proposal-request';
import {calculateQuotation,type QuoteLine} from './quotation';
export function buildGnfDossierRequest(proposal:unknown,lines:readonly QuoteLine[]){
 const validated=proposalRequestSchema.parse(proposal);
 if(lines.length>300||lines.some(l=>l.id.length>200))throw Error('Invalid dossier lines');
 calculateQuotation('GNF',lines);
 return {proposal:validated,currency:'GNF' as const,lines:lines.map(({id,quantity,unitPriceMinor})=>({id,quantity,unitPriceMinor}))};
}
