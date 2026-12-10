/// <reference types="bun-types" />
import {test,expect} from 'bun:test';
import {checkDraftRevision} from './offline-draft-revision';
test('offline edits cannot overwrite a newer revision',()=>{expect(checkDraftRevision(2,2).canApply).toBe(true);expect(checkDraftRevision(2,3).requiresConflictReview).toBe(true);expect(()=>checkDraftRevision(-1,2)).toThrow();});
