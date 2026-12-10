/** A key typed in a modal dialog (the host's settings and their shortcut recorder) is the dialog's */
export const inModalDialog = (target: EventTarget | null): boolean =>
  target instanceof Element && !!target.closest('[aria-modal="true"]');
