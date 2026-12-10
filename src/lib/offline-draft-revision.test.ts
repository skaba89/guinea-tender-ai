/// <reference types="bun-types" />
import {test,expect} from 'bun:test';
import {checkDraftRevision,assessScopedDraftSync} from './offline-draft-revision';
test('offline edits cannot overwrite a newer revision',()=>{expect(checkDraftRevision(2,2).canApply).toBe(true);expect(checkDraftRevision(2,3).requiresConflictReview).toBe(true);expect(()=>checkDraftRevision(-1,2)).toThrow();});

test('scoped synchronization rejects different companies and stale revisions',()=>{const l={companyId:'A',draftId:'D',baseRevision:2},r={companyId:'A',draftId:'D',revision:2};expect(assessScopedDraftSync(l,r).nextRevision).toBe(3);expect(assessScopedDraftSync(l,{...r,revision:3}).nextRevision).toBeNull();expect(()=>assessScopedDraftSync(l,{...r,companyId:'B'})).toThrow();expect(()=>assessScopedDraftSync(l,{...r,draftId:'E'})).toThrow();});
