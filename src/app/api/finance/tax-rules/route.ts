import { db } from '@/lib/db';
import { changeTaxRule, createTaxRule, createTaxRuleSchema, taxRuleActionSchema } from '@/lib/financial-repository';
import { writeRoute } from '@/lib/tenant-route';

export const POST = writeRoute(createTaxRuleSchema, (input, session) => createTaxRule(db, session.userId, input), { status: 201 });
export const PATCH = writeRoute(taxRuleActionSchema, (input, session) => changeTaxRule(db, session.userId, input));
