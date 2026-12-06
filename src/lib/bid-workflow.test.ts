/// <reference types="bun-types" />
import { test,expect } from 'bun:test';
import { transitionBid } from './bid-workflow';
const base={from:'review' as const,to:'approved' as const,actorId:'U1',mayApprove:true,mandatoryResolved:true,inventoryVerified:true,reviewedRevision:'v1',currentRevision:'v1'};
test('review approval never authorizes external submission',()=>{expect(transitionBid(base).stage).toBe('approved');expect(transitionBid(base).submissionAuthorized).toBe(false)});
test('blocks incomplete, stale or unauthorized approval',()=>{for(const patch of [{mayApprove:false},{mandatoryResolved:false},{inventoryVerified:false},{currentRevision:'v2'},{from:'drafting' as const}])expect(()=>transitionBid({...base,...patch})).toThrow()});
