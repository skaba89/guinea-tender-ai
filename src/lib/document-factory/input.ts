import { z } from 'zod';
import { priceScheduleSchema } from '../bpu-dqe';

const id = z.string().min(1).max(200), text = z.string().max(2000);

/** What the person types for the letter. Nothing is filled in for them. */
export const letterSchema = z.object({
  signatoryName: z.string().trim().max(150),
  signatoryRole: z.string().trim().max(150),
  place: z.string().trim().max(100),
  validityDays: z.number().int().min(1).max(730).nullable(),
}).strict();

/**
 * Everything a document is made of, frozen when the person asks for it. The worker reads
 * nothing else but the vault files named here, so a document always matches one reading
 * of the bid, and the worker needs no access to offers or internal costs. Strict at every
 * level: an internal cost added by mistake is an error, not a leak.
 */
export const factoryInputSchema = z.object({
  requestedAt: z.iso.datetime(),
  company: z.object({ legalName: text, country: z.string().max(2) }).strict(),
  bid: z.object({
    id, title: text, stage: z.string().max(40), version: z.number().int().positive(),
    /** The version a reviewer approved; null while the bid is not approved. */
    approvedVersion: z.number().int().positive().nullable(), approvedAt: z.iso.datetime().nullable(),
  }).strict(),
  tender: z.object({ title: text, issuer: text, reference: text, deadlineAt: z.iso.datetime({ offset: true }).nullable(), demo: z.boolean() }).strict(),
  sections: z.array(z.object({ key: id, title: text, body: z.string().max(40_000), validated: z.boolean(), version: z.number().int().positive(), unverified: z.array(z.string()) }).strict()).max(100),
  missingSections: z.array(text).max(20),
  /** Written, not validated, and therefore left out of a complete dossier: named, never dropped in silence. */
  leftOutSections: z.array(text).max(100).default([]),
  requirements: z.array(z.object({ title: text, quote: z.string().max(10_000), page: z.number().int(), mandatory: z.enum(['yes', 'no', 'unknown']), validated: z.boolean(), answeredIn: z.array(text),
    /** The decision recorded in the compliance matrix, and the piece that supports it. The reviewer's note stays internal. */
    compliance: z.enum(['met', 'unmet', 'unknown']).default('unknown'), evidence: text.nullable().default(null),
  }).strict()).max(1000),
  schedule: priceScheduleSchema.nullable(),
  letter: letterSchema,
  pieces: z.array(z.object({
    documentId: id, versionId: id, version: z.number().int().positive(), keyId: id, kind: id, label: text, fileName: text, sha256: z.string().regex(/^[a-f0-9]{64}$/),
    sizeBytes: z.number().int().positive(), expiresOn: z.string().nullable(), validity: z.string().max(40),
  }).strict()).max(60),
}).strict();
export type FactoryInput = z.infer<typeof factoryInputSchema>;
