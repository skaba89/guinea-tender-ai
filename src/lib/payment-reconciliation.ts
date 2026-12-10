import {z} from 'zod';
const id=z.string().trim().min(1).max(200);
const amount=z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const expected=z.object({companyId:id,invoiceId:id,provider:id,providerReference:id,currency:z.literal('GNF'),amountMinor:amount}).strict();
const observed=expected.extend({status:z.enum(['pending','succeeded','failed']),eventId:id}).strict();
// Input must come from a separately authenticated provider callback or server lookup.
// This comparison never updates a subscription, charges money or verifies a signature.
export function reconcilePayment(expectedInput:unknown,observedInput:unknown){
 const e=expected.parse(expectedInput),o=observed.parse(observedInput);
 const matches=e.companyId===o.companyId&&e.invoiceId===o.invoiceId&&e.provider===o.provider&&e.providerReference===o.providerReference&&e.currency===o.currency&&e.amountMinor===o.amountMinor;
 return {status:!matches?'mismatch':o.status==='succeeded'?'matched_for_review':o.status,eventId:o.eventId,requiresHumanReview:true as const,subscriptionActivationAuthorized:false as const};
}
