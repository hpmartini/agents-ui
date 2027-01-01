/**
 * What a chat is doing, derived from its messages (#189 follow-up): the plan (TaskCreate /
 * TaskUpdate / TodoWrite), background shells, sub-agents and the steps of the running turn.
 */
import type { ChatBlock, ChatMessage } from './chatEvents';
import type { AgentSession } from '../types';

type ToolBlock = Extract<ChatBlock, { type: 'tool' }>;

const toolBlocks = (messages: ChatMessage[]): ToolBlock[] =>
  messages.flatMap((m) =>
    m.kind === 'assistant' ? m.blocks.filter((b): b is ToolBlock => b?.type === 'tool') : []
  );

export interface PlanItem {
  id: string;
  subject: string;
  status: 'pending' | 'in_progress' | 'completed';
}

const asStatus = (v: unknown): PlanItem['status'] | null =>
  v === 'pending' || v === 'in_progress' || v === 'completed' ? v : null;

/** Latest plan state; TaskCreate ids come from the result ("Task #3 created"), else in order */
export function chatPlan(messages: ChatMessage[]): PlanItem[] {
  let items: PlanItem[] = [];
  let seq = 0;
  for (const b of toolBlocks(messages)) {
    if (b.name === 'TodoWrite' && Array.isArray(b.input.todos)) {
      items = (b.input.todos as Record<string, unknown>[]).map((t, i) => ({
        id: `${i + 1}`,
        subject: String(t.content ?? t.subject ?? ''),
        status: asStatus(t.status) ?? 'pending',
      }));
    } else if (b.name === 'TaskCreate') {
      const id = b.result?.match(/Task #(\S+?) created/)?.[1] ?? String(++seq);
      seq = Math.max(seq, Number(id) || seq);
      items = [...items, { id, subject: String(b.input.subject ?? ''), status: 'pending' }];
    } else if (b.name === 'TaskUpdate') {
      const id = String(b.input.taskId ?? '');
      if (b.input.status === 'deleted') {
        items = items.filter((t) => t.id !== id);
        continue;
      }
      items = items.map((t) =>
        t.id !== id
          ? t
          : {
              ...t,
              status: asStatus(b.input.status) ?? t.status,
              subject: typeof b.input.subject === 'string' ? b.input.subject : t.subject,
            }
      );
    }
  }
  return items;
}

/** Reported ends plus tasks the agent stopped itself (TaskStop / KillShell send no notification) */
export function endedIds(messages: ChatMessage[], ended: string[]): Set<string> {
  const ids = new Set(ended);
  for (const b of toolBlocks(messages))
    if ((b.name === 'TaskStop' || b.name === 'KillShell') && b.result !== undefined && !b.isError)
      ids.add(String(b.input.task_id ?? b.input.shell_id ?? ''));
  return ids;
}

/** A background shell: a Bash call the CLI ran in the background */
interface ShellCall {
  /** The id the CLI reports: what its output is fetched by */
  id: string;
  command: string;
  description: string;
  /** The message the call is in: its place in the transcript and when it was written */
  index: number;
  ts: number;
  block: ToolBlock;
}

/** Every background shell of a chat, ended or not */
function shellCalls(messages: ChatMessage[]): ShellCall[] {
  const calls: ShellCall[] = [];
  messages.forEach((m, i) => {
    if (m.kind !== 'assistant') return;
    for (const b of m.blocks) {
      if (b?.type !== 'tool' || b.name !== 'Bash' || !b.input.run_in_background) continue;
      const id = b.result?.match(/running in background with ID: (\w+)/)?.[1];
      if (!id) continue;
      calls.push({
        id,
        command: String(b.input.command ?? ''),
        description: String(b.input.description ?? ''),
        index: i,
        ts: m.ts ?? 0,
        block: b,
      });
    }
  });
  return calls;
}

/** A sub-agent: an Agent or Task call */
interface AgentCall {
  type: string;
  description: string;
  index: number;
  ts: number;
  block: ToolBlock;
}

/** Every sub-agent call of a chat, ended or not */
function agentCalls(messages: ChatMessage[]): AgentCall[] {
  const calls: AgentCall[] = [];
  messages.forEach((m, i) => {
    if (m.kind !== 'assistant') return;
    for (const b of m.blocks) {
      if (b?.type !== 'tool' || (b.name !== 'Agent' && b.name !== 'Task')) continue;
      calls.push({
        type: String(b.input.subagent_type ?? 'agent'),
        description: String(b.input.description ?? ''),
        index: i,
        ts: m.ts ?? 0,
        block: b,
      });
    }
  });
  return calls;
}

/** A monitor (the Monitor tool): a background watch that reports events until its source ends */
interface MonitorCall {
  /** The task id of its receipt ("Monitor started (task b1x, …)"), else the tool id */
  id: string;
  command: string;
  description: string;
  index: number;
  ts: number;
  block: ToolBlock;
}

/** Every monitor of a chat, ended or not */
function monitorCalls(messages: ChatMessage[]): MonitorCall[] {
  const calls: MonitorCall[] = [];
  messages.forEach((m, i) => {
    if (m.kind !== 'assistant') return;
    for (const b of m.blocks) {
      if (b?.type !== 'tool' || b.name !== 'Monitor') continue;
      calls.push({
        id: b.result?.match(/Monitor started \(task (\w+)/)?.[1] ?? b.id,
        command: String(b.input.command ?? ''),
        description: String(b.input.description ?? ''),
        index: i,
        ts: m.ts ?? 0,
        block: b,
      });
    }
  });
  return calls;
}

export interface ChatShell {
  id: string;
  command: string;
  description: string;
}

/** Background shells still running: started by Bash `run_in_background`, no end reported yet */
export function chatShells(messages: ChatMessage[], ended: string[] = []): ChatShell[] {
  const over = endedIds(messages, ended);
  return shellCalls(messages)
    .filter((c) => !over.has(c.id))
    .map((c) => ({ id: c.id, command: c.command, description: c.description }));
}

export interface ChatSubagent {
  toolId: string;
  type: string;
  description: string;
  done: boolean;
  isError: boolean;
}

/**
 * A background agent's result is only its launch receipt: it ends with its <task-notification>,
 * named by tool-use id or (without one, e.g. after a resume) by the receipt's agentId
 */
function agentDone(b: ToolBlock, ended: Set<string>): boolean {
  if (b.result === undefined) return ended.has(b.id);
  const receipt = String(b.result);
  if (!/^Async agent launched/.test(receipt)) return true;
  const agentId = receipt.match(/agentId: (\w+)/)?.[1];
  return ended.has(b.id) || (!!agentId && ended.has(agentId));
}

export function chatSubagents(messages: ChatMessage[], ended: string[] = []): ChatSubagent[] {
  const over = endedIds(messages, ended);
  return agentCalls(messages).map((c) => ({
    toolId: c.block.id,
    type: c.type,
    description: c.description,
    done: agentDone(c.block, over),
    isError: c.block.isError === true,
  }));
}

/** What a pill shows: its kind, its name and where it stands */
export interface ChatPill {
  /** Shell or monitor task id (the one the CLI reports) or sub-agent tool id: what the detail card opens */
  id: string;
  kind: 'shell' | 'subagent' | 'monitor';
  /** What the pill shows: the description, or the command of a shell without one */
  name: string;
  /** The whole text behind the name: the pill's title attribute */
  title: string;
  /** The description as the tool call gives it */
  description: string;
  /** running, working, done or failed */
  status: 'running' | 'working' | 'done' | 'failed';
  /** ms since it started, 0 when the transcript says nothing */
  startedAt: number;
  /** Steps so far: the tool and thinking blocks of a sub-agent */
  steps: number;
  /** The shell or monitor command */
  command: string;
  /** The sub-agent type */
  agentType: string;
  /** The tool and thinking blocks of a sub-agent, in order */
  blocks: ChatBlock[];
  /** What the work ended with, empty while it runs */
  result: string;
  /** The turn the user is in: its finished pills wait here until the next turn starts */
  current: boolean;
}

/** The word that says where a pill stands: "running", "working", "done", "failed" */
export type PillStatus = ChatPill['status'];

/** The last words of a sub-agent: its final answer */
/** Newest text of a sub-agent, '' while it has written none */
export function lastText(blocks: ChatBlock[]): string {
  for (let i = blocks.length - 1; i >= 0; i--) {
    const b = blocks[i];
    if (b?.type === 'text' && b.text.trim()) return b.text.trim();
  }
  return '';
}

/** A shell command as a short name: its first line */
function shortCommand(command: string): string {
  const line = command.split('\n')[0].trim();
  return line.length > 60 ? `${line.slice(0, 59)}…` : line;
}

/**
 * The turn the user is in: the messages after the last prompt of theirs. Without a prompt there
 * is no turn yet, so nothing of it counts as current.
 */
function currentTurnFrom(messages: ChatMessage[]): number {
  let from = -1;
  messages.forEach((m, i) => {
    if (m.kind === 'user') from = i + 1;
  });
  return from;
}

/**
 * The background work of a chat as pills: what runs, what finished. A shell is a background Bash
 * call (the id the CLI reports), a sub-agent an Agent or Task call (its tool id). A finished pill
 * stays in the row while the user is in the turn it belongs to.
 */
export function chatPills(
  messages: ChatMessage[],
  sub: Record<string, ChatBlock[]> = {},
  endedTasks: string[] = []
): ChatPill[] {
  const over = endedIds(messages, endedTasks);
  const from = currentTurnFrom(messages);
  const pills: ChatPill[] = [];
  for (const c of shellCalls(messages)) {
    const failed = c.block.isError === true;
    pills.push({
      id: c.id,
      kind: 'shell',
      name: c.description || shortCommand(c.command),
      title: c.description || c.command,
      description: c.description,
      status: failed ? 'failed' : over.has(c.id) ? 'done' : 'running',
      startedAt: c.ts,
      steps: 0,
      command: c.command,
      agentType: '',
      blocks: [],
      result: '',
      current: from >= 0 && c.index >= from,
    });
  }
  for (const c of monitorCalls(messages)) {
    pills.push({
      id: c.id,
      kind: 'monitor',
      name: c.description || shortCommand(c.command),
      title: c.description || c.command,
      description: c.description,
      status: c.block.isError === true ? 'failed' : over.has(c.id) ? 'done' : 'running',
      startedAt: c.ts,
      steps: 0,
      command: c.command,
      agentType: '',
      blocks: [],
      result: '',
      current: from >= 0 && c.index >= from,
    });
  }
  for (const c of agentCalls(messages)) {
    const blocks = sub[c.block.id] ?? [];
    const steps = blocks.filter((x) => x?.type === 'tool' || x?.type === 'thinking').length;
    const failed = c.block.isError === true;
    const done = agentDone(c.block, over);
    const receipt = String(c.block.result ?? '');
    const launched = /^Async agent launched/.test(receipt);
    pills.push({
      id: c.block.id,
      kind: 'subagent',
      name: c.description || c.type,
      title: c.description || c.type,
      description: c.description,
      status: failed ? 'failed' : done ? 'done' : 'working',
      startedAt: c.ts,
      steps,
      command: '',
      agentType: c.type,
      blocks,
      result: done ? (launched ? lastText(blocks) : receipt) : '',
      current: from >= 0 && c.index >= from,
    });
  }
  // shells first, then monitors, then sub-agents: the order of the row
  const rank = { shell: 0, monitor: 1, subagent: 2 } as const;
  return pills.sort((a, b) => rank[a.kind] - rank[b.kind]);
}

/**
 * Thinking + tool blocks of the current turn. A turn may start without a user message in view
 * (hand-back, task notification, `orkumo send`), so it starts after the last user message, result
 * or final answer (an assistant message without tools ends its turn; the last one may still stream).
 */
export function turnSteps(messages: ChatMessage[]): ChatBlock[] {
  let from = 0;
  messages.forEach((m, i) => {
    const answered =
      m.kind === 'assistant' &&
      i < messages.length - 1 &&
      !m.blocks.some((b) => b?.type === 'tool');
    if (m.kind === 'user' || m.kind === 'result' || answered) from = i + 1;
  });
  return messages
    .slice(from)
    .flatMap((m) => (m.kind === 'assistant' ? m.blocks.filter((b) => b && b.type !== 'text') : []));
}

/**
 * Busy and questions come from the agent's state: a prompt is on its screen, not in its transcript.
 * `busy` only while a turn runs (`working`). `waiting` (own background tasks after the turn) is no
 * question by itself, but its screen may still hold a dialog (`mayAsk`); `asking` is a question
 * the state reports (`needs-input` with `status: waiting`).
 */
export function chatAgentState(agent: AgentSession | null | undefined): {
  busy: boolean;
  asking: boolean;
  mayAsk: boolean;
} {
  const asking = agent?.displayState === 'needs-input' && agent?.status === 'waiting';
  return {
    busy: agent?.displayState === 'working',
    asking,
    mayAsk: asking || agent?.displayState === 'waiting',
  };
}
