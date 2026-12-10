// The undo step comes from the host (its last topic step): it survives a reload, and after one
// undo the step before is next, so every split or merge stays one click away
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { renderWithAgents, testTransport } from './agents';
import { useChatThreads } from '../components/AgentsView/Chat/ChatThreads';
import type { ChatThreadList } from '../transport';
import type { ChatTopicStep } from '../utils/chatThreads';

const list = (lastOp: ChatTopicStep | null): ChatThreadList => ({
  orchestrator: 'orch',
  tasks: [],
  threads: [],
  topics: { entries: {}, suggestions: [], lastOp },
});

const Pane: React.FC = () => {
  const { step, clearStep, undoStep } = useChatThreads('orch');
  return (
    <div>
      <span data-testid="step">{step ? `${step.kind}:${step.id}` : 'none'}</span>
      <button onClick={clearStep}>close</button>
      <button onClick={() => step && void undoStep?.(step.id)}>undo</button>
    </div>
  );
};

describe('topic undo step from the host', () => {
  it('shows the host last step after a reload; close hides it; undo shows the step before', async () => {
    const merge: ChatTopicStep = { id: 'op-2', kind: 'merge', to: 't-a' };
    const split: ChatTopicStep = { id: 'op-1', kind: 'split', to: 't-b' };
    const transport = testTransport({
      threads: {
        fetchThreads: vi.fn(async () => list(merge)),
        createThread: vi.fn(),
        updateThread: vi.fn(),
        assignTopic: vi.fn(),
        topicSuggestion: vi.fn(),
        undoTopicStep: vi.fn(async () => list(split)),
      },
    });
    renderWithAgents(<Pane />, { transport });
    await waitFor(() => expect(screen.getByTestId('step').textContent).toBe('merge:op-2'));
    await act(async () => fireEvent.click(screen.getByText('undo')));
    expect(transport.threads!.undoTopicStep).toHaveBeenCalledWith('orch', 'op-2');
    expect(screen.getByTestId('step').textContent).toBe('split:op-1');
    fireEvent.click(screen.getByText('close'));
    expect(screen.getByTestId('step').textContent).toBe('none');
  });
});
