// An agent's answer is a card again (regression of af302e1, Orkumo rc.88): a framed box with a
// header and footer row, while the prose keeps its 60ch reading column
import React from 'react';
import { describe, expect, it } from 'vitest';
import { renderWithAgents } from './agents';
import { groupAnswers, type ChatAnswer, type ChatMessage } from '../utils/chatEvents';
import { ChatItemView } from '../components/AgentsView/Chat/ChatMessages';

const answer = groupAnswers([
  {
    kind: 'assistant',
    key: 'a1',
    streaming: false,
    ts: 1,
    blocks: [
      { type: 'text', text: '- **Disk:** 41 GB free\n\nDecide:\n\n1. Restart? Recommended: yes' },
    ],
  },
  { kind: 'result', key: 'r1', ok: true, subtype: 'success', durationMs: 202000 },
] as unknown as ChatMessage[])[0] as ChatAnswer;

describe('answer card', () => {
  it('frames the answer: border and surface on the card, header and footer separated', () => {
    const { container } = renderWithAgents(
      <ChatItemView item={answer} showSteps={false} harness="Claude Code" model="claude-opus-5-5" />
    );
    const card = container.querySelector('article')!;
    expect(card).not.toBeNull();
    expect(card.className).toMatch(/\bborder\b/);
    expect(card.className).toMatch(/\brounded-lg\b/);
    expect(card.className).toMatch(/\bbg-gray-900\/40\b/);
    expect(card.querySelector('header')!.className).toMatch(/\bborder-b\b/);
    expect(card.querySelector('footer')!.className).toMatch(/\bborder-t\b/);
  });
});
