import type { ChatMessage } from './chatEvents';
/** A `<select>` of omp's ask form: the label of its question and the options in order */
export interface AskSelect {
    label: string;
    options: string[];
}
/**
 * The selects of the ask form that waits for an answer. omp's terminal box shows only the
 * current value of a dropdown; the whole form is in the arguments of the `ask` call (its `html`),
 * which the call's result closes. Empty when the newest ask was answered or has no form.
 */
export declare function openAskSelects(messages: ChatMessage[]): AskSelect[];
