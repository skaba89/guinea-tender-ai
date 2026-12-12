// Shared by the server and the page: no server-only import here.
export const vaultKinds = {
  rccm: 'RCCM',
  nif: 'NIF',
  attestation_fiscale: 'Attestation fiscale',
  attestation_sociale: 'Attestation sociale',
  certification: 'Certification',
  reference: 'Référence / attestation de bonne exécution',
  justificatif: 'Autre justificatif',
} as const;
export type VaultKind = keyof typeof vaultKinds;
export const vaultKindIds = Object.keys(vaultKinds) as [VaultKind, ...VaultKind[]];
export const MAX_VAULT_FILE_BYTES = 10 * 1024 * 1024;
