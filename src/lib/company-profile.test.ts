/// <reference types="bun-types" />
import { test, expect } from 'bun:test';
import { companyProfileSchema } from './company-profile';
const profile = {legalName:'Demo company',country:'GN',sectors:['IT'],skills:['Data'],operatingCountries:['GN','SN'],references:[]};
test('accepts a company with multiple operating countries',()=>expect(companyProfileSchema.safeParse(profile).success).toBe(true));
test('rejects invalid countries and missing sectors',()=>{expect(companyProfileSchema.safeParse({...profile,country:'Guinea'}).success).toBe(false);expect(companyProfileSchema.safeParse({...profile,sectors:[]}).success).toBe(false)});
test('requires evidence references and rejects unknown fields',()=>{expect(companyProfileSchema.safeParse({...profile,references:[{title:'Project'}]}).success).toBe(false);expect(companyProfileSchema.safeParse({...profile,tenantId:'untrusted'}).success).toBe(false)});
