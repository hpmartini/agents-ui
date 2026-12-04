/** The chat log keeps this much height while the composer grows (short stacked panes) */
const MAIN_LOG_ROOM = 100;

/** Composer at most 40 % of the pane, and the chat log keeps MAIN_LOG_ROOM */
export const composerMaxHeight = (el: HTMLTextAreaElement) => {
  const pane = el.closest('[data-chat-pane]');
  const byPane = (pane?.clientHeight ?? window.innerHeight) * 0.4;
  // the log of the tab on screen: a hidden panel's log has no height
  const log = [...(pane?.querySelectorAll('[role="log"]') ?? [])].find(
    (l) => !l.closest('[data-thread-panel].hidden')
  );
  if (!pane || !log) return byPane;
  // field + log share the free height: what the field takes, the log loses; content
  // already past the pane's bottom (pane just got shorter) comes off as well
  const overflow = Math.max(0, pane.scrollHeight - pane.clientHeight);
  return Math.min(byPane, el.offsetHeight + log.clientHeight - MAIN_LOG_ROOM - overflow);
};
