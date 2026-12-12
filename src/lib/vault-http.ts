import type { NextRequest } from 'next/server';
import type { z } from 'zod';
import { readBoundedUpload } from './bounded-form';
import { assertSameOrigin, failure, HttpError, reply, requireSession } from './tenant-route';
import { readVaultConfig, type VaultConfig } from './vault-keyring';
import { MAX_VAULT_FILE_BYTES } from './vault-kinds';

export function requireVault(): VaultConfig {
  let config: VaultConfig | null = null;
  try { config = readVaultConfig(); } catch (error) { console.error('Vault configuration:', error instanceof Error ? error.message : 'invalid'); }
  if (!config) throw new HttpError(503, 'Le coffre-fort n’est pas configuré sur ce serveur.');
  return config;
}

type Upload = { name: string; bytes: Buffer };

/** Multipart counterpart of writeRoute, for the two routes that receive a file. */
export function uploadRoute<S extends z.ZodType>(schema: S, handler: (config: VaultConfig, userId: string, input: z.infer<S>, file: Upload) => Promise<unknown>) {
  return async (request: NextRequest) => {
    try {
      assertSameOrigin(request);
      const session = await requireSession(request);
      const config = requireVault();
      const { data, file } = await readBoundedUpload(request, MAX_VAULT_FILE_BYTES);
      const parsed = schema.safeParse(data);
      if (!parsed.success) throw new HttpError(400, 'Informations invalides : vérifiez les champs et les dates.');
      return reply(await handler(config, session.userId, parsed.data, file), 201);
    } catch (error) { return failure(error); }
  };
}
