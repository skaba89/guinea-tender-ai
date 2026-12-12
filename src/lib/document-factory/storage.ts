import { HttpError } from '../tenant-route';
import { requireVault } from '../vault-http';
import { factoryStorage } from './queue';

export function requireFactoryStorage() {
  const storage = factoryStorage(requireVault());
  if (!storage) throw new HttpError(503, 'La production de documents n’est pas configurée sur ce serveur.');
  return storage;
}
