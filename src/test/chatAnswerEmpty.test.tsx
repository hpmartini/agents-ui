// An answer without text draws no bubble; its failure and its steps stay
import React from 'react';
import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithAgents } from './agents';
import { groupAnswers, type ChatAnswer, type ChatMessage } from '../utils/chatEvents';
import { ChatItemView } from '../components/AgentsView/Chat/ChatMessages';

const answerOf = (blocks: ChatMessage extends infer M ? (M extends { blocks: infer B } ? B : never) : never, result?: ChatMessage) =>
  groupAnswers([
    { kind: 'assistant', key: 'a1', streaming: false, ts: 1, blocks },
    ...(result ? [result] : []),
  ] as ChatMessage[])[0] as ChatAnswer;
const failed = {
  kind: 'result',
  key: 'r1',
  ok: false,
  subtype: 'error_during_execution',
  durationMs: 1000,
} as unknown as ChatMessage;
const tool = [{ type: 'tool', id: 'x', name: 'Bash', input: {} }] as never;

const show = (answer: ChatAnswer, showSteps = false) =>
  renderWithAgents(
    <ChatItemView item={answer} showSteps={showSteps} harness="omp" model={null} />
  );

describe('an answer without text', () => {
  it('draws no bubble for tool steps alone', () => {
    const { container } = show(answerOf(tool));
    expect(container.querySelector('article')).toBeNull();
  });
  it('draws the failure mark of a failed turn', () => {
    const { container } = show(answerOf([], failed));
    expect(container.querySelector('article')).not.toBeNull();
  });
  it('shows the tool steps when steps are shown', () => {
    const { container } = show(answerOf(tool), true);
    expect(container.querySelector('article')).not.toBeNull();
    expect(screen.getByText(/Bash/)).toBeTruthy();
  });
});
