// The thread's origin card stands in for the transcript bubble that carries the same request
import React from 'react';
import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithAgents } from './agents';
import { groupAnswers, type ChatMessage } from '../utils/chatEvents';
import { ChatTagsContext } from '../components/AgentsView/Chat/ChatMessages';
import { ThreadLog } from '../components/AgentsView/Chat/ChatThreads';
import { threadTag, type ChatThread } from '../utils/chatThreads';

const TAG = threadTag({ project: 'Shop', task: 'Checkout' });
const messages: ChatMessage[] = [
  { kind: 'user', key: 'h20:u1', text: `${TAG}\nhow far is the checkout?`, ts: 2 },
  { kind: 'assistant', key: 'a1', streaming: false, ts: 3, blocks: [{ type: 'text', text: 'Done.' }] },
];
const items = groupAnswers(messages);

const log = (origin: ChatThread['origin']) =>
  renderWithAgents(
    <ChatTagsContext.Provider value={new Set([TAG])}>
      <ThreadLog
        items={items}
        threads={[]}
        byThread={new Map()}
        onOpenThread={() => {}}
        showSteps={false}
        harness="claude"
        model={null}
        origin={origin}
      />
    </ChatTagsContext.Provider>
  );

describe('the origin replaces its duplicate bubble', () => {
  it('by the routing key the server sends (page prefix stripped)', () => {
    log({ text: 'how far is the checkout?', at: 2, from: 'user', entryKey: 'u1' });
    expect(screen.getAllByText('how far is the checkout?')).toHaveLength(1);
    expect(document.querySelector('[data-thread-origin]')).toBeTruthy();
  });

  it('without a key by the text of the first message', () => {
    log({ text: 'how far is the checkout?', at: 2, from: 'user' });
    expect(screen.getAllByText('how far is the checkout?')).toHaveLength(1);
  });

  it('an origin that is not in the transcript leaves every bubble', () => {
    log({ text: 'something else', at: 2, from: 'user' });
    expect(screen.getByText('something else')).toBeTruthy();
    expect(screen.getByText('how far is the checkout?')).toBeTruthy();
  });
});
