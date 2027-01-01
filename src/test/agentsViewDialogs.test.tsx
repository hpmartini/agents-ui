import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { AgentsView } from '../components/AgentsView/AgentsView';
import { createMockTransport } from '../transports/mock';
import { renderWithAgents } from './agents';
import { mockRow, nav, orkumoHost, orkumoTransport } from './agentsView';

// A-164: functions that did nothing in the packaged app, or could not be left by keyboard

const setup = async () => {
  const mock = createMockTransport([mockRow('alpha')], { latencyMs: 0 });
  const base = orkumoTransport();
  const renameAgent = vi.fn(async () => ({ output: '' }));
  const transport = {
    ...base,
    agents: mock.agents,
    manage: { ...base.manage!, renameAgent },
  } as unknown as typeof base;
  renderWithAgents(
    <AgentsView
      active
      apps={[]}
      nav={nav}
      onOpenView={() => {}}
      prefill={null}
      onPrefillConsumed={() => {}}
    />,
    { transport, host: orkumoHost() }
  );
  const row = (await screen.findAllByText('alpha'))[0].closest('[role="option"]')!;
  return { renameAgent, row };
};

beforeEach(() => {
  localStorage.clear();
  window.HTMLElement.prototype.scrollIntoView = () => {};
  // as in Electron
  vi.stubGlobal('prompt', () => {
    throw new Error('prompt() is not supported.');
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('dialogs of the agents view', () => {
  it('renames a session without window.prompt', async () => {
    const { renameAgent, row } = await setup();
    fireEvent.contextMenu(row);
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Rename' }));
    const dialog = await screen.findByRole('dialog', { name: 'Rename session:' });
    const box = within(dialog).getByRole('textbox');
    expect(box).toHaveValue('alpha');
    fireEvent.change(box, { target: { value: ' beta ' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Rename' }));
    await waitFor(() => expect(renameAgent).toHaveBeenCalledWith('alpha', 'beta'));
    expect(screen.queryByRole('dialog', { name: 'Rename session:' })).toBeNull();
  });

  it('the view settings close with Escape', async () => {
    await setup();
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: /settings/i }));
    const dialog = await screen.findByRole('dialog', { name: 'Agent view settings' });
    fireEvent.keyDown(dialog, { key: 'Escape' });
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Agent view settings' })).toBeNull()
    );
  });

  it('a click beside the large editor keeps the text', async () => {
    await setup();
    fireEvent.click(screen.getByRole('button', { name: /^New task/ }));
    const composer = await screen.findByRole('dialog', { name: 'New task' });
    fireEvent.click(within(composer).getByRole('button', { name: /editor/i }));
    const editor = await screen.findByRole('dialog', { name: /prompt/i });
    fireEvent.change(within(editor).getByRole('textbox'), { target: { value: 'langer Text' } });
    fireEvent.click(editor);
    await waitFor(() =>
      expect(within(composer).getByLabelText('Task description')).toHaveValue('langer Text')
    );
  });
});
