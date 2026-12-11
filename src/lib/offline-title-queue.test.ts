/// <reference types="bun-types" />
import {test,expect} from 'bun:test';
import {queueOfflineTitle} from './offline-title-queue';
test('offline queue coalesces edits only in the same scope and base revision',()=>{const scope={companyId:'A',userId:'U'},e={...scope,draftId:'D',title:'Initial',baseUpdatedAt:'2026-12-11T00:00:00Z'};const q=queueOfflineTitle([],e,scope);expect(queueOfflineTitle(q,{...e,title:'Edited'},scope).map(x=>x.title)).toEqual(['Edited']);expect(()=>queueOfflineTitle(q,{...e,baseUpdatedAt:'2026-12-11T00:00:01Z'},scope)).toThrow();expect(()=>queueOfflineTitle(q,{...e,userId:'V'},scope)).toThrow()});
