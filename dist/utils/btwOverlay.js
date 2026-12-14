const FOOTER = /to scroll · c to copy · .*esc to close/;
const HEADER = /^\s*\/btw\s+(.*)$/;
const SCROLL_MARK = /\s{2,}([↑↓])\s*$/;
const isBlank = (line) => line.trim() === '';
/** Reads the open /btw overlay from a pane screen (blank lines kept), or null when none is open. */
export function parseBtwOverlay(screen) {
    const lines = screen.split('\n');
    let footer = -1;
    for (let i = lines.length - 1; i >= 0; i--) {
        if (FOOTER.test(lines[i])) {
            footer = i;
            break;
        }
    }
    if (footer < 0)
        return null;
    let header = -1;
    for (let i = footer - 1; i >= 0; i--) {
        if (HEADER.test(lines[i])) {
            header = i;
            break;
        }
    }
    if (header < 0)
        return null;
    const questionParts = [(lines[header].match(HEADER)?.[1] ?? '').trim()];
    let i = header + 1;
    for (; i < footer && !isBlank(lines[i]); i++)
        questionParts.push(lines[i].trim());
    const question = questionParts.filter(Boolean).join(' ');
    let more = false;
    const body = lines.slice(i, footer).map((line) => {
        const mark = line.match(SCROLL_MARK);
        if (mark) {
            if (mark[1] === '↓')
                more = true;
            return line.slice(0, mark.index).trimEnd();
        }
        return line.trimEnd();
    });
    while (body.length && isBlank(body[0]))
        body.shift();
    while (body.length && isBlank(body[body.length - 1]))
        body.pop();
    const indents = body.filter((l) => !isBlank(l)).map((l) => l.length - l.trimStart().length);
    const indent = indents.length ? Math.min(...indents) : 0;
    const answer = body.map((l) => l.slice(indent)).join('\n');
    if (!question)
        return null;
    return { question, answer, more };
}
const containsLines = (outer, inner) => {
    for (let start = 0; start + inner.length <= outer.length; start++) {
        if (inner.every((line, k) => outer[start + k] === line))
            return true;
    }
    return false;
};
/** Largest k with the last k lines of `a` equal to the first k lines of `b`. */
const overlap = (a, b) => {
    for (let k = Math.min(a.length, b.length); k > 0; k--) {
        if (b.slice(0, k).every((line, j) => a[a.length - k + j] === line))
            return k;
    }
    return 0;
};
/**
 * Combines two visible pages of the same answer, as the user scrolls the overlay.
 * Pages without any shared lines are kept apart by an ellipsis line (the middle was never seen).
 */
export function mergeBtwAnswer(prev, next) {
    const a = prev.split('\n');
    const b = next.split('\n');
    if (containsLines(b, a))
        return next;
    if (containsLines(a, b))
        return prev;
    const down = overlap(a, b);
    const up = overlap(b, a);
    if (down >= up && down > 0)
        return [...a, ...b.slice(down)].join('\n');
    if (up > 0)
        return [...b, ...a.slice(up)].join('\n');
    return [...a, '…', ...b].join('\n');
}
/**
 * The entry after the overlay showed `overlay`: the same question continues `current` (pages
 * merged; `more` clears once the end was on screen), another one starts a new entry. Returns
 * `current` itself when nothing changed, so the caller saves only on a new object.
 */
export function nextBtwEntry(current, overlay, now, newId) {
    if (!current || current.question !== overlay.question) {
        return { id: newId, at: now, ...overlay };
    }
    const answer = mergeBtwAnswer(current.answer, overlay.answer);
    const more = current.more && overlay.more;
    if (answer === current.answer && more === current.more)
        return current;
    return { ...current, answer, more };
}
/**
 * One capture per pane, fed its screen on every poll: returns the entry to save, else null.
 * A read counts once it came out the same twice in a row (the TUI may be mid-redraw); each
 * opening of the overlay is its own entry.
 */
export function createBtwCapture() {
    let current = null;
    let lastRead = '';
    return (screen, now, newId) => {
        const overlay = parseBtwOverlay(screen);
        const read = overlay ? JSON.stringify(overlay) : '';
        const stable = read === lastRead;
        lastRead = read;
        if (!overlay) {
            current = null;
            return null;
        }
        if (!stable)
            return null;
        const next = nextBtwEntry(current, overlay, now, newId);
        if (next === current)
            return null;
        current = next;
        return next;
    };
}
