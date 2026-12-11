/// <reference types="bun-types" />
import {test,expect} from 'bun:test';
import {reconcilePayment,reviewPaymentEvents} from './payment-reconciliation';
test('matching sandbox payment never activates subscription directly',()=>{
 const e={companyId:'A',invoiceId:'I',provider:'sandbox',providerReference:'R',currency:'GNF',amountMinor:1000};
 const o={...e,status:'succeeded',eventId:'E'};
 expect(reconcilePayment(e,o).status).toBe('matched_for_review');
 expect(reconcilePayment(e,o).subscriptionActivationAuthorized).toBe(false);
 expect(reconcilePayment(e,{...o,amountMinor:999}).status).toBe('mismatch');
 expect(reconcilePayment(e,{...o,companyId:'B'}).status).toBe('mismatch');
 expect(reconcilePayment(e,{...o,status:'pending'}).status).toBe('pending');
});

test('payment event replay is counted once and conflicting event is rejected',()=>{const e={companyId:'A',invoiceId:'I',provider:'sandbox',providerReference:'R',currency:'GNF',amountMinor:1000};const o={...e,status:'succeeded',eventId:'E'};const r=reviewPaymentEvents(e,[o,o]);expect(r.results.length).toBe(1);expect(r.duplicates).toBe(1);expect(r.subscriptionActivationAuthorized).toBe(false);expect(()=>reviewPaymentEvents(e,[o,{...o,amountMinor:999}])).toThrow('Conflicting payment event');});
