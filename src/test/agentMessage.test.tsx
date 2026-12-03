// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { agentMessage } from '../utils/chatEvents';
import { ChatTagsContext, UserMessage } from '../components/AgentsView/Chat/ChatMessages';
import { ViewActionsContext } from '../viewActions';
import { renderWithAgents } from './agents';

describe('message from another agent (orkumo send)', () => {
  it('reads the sender line: id and name, id only, unknown sender, none', () => {
    expect(agentMessage('[from agent omp-u3 "playmaker" via orkumo send]\n\nbitte prüfen')).toEqual(
      {
        id: 'omp-u3',
        name: 'playmaker',
        body: 'bitte prüfen',
      }
    );
    expect(agentMessage('[from agent abc-1 via orkumo send]\n\nhi')).toEqual({
      id: 'abc-1',
      name: null,
      body: 'hi',
    });
    expect(agentMessage('[via orkumo send, sender unknown]\n\nhi')).toEqual({
      id: null,
      name: null,
      body: 'hi',
    });
    expect(agentMessage('mach [from agent x via orkumo send] weiter')).toBeNull();
  });

  it('still reads the German sender line of older transcripts', () => {
    expect(agentMessage('[von Agent omp-u3 „playmaker“ via orkumo send]\n\nhi')).toEqual({
      id: 'omp-u3',
      name: 'playmaker',
      body: 'hi',
    });
    expect(agentMessage('[von Agent abc-1 via orkumo send]\n\nhi')?.id).toBe('abc-1');
    expect(agentMessage('[via orkumo send, Absender unbekannt]\n\nhi')?.body).toBe('hi');
  });

  it("renders as the agent's bubble with a link to it, not as the user's", () => {
    const openAgent = vi.fn();
    const { container } = renderWithAgents(
      <ViewActionsContext.Provider value={{ openAgent }}>
        <UserMessage text={'[from agent omp-u3 "playmaker" via orkumo send]\n\nbitte prüfen'} />
      </ViewActionsContext.Provider>
    );
    expect(container.querySelector('[data-agent-message]')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'playmaker' }));
    expect(openAgent).toHaveBeenCalledWith('omp-u3');
    expect(screen.getByText('bitte prüfen')).toBeTruthy();
    expect(screen.queryByText(/from agent/)).toBeNull();
  });

  it('outside the view the sender is plain text', () => {
    renderWithAgents(
      <UserMessage text={'[from agent omp-u3 "playmaker" via orkumo send]\n\nbitte prüfen'} />
    );
    expect(screen.getByText('playmaker').tagName).toBe('SPAN');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('own prompts stay the user bubble', () => {
    const { container } = renderWithAgents(<UserMessage text="eigener prompt" />);
    expect(container.querySelector('[data-agent-message]')).toBeNull();
    expect(screen.getByText('eigener prompt')).toBeTruthy();
  });
});

describe('own message with a slash command', () => {
  it('a skill called with text: the command as a chip, the text after it', () => {
    renderWithAgents(
      <UserMessage
        text={'/demo-skills:retro Dann musst du das prüfen!!!!\n\nUnd messen, ob es wirkt.'}
      />
    );
    expect(document.querySelector('[data-command]')?.textContent).toBe('/demo-skills:retro');
    expect(screen.getByText(/Dann musst du das prüfen!!!!/).textContent).toContain(
      'Und messen, ob es wirkt.'
    );
  });

  it("omp's /skill: line with the text on the next line; a path is no command", () => {
    renderWithAgents(<UserMessage text={'/skill:impeccable \nUpdate: die Screens'} />);
    expect(document.querySelector('[data-command]')?.textContent).toBe('/skill:impeccable');
    expect(screen.getByText(/Update: die Screens/)).toBeTruthy();
    renderWithAgents(<UserMessage text="/Users/anna/notiz.md erklär das" />);
    expect(document.querySelectorAll('[data-command]')).toHaveLength(1);
  });
});

describe('a held message of another agent', () => {
  it('shows the sender like a delivered one, not the raw header line', () => {
    renderWithAgents(
      <ChatTagsContext.Provider value={new Set(['[Thread: Shop · Checkout]'])}>
        <UserMessage
          queued
          text={'[from agent omp-u3 "playmaker" via orkumo send]\n[Thread: Shop · Checkout]\nbitte prüfen'}
        />
      </ChatTagsContext.Provider>
    );
    expect(screen.queryByText(/via orkumo send/)).toBeNull();
    expect(screen.getByText('playmaker')).toBeTruthy();
    expect(screen.getByText('bitte prüfen')).toBeTruthy();
  });
});
