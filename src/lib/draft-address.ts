/** Address of a page opened on one bid. The memoir, compliance and dossier pages share this parameter. */
export const withDraft = (path: string, draftId: string | null) => draftId ? `${path}?draft=${encodeURIComponent(draftId)}` : path;

/** Keeps the chosen bid in the address, so that a reload, a bookmark or a step link finds it again. */
export const rememberDraft = (draftId: string | null) => window.history.replaceState(null, '', withDraft(window.location.pathname, draftId));
