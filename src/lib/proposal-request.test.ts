/// <reference types="bun-types" />
import { test,expect } from 'bun:test';
import { proposalRequestSchema } from './proposal-request';
const r={id:'R1',title:'Experience',contentIds:['E1']};
test('accepts references but rejects injected approval and content',()=>{expect(proposalRequestSchema.safeParse({companyId:'C1',requirements:[r]}).success).toBe(true);expect(proposalRequestSchema.safeParse({companyId:'C1',requirements:[{...r,approved:true,text:'fake'}]}).success).toBe(false)});
test('rejects duplicate requirements and empty requests',()=>{expect(proposalRequestSchema.safeParse({companyId:'C1',requirements:[r,r]}).success).toBe(false);expect(proposalRequestSchema.safeParse({companyId:'C1',requirements:[]}).success).toBe(false)});
