import type { ChatMessage } from './chatEvents';

/** A `<select>` of omp's ask form: the label of its question and the options in order */
export interface AskSelect {
  label: string;
  options: string[];
}

const words = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();

/**
 * The selects of the ask form that waits for an answer. omp's terminal box shows only the
 * current value of a dropdown; the whole form is in the arguments of the `ask` call (its `html`),
 * which the call's result closes. Empty when the newest ask was answered or has no form.
 */
export function openAskSelects(messages: ChatMessage[]): AskSelect[] {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.kind !== 'assistant') continue;
    for (let j = m.blocks.length - 1; j >= 0; j--) {
      const b = m.blocks[j];
      if (b?.type !== 'tool' || b.name !== 'ask') continue;
      if (b.result !== undefined || typeof b.input.html !== 'string') return [];
      const doc = new DOMParser().parseFromString(b.input.html, 'text/html');
      return [...doc.querySelectorAll('select')].map((select) => {
        const around = select.closest('label');
        const legend = select.closest('fieldset')?.querySelector('legend');
        let label = '';
        if (around) {
          const copy = around.cloneNode(true) as HTMLElement;
          copy.querySelectorAll('select').forEach((x) => x.remove());
          label = words(copy.textContent);
        }
        label ||= words(legend?.textContent) || select.getAttribute('name') || '';
        return {
          label,
          options: [...select.options].map((o) => words(o.textContent) || o.value),
        };
      });
    }
  }
  return [];
}
