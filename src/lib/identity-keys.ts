import { HttpError } from './tenant-route';

/** Keys used where an account is opened. Same activation rule as the login route. */
export function identityKeys() {
  const mfa = process.env.MFA_ENCRYPTION_KEY_HEX ?? '', rate = process.env.LOGIN_RATE_KEY_HEX ?? '';
  const valid = [mfa, rate].every(value => /^[a-fA-F0-9]{64}$/.test(value)) && mfa.toLowerCase() !== rate.toLowerCase();
  if (process.env.ENABLE_PILOT_LOGIN !== 'true' || !valid) throw new HttpError(503, 'La connexion n’est pas activée sur ce serveur.');
  return { mfa: Buffer.from(mfa, 'hex'), rate: Buffer.from(rate, 'hex') };
}
