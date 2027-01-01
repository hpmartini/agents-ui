const toolBlocks = (messages) => messages.flatMap((m) => m.kind === 'assistant' ? m.blocks.filter((b) => b?.type === 'tool') : []);
const asStatus = (v) => v === 'pending' || v === 'in_progress' || v === 'completed' ? v : null;
/** Latest plan state; TaskCreate ids come from the result ("Task #3 created"), else in order */
export function chatPlan(messages) {
    let items = [];
    let seq = 0;
    for (const b of toolBlocks(messages)) {
        if (b.name === 'TodoWrite' && Array.isArray(b.input.todos)) {
            items = b.input.todos.map((t, i) => ({
                id: `${i + 1}`,
                subject: String(t.content ?? t.subject ?? ''),
                status: asStatus(t.status) ?? 'pending',
            }));
        }
        else if (b.name === 'TaskCreate') {
            const id = b.result?.match(/Task #(\S+?) created/)?.[1] ?? String(++seq);
            seq = Math.max(seq, Number(id) || seq);
            items = [...items, { id, subject: String(b.input.subject ?? ''), status: 'pending' }];
        }
        else if (b.name === 'TaskUpdate') {
            const id = String(b.input.taskId ?? '');
            if (b.input.status === 'deleted') {
                items = items.filter((t) => t.id !== id);
                continue;
            }
            items = items.map((t) => t.id !== id
                ? t
                : {
                    ...t,
                    status: asStatus(b.input.status) ?? t.status,
                    subject: typeof b.input.subject === 'string' ? b.input.subject : t.subject,
                });
        }
    }
    return items;
}
/** Reported ends plus tasks the agent stopped itself (TaskStop / KillShell send no notification) */
export function endedIds(messages, ended) {
    const ids = new Set(ended);
    for (const b of toolBlocks(messages))
        if ((b.name === 'TaskStop' || b.name === 'KillShell') && b.result !== undefined && !b.isError)
            ids.add(String(b.input.task_id ?? b.input.shell_id ?? ''));
    return ids;
}
/** Every background shell of a chat, ended or not */
function shellCalls(messages) {
    const calls = [];
    messages.forEach((m, i) => {
        if (m.kind !== 'assistant')
            return;
        for (const b of m.blocks) {
            if (b?.type !== 'tool' || b.name !== 'Bash' || !b.input.run_in_background)
                continue;
            const id = b.result?.match(/running in background with ID: (\w+)/)?.[1];
            if (!id)
                continue;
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
/** Every sub-agent call of a chat, ended or not */
function agentCalls(messages) {
    const calls = [];
    messages.forEach((m, i) => {
        if (m.kind !== 'assistant')
            return;
        for (const b of m.blocks) {
            if (b?.type !== 'tool' || (b.name !== 'Agent' && b.name !== 'Task'))
                continue;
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
/** Every monitor of a chat, ended or not */
function monitorCalls(messages) {
    const calls = [];
    messages.forEach((m, i) => {
        if (m.kind !== 'assistant')
            return;
        for (const b of m.blocks) {
            if (b?.type !== 'tool' || b.name !== 'Monitor')
                continue;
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
/** Background shells still running: started by Bash `run_in_background`, no end reported yet */
export function chatShells(messages, ended = []) {
    const over = endedIds(messages, ended);
    return shellCalls(messages)
        .filter((c) => !over.has(c.id))
        .map((c) => ({ id: c.id, command: c.command, description: c.description }));
}
/**
 * A background agent's result is only its launch receipt: it ends with its <task-notification>,
 * named by tool-use id or (without one, e.g. after a resume) by the receipt's agentId
 */
function agentDone(b, ended) {
    if (b.result === undefined)
        return ended.has(b.id);
    const receipt = String(b.result);
    if (!/^Async agent launched/.test(receipt))
        return true;
    const agentId = receipt.match(/agentId: (\w+)/)?.[1];
    return ended.has(b.id) || (!!agentId && ended.has(agentId));
}
export function chatSubagents(messages, ended = []) {
    const over = endedIds(messages, ended);
    return agentCalls(messages).map((c) => ({
        toolId: c.block.id,
        type: c.type,
        description: c.description,
        done: agentDone(c.block, over),
        isError: c.block.isError === true,
    }));
}
/** The last words of a sub-agent: its final answer */
/** Newest text of a sub-agent, '' while it has written none */
export function lastText(blocks) {
    for (let i = blocks.length - 1; i >= 0; i--) {
        const b = blocks[i];
        if (b?.type === 'text' && b.text.trim())
            return b.text.trim();
    }
    return '';
}
/** A shell command as a short name: its first line */
function shortCommand(command) {
    const line = command.split('\n')[0].trim();
    return line.length > 60 ? `${line.slice(0, 59)}…` : line;
}
/**
 * The turn the user is in: the messages after the last prompt of theirs. Without a prompt there
 * is no turn yet, so nothing of it counts as current.
 */
function currentTurnFrom(messages) {
    let from = -1;
    messages.forEach((m, i) => {
        if (m.kind === 'user')
            from = i + 1;
    });
    return from;
}
/**
 * The background work of a chat as pills: what runs, what finished. A shell is a background Bash
 * call (the id the CLI reports), a sub-agent an Agent or Task call (its tool id). A finished pill
 * stays in the row while the user is in the turn it belongs to.
 */
export function chatPills(messages, sub = {}, endedTasks = []) {
    const over = endedIds(messages, endedTasks);
    const from = currentTurnFrom(messages);
    const pills = [];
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
    const rank = { shell: 0, monitor: 1, subagent: 2 };
    return pills.sort((a, b) => rank[a.kind] - rank[b.kind]);
}
/**
 * Thinking + tool blocks of the current turn. A turn may start without a user message in view
 * (hand-back, task notification, `orkumo send`), so it starts after the last user message, result
 * or final answer (an assistant message without tools ends its turn; the last one may still stream).
 */
export function turnSteps(messages) {
    let from = 0;
    messages.forEach((m, i) => {
        const answered = m.kind === 'assistant' &&
            i < messages.length - 1 &&
            !m.blocks.some((b) => b?.type === 'tool');
        if (m.kind === 'user' || m.kind === 'result' || answered)
            from = i + 1;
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
export function chatAgentState(agent) {
    const asking = agent?.displayState === 'needs-input' && agent?.status === 'waiting';
    return {
        busy: agent?.displayState === 'working',
        asking,
        mayAsk: asking || agent?.displayState === 'waiting',
    };
}
