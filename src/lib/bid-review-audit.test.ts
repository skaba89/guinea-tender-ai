/// <reference types="bun-types" />
import {test,expect} from 'bun:test';
import {buildBidReviewAudit} from './bid-review-audit';
test('review audit preserves scope and requires independent approval',()=>{const e={companyId:'A',draftId:'D',actorId:'reviewer',creatorId:'author',action:'approve',occurredAt:'2026-12-11T00:00:00Z'};const r=buildBidReviewAudit(e);expect(r.previousStage).toBe('in_review');expect(r.nextStage).toBe('approved');expect(r.companyId).toBe('A');expect(()=>buildBidReviewAudit({...e,actorId:'author'})).toThrow();expect(r.submissionAuthorized).toBe(false)});
