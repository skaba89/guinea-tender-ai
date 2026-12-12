import { z } from 'zod';
import { memoirSections } from '@/lib/bid-sections';
import { db } from '@/lib/db';
import { daoAssistantEnabled, gatewayChat, GatewayError, MAX_ANSWER_TOKENS } from '@/lib/dsig-gateway';
import { memoirPrompt, readProposal } from '@/lib/memoir-assistant';
import { memoirFailure, readMemoir } from '@/lib/memoir-workspace';
import { HttpError, writeRoute } from '@/lib/tenant-route';
import { withTenant } from '@/lib/tenant-scope';
import { reserveCompanyUsage } from '@/lib/usage-reservation';

export const dynamic = 'force-dynamic';
const id = z.string().trim().min(1).max(200);
const schema = z.object({ companyId: id, bidDraftId: id, sectionKey: z.enum(memoirSections.map(section => section.key)), contentIds: z.array(id).min(1).max(20) }).strict();
const failures = { not_configured: 'L’assistant n’est pas configuré.', unavailable: 'L’assistant ne répond pas.', busy: 'L’assistant est occupé. Réessayez dans une minute.', timeout: 'L’assistant a mis trop de temps à répondre.', invalid_answer: 'L’assistant a renvoyé une réponse inutilisable.' };

/** Proposes a text for a section. Nothing is saved: the person edits it, then saves it. */
export const POST = writeRoute(schema, async (input, { userId }) => {
  if (!daoAssistantEnabled()) throw new HttpError(503, failures.not_configured, { code: 'assistant_unavailable' });
  const memoir = await memoirFailure(withTenant(db, userId, input.companyId, 'bid:write', tx => readMemoir(tx, input.companyId, input.bidDraftId)));
  const sources = input.contentIds.flatMap(contentId => memoir.contents.filter(content => content.id === contentId)).map(content => ({ contentId: content.id, title: content.title, text: content.text }));
  if (sources.length === 0) throw new HttpError(422, 'Choisissez au moins un contenu approuvé de la bibliothèque.', { code: 'no_source' });
  const title = memoirSections.find(section => section.key === input.sectionKey)?.title ?? input.sectionKey;
  const { prompt, passages, omitted } = memoirPrompt(title, memoir.requirements.map(item => item.title), sources);

  const quota = await reserveCompanyUsage(db, input.companyId, 'monthlyAiRuns');
  if (!quota.allowed) throw new HttpError(quota.reason === 'quota_exhausted' ? 429 : 403, 'Le quota d’analyses par IA est atteint ou l’abonnement est inactif.', { code: 'quota' });
  const answer = await gatewayChat(prompt, MAX_ANSWER_TOKENS).catch(error => {
    if (error instanceof GatewayError) throw new HttpError(503, failures[error.code], { code: 'assistant_failed' });
    throw error;
  });
  const proposal = readProposal(answer.text, passages);
  if (!proposal) throw new HttpError(502, 'L’assistant n’a retenu aucun passage utilisable. Insérez vous-même les extraits voulus.', { code: 'unusable_answer' });
  return { ...proposal, model: answer.model, elapsedMs: answer.elapsedMs, omitted };
});
