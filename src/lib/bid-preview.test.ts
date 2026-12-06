/// <reference types="bun-types" />
import { test,expect } from 'bun:test';
import { previewSchema,previewBid } from './bid-preview';
const base={companyId:'C1',criteria:{},requirements:[{id:'R1',title:'Certificate',mandatory:true,section:'administrative',status:'unmet',evidenceId:'E1'}],inventoryComplete:true,currency:'GNF',lines:[{id:'L1',quantity:1,unitPriceMinor:100,unitCostMinor:70}]};
test('unmet requirements block candidacy and document readiness',()=>{const result=previewBid(previewSchema.parse(base));expect(result.assessment.decision).toBe('NO_GO');expect(result.dossier.readyForHumanReview).toBe(false);expect(result.financial.marginMinor).toBe(30);expect(result.submissionAuthorized).toBe(false)});
test('rejects unknown fields and invalid amounts',()=>{expect(previewSchema.safeParse({...base,userId:'spoof'}).success).toBe(false);expect(previewSchema.safeParse({...base,lines:[{...base.lines[0],quantity:-1}]}).success).toBe(false)});
