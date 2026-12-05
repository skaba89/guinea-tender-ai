import { z } from 'zod';
const label = z.string().trim().min(1).max(200);
const country = z.string().regex(/^[A-Z]{2}$/);
export const companyProfileSchema = z.object({
  legalName: label,
  country,
  sectors: z.array(label).min(1).max(50),
  skills: z.array(label).max(200),
  operatingCountries: z.array(country).min(1).max(60),
  references: z.array(z.object({ title: label, evidenceId: label }).strict()).max(100),
}).strict();
export type CompanyProfile = z.infer<typeof companyProfileSchema>;
