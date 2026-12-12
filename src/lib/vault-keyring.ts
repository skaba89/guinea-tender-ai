import { isAbsolute } from 'node:path';

export type VaultConfig = { root: string; currentKeyId: string; keys: ReadonlyMap<string, Buffer> };

/**
 * VAULT_STORAGE_ROOT  absolute private directory
 * VAULT_KEYS          "2026a:<64 hex>,2025b:<64 hex>" — every key still used by a file
 * VAULT_CURRENT_KEY   identifier of the key used for new files
 * Returns null when the vault is not configured; throws when the configuration is
 * wrong, because falling back silently would encrypt files with the wrong key.
 */
export function readVaultConfig(env: Readonly<Record<string, string | undefined>> = process.env): VaultConfig | null {
  const { VAULT_STORAGE_ROOT: root, VAULT_KEYS: list, VAULT_CURRENT_KEY: currentKeyId } = env;
  if (!root && !list && !currentKeyId) return null;
  if (!root || !isAbsolute(root) || !list || !currentKeyId) throw Error('Incomplete vault configuration');
  const keys = new Map<string, Buffer>();
  for (const entry of list.split(',')) {
    const match = /^([a-z0-9][a-z0-9_-]{0,39}):([a-fA-F0-9]{64})$/.exec(entry.trim());
    if (!match || keys.has(match[1])) throw Error('Invalid vault key list');
    keys.set(match[1], Buffer.from(match[2], 'hex'));
  }
  if (!keys.has(currentKeyId)) throw Error('Unknown current vault key');
  return { root, currentKeyId, keys };
}

/** The key identifier is part of the encrypted object's identity, hence authenticated with it. */
export const vaultObjectId = (versionId: string, keyId: string) => `${versionId}.${keyId}`;

export function vaultKey(config: VaultConfig, keyId: string) {
  const key = config.keys.get(keyId);
  if (!key) throw Error('Vault key is not in the keyring');
  return key;
}
