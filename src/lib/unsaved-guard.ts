import { useEffect } from 'react';

export const confirmLoss = () => window.confirm('Des modifications ne sont pas enregistrées et seront perdues. Continuer sans enregistrer ?');

/** Asks before a link of the application, a reload or the closing of the tab loses a text being written. */
export function useUnsavedGuard(unsaved: boolean) {
  useEffect(() => {
    if (!unsaved) return;
    const leave = (event: BeforeUnloadEvent) => event.preventDefault();
    const follow = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
      // Another tab keeps this page open, another site goes through `beforeunload`, an anchor stays here.
      if (!link || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      if ((link.target && link.target !== '_self') || link.hasAttribute('download') || link.origin !== window.location.origin) return;
      if (link.pathname === window.location.pathname && link.search === window.location.search && link.hash) return;
      if (confirmLoss()) return;
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener('beforeunload', leave);
    // On the window and in the capture phase: before the router follows the link.
    window.addEventListener('click', follow, true);
    return () => { window.removeEventListener('beforeunload', leave); window.removeEventListener('click', follow, true); };
  }, [unsaved]);
}
