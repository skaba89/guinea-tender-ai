/// <reference types="bun-types" />
import {test,expect} from 'bun:test';
import {GET} from '../app/api/health/route';
test('liveness does not disclose environment or database metadata',async()=>{const r=GET();expect(r.status).toBe(200);expect(await r.json()).toEqual({status:'ok'});expect(r.headers.get('cache-control')).toBe('no-store')});
