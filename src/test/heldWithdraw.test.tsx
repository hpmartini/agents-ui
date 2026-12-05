// @vitest-environment jsdom
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { ThreadLog } from '../components/AgentsView/Chat/ChatThreads';
import type { AgentsTransport } from '../transport';
import { renderWithAgents, testTransport } from './agents';

const held = [
  { id: 'm-1', text: 'first held message' },
  { id: 'm-2', text: 'second held message' },
];

function mount(
  withdrawHeld?: (id: string) => Promise<{ ok: boolean; state: string }>,
  canWithdrawHeld: boolean | 'absent' = true
) {
  const messaging = {
    replyToAgent: vi.fn(),
    sendToPane: vi.fn(),
    stopPane: vi.fn(),
    ...(withdrawHeld ? { withdrawHeld } : {}),
    ...(canWithdrawHeld === 'absent' ? {} : { canWithdrawHeld }),
  } as unknown as NonNullable<AgentsTransport['messaging']>;
  return renderWithAgents(
    <ThreadLog
      items={[]}
      threads={[]}
      byThread={new Map()}
      onOpenThread={vi.fn()}
      showSteps={false}
      harness="claude"
      model={null}
      held={held}
    />,
    { transport: testTransport({ messaging }) }
  );
}

describe('Withdraw on a held bubble', () => {
  it('offers no button when the transport cannot withdraw', () => {
    mount();
    expect(screen.getByText('first held message')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Withdraw/ })).toBeNull();
  });

  it('offers no button when the transport cannot prove the owner (flag false or absent)', () => {
    for (const can of [false, 'absent' as const]) {
      const view = mount(
        vi.fn(async () => ({ ok: true, state: 'withdrawn' })),
        can
      );
      expect(screen.getByText('first held message')).toBeTruthy();
      expect(screen.queryByRole('button', { name: /Withdraw/ })).toBeNull();
      view.unmount();
    }
  });

  it('withdraws one message: its bubble disappears, the other stays', async () => {
    const withdrawHeld = vi.fn(async () => ({ ok: true, state: 'withdrawn' }));
    mount(withdrawHeld);
    fireEvent.click(
      screen.getByRole('button', { name: 'Withdraw the held message: first held message' })
    );
    expect(withdrawHeld).toHaveBeenCalledWith('m-1');
    await waitFor(() => expect(screen.queryByText('first held message')).toBeNull());
    expect(screen.getByText('second held message')).toBeTruthy();
  });

  it('keeps the bubble and says why when the server refuses', async () => {
    mount(vi.fn(async () => ({ ok: false, state: 'in-flight' })));
    fireEvent.click(screen.getAllByRole('button', { name: /Withdraw the held message/ })[0]);
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/Too late/));
    expect(screen.getByText('first held message')).toBeTruthy();
  });

  it('keeps the bubble and shows the error when the request fails', async () => {
    mount(
      vi.fn(async () => {
        throw new Error('offline');
      })
    );
    fireEvent.click(screen.getAllByRole('button', { name: /Withdraw the held message/ })[0]);
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('offline'));
    expect(screen.getByText('first held message')).toBeTruthy();
  });
});
