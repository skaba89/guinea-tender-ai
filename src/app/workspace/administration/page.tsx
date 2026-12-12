import { redirect } from 'next/navigation';

// The inventory typed by hand is replaced by the vault, which holds the files themselves.
export default function Page() { redirect('/workspace/vault'); }
