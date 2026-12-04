/**
 * Grouping, sorting and formatting helpers for the agent view session list.
 */
import { Check, Hourglass, LoaderCircle, MessageSquare, Moon, Repeat, SquareTerminal, TriangleAlert, } from 'lucide-react';
import { shellEn } from '../labels/shell';
import { LOCAL_TARGETS } from '../transport';
import { DEFAULT_AGENT_CARD_FIELDS } from '../types';
import { isCacheWarning } from './agentCache';
/** GitHub repo ("owner/name") of a project/directory group's agents; null for state groups */
export const groupRepoSlug = (group, contexts) => (group.cwd && group.sessions.map((s) => contexts[s.id]?.repo?.slug).find(Boolean)) || null;
/** The three fixed groups of the rail: needs you, running, finished (#rd-rail) */
export const STATE_GROUP_ORDER = ['needs-you', 'running', 'finished'];
/** Pinned agents lead the rail in their own group */
export const PINNED_GROUP_KEY = 'pinned';
/** Built-in group titles in `en`; the view swaps in the locale's (`ShellLabels.groupTitles`) */
const GROUP_TITLES = shellEn.groupTitles;
/** Maximum completed rows shown before folding into "… N more" */
export const COMPLETED_VISIBLE_LIMIT = 6;
const isOpenPr = (link) => !link.state || !/merged|closed/i.test(link.state);
export function openPrCount(session) {
    return session.links.filter(isOpenPr).length;
}
export function hasOpenPr(session) {
    return session.links.some(isOpenPr);
}
export function isFinished(session) {
    return session.state === 'done' || session.state === 'failed' || session.state === 'stopped';
}
/**
 * Sort inside a group: manual order first, then newest first.
 */
export function sortSessions(sessions) {
    return [...sessions].sort((a, b) => {
        const ao = a.order ?? Number.POSITIVE_INFINITY;
        const bo = b.order ?? Number.POSITIVE_INFINITY;
        if (ao !== bo)
            return ao - bo;
        return (b.startedAt || 0) - (a.startedAt || 0);
    });
}
/**
 * The group of the rail an agent belongs to (#rd-rail): needs you (it waits for an answer or it
 * failed), running (it works, waits for its tasks or loops) and finished (everything else).
 */
export function stateGroupOf(session) {
    switch (session.displayState) {
        case 'needs-input':
        case 'failed':
            return 'needs-you';
        case 'working':
        case 'waiting':
        case 'loop':
            return 'running';
        default:
            return 'finished';
    }
}
/** The agent waits for the user or it failed: it needs you (#rd-rail) */
export const isNeedsYou = (session) => stateGroupOf(session) === 'needs-you';
/** Needs you: the agent that waits longest comes first, the failures come last (#rd-rail) */
function needsYouOrder(list) {
    return [...list].sort((a, b) => {
        if ((a.displayState === 'failed') !== (b.displayState === 'failed'))
            return a.displayState === 'failed' ? 1 : -1;
        return (a.updatedAt || a.startedAt || 0) - (b.updatedAt || b.startedAt || 0);
    });
}
/**
 * Group sessions by state (default) or by directory.
 */
export function groupSessions(sessions, grouping, options = {}) {
    const order = (list) => options.sort ? sortSessionsBy(list, options.sort, options.lookup) : sortSessions(list);
    if (grouping === 'none') {
        return [{ key: 'all', title: GROUP_TITLES.all, sessions: order(sessions), hidden: [] }];
    }
    if (grouping === 'project')
        return projectGroups(sessions, order, options.apps, options.lookup, options.fixedProjects);
    if (grouping === 'directory') {
        const byDir = new Map();
        for (const session of sessions) {
            const list = byDir.get(session.cwd) || [];
            list.push(session);
            byDir.set(session.cwd, list);
        }
        return [...byDir.entries()]
            .sort((a, b) => a[0].localeCompare(b[0]))
            .map(([cwd, list]) => ({
            key: `dir:${cwd}`,
            title: cwd,
            cwd,
            sessions: order(list),
            hidden: [],
        }));
    }
    const buckets = new Map();
    for (const key of STATE_GROUP_ORDER)
        buckets.set(key, []);
    const pinned = [];
    for (const session of sessions) {
        // Pinned agents lead the rail in their own group (#rd-rail)
        if (session.pinned) {
            pinned.push(session);
            continue;
        }
        buckets.get(stateGroupOf(session)).push(session);
    }
    const groups = STATE_GROUP_ORDER.map((key) => {
        const list = key === 'needs-you' ? needsYouOrder(buckets.get(key) || []) : order(buckets.get(key) || []);
        if (key === 'finished' && !options.expandedCompleted && list.length > COMPLETED_VISIBLE_LIMIT) {
            return {
                key,
                title: GROUP_TITLES[key],
                sessions: list.slice(0, COMPLETED_VISIBLE_LIMIT),
                hidden: list.slice(COMPLETED_VISIBLE_LIMIT),
            };
        }
        return { key, title: GROUP_TITLES[key], sessions: list, hidden: [] };
    });
    if (pinned.length > 0) {
        groups.unshift({
            key: PINNED_GROUP_KEY,
            title: GROUP_TITLES[PINNED_GROUP_KEY],
            sessions: order(pinned),
            hidden: [],
        });
    }
    return groups;
}
/** Key of the synthetic group holding orchestrator sessions (always first, not reorderable) */
export const ORCHESTRATORS_GROUP_KEY = 'orchestrators';
/**
 * Marked as orchestrator (`agentView.orchestrators`): by row id, transcript uuid or pane id, so
 * the mark survives a pane resuming its session under a new row id.
 */
export function isOrchestrator(session, ids) {
    if (!ids || ids.length === 0)
        return false;
    return [session.id, session.sessionId, session.paneId].some((k) => !!k && ids.includes(k));
}
/** Id stored when marking: a job's own id, else its transcript uuid (row ids follow the pid) */
export const orchestratorKey = (session) => session.kind === 'background' ? session.id : session.sessionId || session.paneId || session.id;
/** Role of an orchestrator in `agentView.orchestratorRoles` (same keys as the mark); null when none */
export function orchestratorRole(session, roles) {
    const key = [session.id, session.sessionId, session.paneId].find((k) => !!k && roles?.[k]);
    return key ? roles[key] : null;
}
/** `roles` without the entries of `session` (unmarking, reassigning) */
export const withoutOrchestratorRole = (roles, session) => Object.fromEntries(Object.entries(roles ?? {}).filter(([k]) => !isOrchestrator(session, [k])));
/** `ids` without every id that names `session` (unmarking) */
export const withoutOrchestrator = (ids, session) => ids.filter((id) => !isOrchestrator(session, [id]));
/**
 * Pulls orchestrator sessions out of their groups into a leading Orchestrators group, in every
 * grouping (a session never shows twice). A non-state group left empty by this goes away.
 */
export function withOrchestratorSessions(groups, ids) {
    if (!ids || ids.length === 0)
        return groups;
    const marked = (s) => isOrchestrator(s, ids);
    const orchestrators = groups.flatMap((g) => [...g.sessions, ...g.hidden].filter(marked));
    if (orchestrators.length === 0)
        return groups;
    const rest = groups.flatMap((g) => {
        const sessions = g.sessions.filter((s) => !marked(s));
        const hidden = g.hidden.filter((s) => !marked(s));
        const emptied = sessions.length + hidden.length === 0 && g.sessions.length + g.hidden.length > 0;
        if (emptied && !g.fixed && !STATE_GROUP_ORDER.includes(g.key))
            return [];
        return [{ ...g, sessions, hidden }];
    });
    return [
        {
            key: ORCHESTRATORS_GROUP_KEY,
            title: GROUP_TITLES[ORCHESTRATORS_GROUP_KEY],
            sessions: orchestrators,
            hidden: [],
        },
        ...rest,
    ];
}
/** The one group of sessions no project contains (non-git folders, deleted dirs, tmp runs) */
export const NO_PROJECT_KEY = 'project:none';
function projectIndex(apps) {
    const byId = new Map();
    const entries = [];
    for (const app of apps) {
        byId.set(app.id, app);
        for (const id of app.mergedIds || [])
            byId.set(id, app);
        for (const dir of [...(app.paths || [app.path]), ...(app.worktrees || [])])
            if (dir)
                entries.push({ app, path: dir.toLowerCase() });
    }
    entries.sort((a, b) => b.path.length - a.path.length);
    return { byId, entries };
}
/** Most specific project whose path or worktree contains one of `dirs` (case-insensitive: macOS) */
function projectContaining(index, dirs) {
    const lower = dirs.map((d) => d.toLowerCase());
    return index.entries.find((e) => lower.some((d) => isUnder(e.path, d)))?.app;
}
/**
 * Project of a session. The server's `projectId` wins (repo root based; a merged project's id
 * maps to its target, a disabled one's to none). Without one (contexts not loaded, or a project
 * added since) the repo root, then worktree / cwd are matched against paths and worktrees.
 */
function sessionProject(session, index, lookup) {
    const ctx = lookup?.contexts?.[session.id];
    if (ctx?.projectId)
        return index.byId.get(ctx.projectId);
    const root = ctx?.repo?.root;
    const dirs = [session.worktree, session.cwd].filter((d) => !!d);
    return ((root ? projectContaining(index, [root]) : undefined) ??
        projectContaining(index, [...dirs, ...dirs.map(mainRepoPath)]));
}
/**
 * Sessions belonging to a project context (#133): those whose project is a member, or holds a
 * member merged into it. `appIds === null` is the "all" context and keeps every session.
 */
export function sessionsInContext(sessions, apps, appIds, lookup) {
    if (!appIds)
        return sessions;
    const members = new Set(appIds);
    const index = projectIndex(apps);
    return sessions.filter((s) => {
        const app = sessionProject(s, index, lookup);
        return !!app && (members.has(app.id) || !!app.mergedIds?.some((id) => members.has(id)));
    });
}
/**
 * One cluster per project; sessions no project contains share the trailing "No project" group.
 * Titled by the GitHub repo name when known, with the local folder in parentheses if it differs;
 * a name the user chose and merged projects keep the project's name.
 */
function projectGroups(sessions, order, apps = [], lookup, fixedProjects = []) {
    const index = projectIndex(apps);
    const clusters = new Map();
    const clusterOf = (app) => {
        const key = `project:${app.id}`;
        let cluster = clusters.get(key);
        if (!cluster) {
            cluster = { key, title: '', cwd: app.path, appId: app.id, sessions: [], hidden: [], app };
            clusters.set(key, cluster);
        }
        return cluster;
    };
    // Fixed projects first, under the key their sessions get: a worktree path means its project;
    // a directory no project contains is none (not a git repository)
    for (const dir of fixedProjects) {
        const app = projectContaining(index, [dir, mainRepoPath(dir)]);
        if (app)
            clusterOf(app).fixed = true;
    }
    const homeless = [];
    for (const session of sessions) {
        const app = sessionProject(session, index, lookup);
        if (app)
            clusterOf(app).sessions.push(session);
        else
            homeless.push(session);
    }
    for (const cluster of clusters.values()) {
        const { app } = cluster;
        const slug = cluster.sessions
            .map((s) => lookup?.contexts?.[s.id]?.repo?.slug)
            .find((s) => !!s);
        const github = slug?.split('/')[1];
        const folder = lastSegment(app.path);
        cluster.title =
            !github || app.userNamed || app.mergedIds?.length
                ? app.name
                : github.toLowerCase() === folder.toLowerCase()
                    ? github
                    : `${github} (${folder})`;
    }
    const groups = [...clusters.values()]
        .sort((a, b) => a.title.localeCompare(b.title))
        .map(({ app: _app, ...group }) => ({ ...group, sessions: order(group.sessions) }));
    if (homeless.length)
        groups.push({
            key: NO_PROJECT_KEY,
            title: GROUP_TITLES[NO_PROJECT_KEY],
            sessions: order(homeless),
            hidden: [],
        });
    return groups;
}
/** Splits a workflow session name by the provider's pattern (repo, number, title); null otherwise */
export function parseWorkflowName(name, re) {
    const match = re?.exec((name || '').trim());
    if (!match)
        return null;
    const title = (match[3] || '').trim();
    return { repo: match[1], number: Number(match[2]), title: title || match[0].trim() };
}
/** Started by the workflow provider for a GitHub issue, not by hand */
export function isWorkflowSession(session, lookup) {
    return (!!parseWorkflowName(session.name, lookup?.workflowName) ||
        !!lookup?.workflowIssues?.has(session.id));
}
/**
 * Board issue a workflow agent works on: the workflow link, else the name prefix resolved
 * against the agent's linked issues or its repo slug (key null if neither matches).
 * null for hand-started agents.
 */
export function workflowIssue(session, lookup, issueKeys = []) {
    const linked = lookup?.workflowIssues?.get(session.id);
    if (linked)
        return { key: linked, number: Number(linked.slice(linked.lastIndexOf('#') + 1)) };
    const parsed = parseWorkflowName(session.name, lookup?.workflowName);
    if (!parsed)
        return null;
    const suffix = `/${parsed.repo}#${parsed.number}`.toLowerCase();
    const fromLinks = issueKeys.find((k) => k.toLowerCase().endsWith(suffix));
    const slug = lookup?.contexts?.[session.id]?.repo?.slug;
    const fromSlug = slug && slug.toLowerCase().endsWith(`/${parsed.repo.toLowerCase()}`)
        ? `${slug}#${parsed.number}`
        : null;
    return { key: fromLinks || fromSlug, number: parsed.number };
}
/** Sort choices; their names are `ShellLabels.sortOptions` */
export const SORT_OPTIONS = [
    { key: 'attention', dir: 'desc', directional: false },
    { key: 'updated', dir: 'desc', directional: true },
    { key: 'newest', dir: 'desc', directional: false },
    { key: 'oldest', dir: 'asc', directional: false },
    { key: 'name', dir: 'asc', directional: true },
    { key: 'repo', dir: 'asc', directional: true },
    { key: 'prs', dir: 'desc', directional: true },
    { key: 'servers', dir: 'desc', directional: true },
    // Order comes from the per-group manual order (useRailPreferences), newest first until moved
    { key: 'manual', dir: 'desc', directional: false },
];
export const DEFAULT_SORT = { key: 'attention', dir: 'desc' };
const lastSegment = (path) => path.split('/').filter(Boolean).pop() || path;
/**
 * Main checkout of a Claude/git worktree path ("<main>/.claude/worktrees/x" or
 * "<main>/.worktrees/x"), derived from the path alone so it works before contexts load.
 * Worktrees created elsewhere (`git worktree add ../x`) join their main checkout once the
 * server context delivers repo.root.
 */
export function mainRepoPath(dir) {
    const match = dir.match(/^(.+?)\/(?:\.claude\/worktrees|\.worktrees)(?:\/|$)/);
    return match ? match[1] : dir;
}
/** Project name of a directory: "Repo", or "Repo · folder" for a worktree */
export function dirName(dir) {
    const main = mainRepoPath(dir);
    return main === dir ? lastSegment(dir) : `${lastSegment(main)} · ${lastSegment(dir)}`;
}
/** Main repository name (never the worktree folder), falling back to the path-derived name */
export function repoName(session, lookup) {
    return (lookup?.contexts?.[session.id]?.repo?.name ||
        lastSegment(mainRepoPath(session.worktree || session.cwd)));
}
/**
 * Repository shown in the rail: the server context, else a worktree hint from the session's
 * job state alone (context not loaded yet or git lookup failed). Branch stays unknown then.
 */
export function displayRepo(session, ctx) {
    if (ctx?.repo || !session.worktree)
        return ctx?.repo ?? null;
    const root = mainRepoPath(session.worktree);
    return {
        name: lastSegment(root),
        root,
        slug: null,
        branch: null,
        dirty: false,
        ahead: 0,
        behind: 0,
        isWorktree: true,
        worktreeName: lastSegment(session.worktree),
        worktreePath: session.worktree,
    };
}
const MODEL_RE = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?$/;
const LEGACY_MODEL_RE = /^claude-(\d+)(?:-(\d{1,2}))?-([a-z]+)(?:-\d{8})?$/;
/**
 * Display name of a model id: "claude-opus-5-5" -> "Opus 5.5", "claude-3-5-sonnet-20241022" ->
 * "Sonnet 3.5". Unknown ids stay unchanged; empty and "<synthetic>" give null.
 */
export function formatModelName(id) {
    const raw = (id || '').trim();
    if (!raw || raw === '<synthetic>')
        return null;
    const key = raw.replace(/\[[^\]]*\]$/, '').toLowerCase();
    const modern = key.match(MODEL_RE);
    const legacy = modern ? null : key.match(LEGACY_MODEL_RE);
    const [family, major, minor] = modern
        ? [modern[1], modern[2], modern[3]]
        : legacy
            ? [legacy[3], legacy[1], legacy[2]]
            : [];
    if (!family)
        return raw;
    return `${family[0].toUpperCase()}${family.slice(1)} ${major}${minor ? `.${minor}` : ''}`;
}
function runningServerCount(session, lookup) {
    return (lookup?.servers?.get(session.id) || []).filter((s) => s.running).length;
}
function sortMetric(key, session, lookup) {
    switch (key) {
        case 'attention':
            return session.state === 'blocked'
                ? 3
                : session.displayState === 'working'
                    ? 2
                    : session.state === 'failed'
                        ? 1
                        : 0;
        case 'updated':
            return session.updatedAt || session.startedAt || 0;
        case 'newest':
        case 'oldest':
            return session.startedAt || 0;
        case 'name':
            return session.name.toLowerCase();
        case 'repo':
            return repoName(session, lookup).toLowerCase();
        case 'prs':
            return openPrCount(session);
        case 'servers':
            return runningServerCount(session, lookup);
        case 'manual':
            return 0;
    }
}
export function sortSessionsBy(sessions, sort, lookup) {
    const sign = sort.dir === 'asc' ? 1 : -1;
    return [...sessions].sort((a, b) => {
        const am = sortMetric(sort.key, a, lookup);
        const bm = sortMetric(sort.key, b, lookup);
        const cmp = typeof am === 'string' ? am.localeCompare(String(bm)) : am - bm;
        if (cmp !== 0)
            return sign * cmp;
        // Ties: most recently updated first for attention, otherwise manual order, newest first
        if (sort.key === 'attention') {
            return (b.updatedAt || b.startedAt || 0) - (a.updatedAt || a.startedAt || 0);
        }
        const ao = a.order ?? Number.POSITIVE_INFINITY;
        const bo = b.order ?? Number.POSITIVE_INFINITY;
        if (ao !== bo)
            return ao - bo;
        return (b.startedAt || 0) - (a.startedAt || 0);
    });
}
/** Quick filters in chip order; their texts are `ShellLabels.quickFilters` */
export const QUICK_FILTERS = [
    { key: 'needs-input' },
    { key: 'working' },
    { key: 'waiting' },
    { key: 'completed' },
    { key: 'failed' },
    { key: 'pr' },
    { key: 'server' },
    { key: 'subagents' },
    { key: 'local' },
    { key: 'workflow' },
    { key: 'cache-expiring' },
];
const STATE_FILTERS = [
    'needs-input',
    'working',
    'waiting',
    'completed',
    'failed',
];
const ORIGIN_FILTERS = ['local', 'workflow'];
export function matchesQuickFilter(key, session, lookup) {
    switch (key) {
        case 'needs-input':
            return session.displayState === 'needs-input';
        case 'working':
            return session.displayState === 'working';
        case 'waiting':
            return session.displayState === 'waiting';
        case 'completed':
            return session.displayState === 'completed';
        case 'failed':
            return session.displayState === 'failed';
        case 'pr':
            return hasOpenPr(session);
        case 'server':
            return runningServerCount(session, lookup) > 0;
        case 'subagents':
            return (lookup?.contexts?.[session.id]?.subagents.running || 0) > 0;
        case 'local':
            return !isWorkflowSession(session, lookup);
        case 'workflow':
            return isWorkflowSession(session, lookup);
        case 'cache-expiring':
            return isCacheWarning(lookup?.contexts?.[session.id]?.cache, lookup?.now ?? Date.now());
    }
}
/** State chips and origin chips each combine with OR (alternatives), attribute chips with AND. */
export function applyQuickFilters(sessions, active, lookup) {
    if (active.size === 0)
        return sessions;
    const anyOf = (group) => {
        const keys = [...active].filter((k) => group.includes(k));
        return (s) => keys.length === 0 || keys.some((k) => matchesQuickFilter(k, s, lookup));
    };
    const matchesState = anyOf(STATE_FILTERS);
    const matchesOrigin = anyOf(ORIGIN_FILTERS);
    const attrs = [...active].filter((k) => !STATE_FILTERS.includes(k) && !ORIGIN_FILTERS.includes(k));
    return sessions.filter((s) => matchesState(s) && matchesOrigin(s) && attrs.every((k) => matchesQuickFilter(k, s, lookup)));
}
/** Filter keys of a session's open PRs and linked issues (board links plus its workflow issue). */
export function sessionLinkKeys(session, issueKeys = [], lookup) {
    const workflow = workflowIssue(session, lookup, issueKeys)?.key;
    const issues = new Set(workflow ? [...issueKeys, workflow] : issueKeys);
    return [
        ...session.links.filter(isOpenPr).map((l) => `pr:${l.href}`),
        ...[...issues].map((k) => `issue:${k}`),
    ];
}
/** Every open PR and linked issue of the given sessions, deduped; PRs first, newest number first. */
export function collectLinkEntries(sessions, issuesByAgent, lookup, issueTitles) {
    const entries = new Map();
    for (const session of sessions) {
        for (const link of session.links.filter(isOpenPr)) {
            const key = `pr:${link.href}`;
            const prefix = link.provider === 'gitlab' ? '!' : '#';
            entries.set(key, {
                key,
                kind: 'pr',
                label: link.number ? `${prefix}${link.number}` : 'PR',
                title: link.title || link.href,
                n: link.number || 0,
            });
        }
        for (const key of sessionLinkKeys(session, issuesByAgent?.get(session.id), lookup)) {
            if (!key.startsWith('issue:') || entries.has(key))
                continue;
            const issue = key.slice('issue:'.length);
            const n = Number(issue.slice(issue.lastIndexOf('#') + 1)) || 0;
            entries.set(key, {
                key,
                kind: 'issue',
                label: `#${n}`,
                title: issueTitles?.get(issue) || issue,
                n,
            });
        }
    }
    return [...entries.values()]
        .sort((a, b) => (a.kind === b.kind ? b.n - a.n : a.kind === 'pr' ? -1 : 1))
        .map(({ n: _n, ...entry }) => entry);
}
/** Sessions linked to any selected PR or issue; all sessions when nothing is selected. */
export function applyLinkFilter(sessions, selected, issuesByAgent, lookup) {
    if (selected.size === 0)
        return sessions;
    return sessions.filter((s) => sessionLinkKeys(s, issuesByAgent?.get(s.id), lookup).some((k) => selected.has(k)));
}
/**
 * Rail text search (#198): every whitespace-separated word must occur (case-insensitive) in the
 * session's name, directory, agent, branch, or the number / title of a linked PR or issue.
 */
export function applyTextQuery(sessions, query, issuesByAgent, lookup, issueTitles) {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length === 0)
        return sessions;
    return sessions.filter((s) => {
        const issues = sessionLinkKeys(s, issuesByAgent?.get(s.id), lookup)
            .filter((k) => k.startsWith('issue:'))
            .map((k) => k.slice(6));
        const text = [
            s.name,
            s.cwd,
            s.worktree,
            s.agent,
            lookup?.contexts?.[s.id]?.repo?.branch,
            ...s.links.flatMap((l) => [l.number ? `#${l.number}` : '', l.title]),
            ...issues.flatMap((k) => [k, issueTitles?.get(k)]),
        ]
            .filter(Boolean)
            .join('\n')
            .toLowerCase();
        return words.every((w) => text.includes(w));
    });
}
const isUnder = (parent, child) => child === parent || child.startsWith(parent.replace(/\/+$/, '') + '/');
/**
 * Orkumo apps whose directory equals, contains or lies inside the session's directory.
 */
export function matchServers(session, apps) {
    const dirs = [session.cwd, session.worktree].filter((d) => !!d);
    const byPort = new Map();
    for (const app of apps) {
        if (!app.path || !dirs.some((d) => isUnder(app.path, d) || isUnder(d, app.path)))
            continue;
        const running = app.status === 'RUNNING';
        const ports = new Set();
        if (app.port)
            ports.add(app.port);
        for (const address of app.addresses || []) {
            const port = Number(address.match(/:(\d{2,5})(?:[/?#]|$)/)?.[1]);
            if (port)
                ports.add(port);
        }
        for (const port of ports) {
            const prev = byPort.get(port);
            byPort.set(port, { port, name: prev?.name || app.name, running: running || !!prev?.running });
        }
    }
    return [...byPort.values()].sort((a, b) => Number(b.running) - Number(a.running) || a.port - b.port);
}
/**
 * A session's servers: Orkumo apps in its directory plus really listening
 * processes (AgentContext.servers), deduped by port. Listening processes win
 * because they prove the port is live.
 */
export function mergeServers(session, apps, context) {
    const byPort = new Map();
    for (const server of matchServers(session, apps))
        byPort.set(server.port, server);
    for (const live of context?.servers || []) {
        byPort.set(live.port, {
            port: live.port,
            running: true,
            name: byPort.get(live.port)?.name || live.command,
            command: live.command,
            pid: live.pid,
        });
    }
    return [...byPort.values()].sort((a, b) => Number(b.running) - Number(a.running) || a.port - b.port);
}
/**
 * Every open PR across all agent repos, deduped by repo + number, merge-ready
 * first, then most recently updated.
 */
export function collectPullRequests(sessions, contexts) {
    const rows = new Map();
    for (const session of sessions) {
        const ctx = contexts[session.id];
        for (const pr of ctx?.pulls?.items || []) {
            const key = `${pr.repoSlug.toLowerCase()}#${pr.number}`;
            const row = rows.get(key) || { pr, agents: [] };
            if (ctx?.repo?.branch === pr.headRef)
                row.agents.push(session);
            rows.set(key, row);
        }
    }
    return [...rows.values()].sort((a, b) => Number(b.pr.mergeReady) - Number(a.pr.mergeReady) ||
        (Date.parse(b.pr.updatedAt) || 0) - (Date.parse(a.pr.updatedAt) || 0));
}
/**
 * The session with PR links for every harness: Claude Code jobs report theirs (`links`), any
 * other session (omp, chats, interactive terminals) gets the open PRs of its current branch,
 * matched like the PR panel does (`collectPullRequests`). Unchanged sessions are returned as is.
 */
export function withBranchPullRequests(session, ctx) {
    const branch = ctx?.repo?.branch;
    if (session.links.length > 0 || !branch)
        return session;
    const links = (ctx.pulls?.items || [])
        .filter((pr) => pr.headRef === branch)
        .map((pr) => ({
        id: `${pr.repoSlug}#${pr.number}`,
        href: pr.url,
        title: pr.title,
        number: pr.number,
        provider: 'github',
        // as the label colours read it (`prClass`)
        state: pr.isDraft
            ? 'draft'
            : pr.mergeReady
                ? 'ready'
                : pr.ci === 'failure'
                    ? 'failing'
                    : 'open',
    }));
    return links.length > 0 ? { ...session, links } : session;
}
/** `withBranchPullRequests` over a list; the same array when no session changed (stable deps) */
export function sessionsWithBranchPullRequests(sessions, contexts) {
    const next = sessions.map((s) => withBranchPullRequests(s, contexts[s.id]));
    return next.every((s, i) => s === sessions[i]) ? sessions : next;
}
/** Totals across all sessions for the summary bar. */
export function summarizeContext(sessions, lookup) {
    const ports = new Set();
    const prs = new Set();
    const contexts = lookup?.contexts || {};
    // Links carry no live state (merged PRs look open) and servers need lsof, so until
    // /context has answered the totals are unknown (null), not 0.
    if (Object.keys(contexts).length === 0 && sessions.length > 0) {
        return { openPrs: null, runningServers: null };
    }
    for (const session of sessions) {
        for (const pr of contexts[session.id]?.pulls?.items || [])
            prs.add(pr.url);
        for (const server of lookup?.servers?.get(session.id) || []) {
            if (server.running)
                ports.add(server.port);
        }
    }
    return { openPrs: prs.size, runningServers: ports.size };
}
export function flattenGroups(groups, collapsed, hideEmpty = false) {
    const items = [];
    for (const group of groups) {
        if (hideEmpty && !group.fixed && group.sessions.length === 0 && group.hidden.length === 0)
            continue;
        // The flat list has no header row
        if (group.key !== 'all')
            items.push({ type: 'group', group });
        if (collapsed.has(group.key))
            continue;
        for (const session of group.sessions)
            items.push({ type: 'session', session, group });
        if (group.hidden.length > 0)
            items.push({ type: 'more', group, count: group.hidden.length });
    }
    return items;
}
/** Rail rows for a grouping: empty project and directory groups are left out */
export function railItems(groups, collapsed, grouping) {
    return flattenGroups(groups, collapsed, grouping === 'directory' || grouping === 'project');
}
/** The rows of the rail by the state they show (orchestrators and terminal agents included) */
export function summarizeSessions(sessions) {
    const counts = { awaitingInput: 0, working: 0, waiting: 0, completed: 0, failed: 0 };
    for (const session of sessions) {
        switch (session.displayState) {
            case 'needs-input':
                counts.awaitingInput += 1;
                break;
            case 'working':
                counts.working += 1;
                break;
            case 'waiting':
                counts.waiting += 1;
                break;
            case 'failed':
                counts.failed += 1;
                break;
            case 'completed':
                counts.completed += 1;
                break;
        }
    }
    return counts;
}
/**
 * Age since creation. Frozen at the last update once the session finished.
 */
export function sessionAgeMs(session, now = Date.now()) {
    const end = isFinished(session) && session.updatedAt ? session.updatedAt : now;
    return Math.max(0, end - (session.startedAt || end));
}
/** `units` are the locale's unit suffixes (`ShellLabels.ageUnits`) */
export function formatAge(ms, units = shellEn.ageUnits) {
    if (!Number.isFinite(ms))
        return '?';
    const seconds = Math.floor(ms / 1000);
    if (seconds < 60)
        return `${seconds}${units.s}`;
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60)
        return `${minutes}${units.m}`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24)
        return `${hours}${units.h}`;
    const days = Math.floor(hours / 24);
    return `${days}${units.d}`;
}
export function stateGlyph(state, labels = shellEn.displayStates) {
    switch (state) {
        case 'working':
            return {
                Icon: LoaderCircle,
                className: 'text-sky-300',
                animate: true,
                label: labels.working,
            };
        case 'needs-input':
            return {
                Icon: MessageSquare,
                className: 'text-amber-300',
                animate: false,
                label: labels['needs-input'],
            };
        case 'waiting':
            return {
                Icon: Hourglass,
                className: 'text-violet-300',
                animate: false,
                label: labels.waiting,
            };
        case 'idle':
            return { Icon: Moon, className: 'text-gray-500', animate: false, label: labels.idle };
        case 'completed':
            return {
                Icon: Check,
                className: 'text-emerald-300',
                animate: false,
                label: labels.completed,
            };
        case 'failed':
            return {
                Icon: TriangleAlert,
                className: 'text-red-300',
                animate: false,
                label: labels.failed,
            };
        case 'stopped':
            return { Icon: Moon, className: 'text-gray-500', animate: false, label: labels.stopped };
        case 'loop':
            return { Icon: Repeat, className: 'text-blue-300', animate: false, label: labels.loop };
        case 'interactive':
            return {
                Icon: SquareTerminal,
                className: 'text-purple-300',
                animate: false,
                label: labels.interactive,
            };
        default:
            return { Icon: Moon, className: 'text-gray-500', animate: false, label: labels.unknown };
    }
}
/**
 * The line under the state of a row: what the agent does now (#rd-rail) - the question it asks,
 * why it failed, its current step, the tasks it waits for or its result.
 */
export function statusLineText(session, labels = shellEn) {
    const state = session.displayState;
    let text;
    if (state === 'needs-input') {
        const question = session.question?.text?.trim();
        text = question || session.waitingFor?.trim() || labels.statusWaitingForAnswer;
        if (session.question?.source === 'prose')
            text += ` · ${labels.statusFromAnswerText}`;
    }
    else if (state === 'working') {
        text = session.detail?.trim() || '';
    }
    else if (state === 'waiting') {
        const tasks = session.inFlight?.tasks;
        text =
            typeof tasks === 'number' && tasks > 0
                ? labels.statusTasks(tasks)
                : session.detail?.trim() || '';
    }
    else if (state === 'failed' ||
        state === 'completed' ||
        state === 'idle' ||
        state === 'stopped') {
        text = session.result?.trim() || session.detail?.trim() || '';
    }
    else {
        text = session.detail?.trim() || session.result?.trim() || '';
    }
    const threads = session.unansweredThreads;
    if (typeof threads === 'number' && threads > 0)
        text += ` · ${labels.statusThreadsWithoutAnswer(threads)}`;
    return text;
}
/**
 * The groups behind the rail's items, in order: also a headerless group (the flat list) and the
 * rows of collapsed groups, which have no session item of their own
 */
export function groupsOf(items) {
    return [...new Set(items.map((item) => item.group))];
}
/** Every agent of the rail's groups (also behind "… N more"), in display order */
const railSessions = (items) => groupsOf(items).flatMap((group) => [...group.sessions, ...group.hidden]);
/** What the rail header shows: its agents and those that need you */
export function railTotals(items) {
    const sessions = railSessions(items);
    return { total: sessions.length, needsYou: sessions.filter(isNeedsYou).length };
}
/**
 * The next agent that needs you after `currentId`, wrapping around (#rd-rail): the N key opens it
 * like a click on its row. It looks through the groups, not the rows on screen: a collapsed
 * group, the flat list and a pinned or orchestrator row count as well.
 */
export function nextNeedsYouSession(items, currentId) {
    const sessions = railSessions(items);
    const candidates = sessions.filter(isNeedsYou);
    if (candidates.length === 0)
        return null;
    const current = sessions.findIndex((session) => session.id === currentId);
    return candidates.find((session) => sessions.indexOf(session) > current) || candidates[0];
}
/** Card elements in display order within a slot; settings names are `ShellLabels.cardElements` (#159) */
export const CARD_ELEMENTS = [
    { key: 'issue' },
    { key: 'pr' },
    { key: 'project' },
    { key: 'branch' },
    { key: 'git' },
    { key: 'metrics' },
    { key: 'status' },
    { key: 'links' },
    { key: 'servers' },
    { key: 'subagents' },
    { key: 'harness' },
];
/** Agent harnesses (#195) in picker order, with their display names */
export const HARNESSES = [
    { id: 'claude', label: 'Claude Code' },
    { id: 'omp', label: 'Oh My Pi' },
    { id: 'opencode', label: 'OpenCode' },
    { id: 'codex', label: 'Codex' },
    { id: 'pi', label: 'Pi' },
];
export const harnessLabel = (id) => HARNESSES.find((h) => h.id === id)?.label ?? id;
/** Which CLI a session runs with: a harness PTY or chat names it, everything else is Claude Code */
export function sessionHarness(session) {
    return session.ptyCommand ?? session.harness ?? 'claude';
}
/** Harnesses whose transcript the server can read, so their panes have a UI view */
export const UI_VIEW_HARNESSES = {
    claude: true,
    omp: true,
    pi: true,
    opencode: false,
    codex: false,
};
/** How each harness's terminal UI resumes a session (server allowlist: config/harnesses.js) */
const RESUME_FLAG = {
    claude: '--resume',
    omp: '-r',
    pi: '--session',
    opencode: '--session',
    codex: 'resume',
};
/** PTY arguments that continue `sessionId` in the harness's terminal UI */
export const terminalResumeArgs = (harness, sessionId) => [
    RESUME_FLAG[harness],
    sessionId,
];
/**
 * Harnesses started in a PTY that take `--model <name>` before their prompt (#19 AK-2; server
 * allowlist: config/harnesses.js). Claude Code gets its model through the dispatch.
 */
export const HARNESS_MODEL_FLAG = {
    claude: false,
    omp: true,
    pi: true,
    opencode: false,
    codex: true,
};
/** Model names the composer offers per harness (CLI aliases; any other name can be typed) */
export const MODEL_SUGGESTIONS = {
    claude: ['opus', 'sonnet', 'haiku'],
    omp: [],
    pi: [],
    opencode: [],
    codex: [],
};
/**
 * An Oh My Pi session listed from omp's session store (#195), wherever its process runs: the
 * server stops and deletes it. A harness pane started here gets such a row once omp writes.
 */
export const isOmpStoreSession = (session) => session.id.startsWith('omp-') && sessionHarness(session) === 'omp';
const APP_ORIGINS = { ios: 'iOS', android: 'Android', web: 'Web' };
/** Where a Claude app session was started ("iOS", "Android", "Web"); null for other sessions */
export function appOriginLabel(session) {
    if (!session.app)
        return null;
    return (session.app.origin && APP_ORIGINS[session.app.origin]) || 'Claude App';
}
/** Card slots; their names are `ShellLabels.cardSlots` */
export const CARD_SLOTS = [
    { key: 'left' },
    { key: 'title' },
    { key: 'row2' },
    { key: 'row3' },
    { key: 'row4' },
    { key: 'details' },
    { key: 'hidden' },
];
/**
 * Sorts rendered card elements into their slots. Empty elements (null, false, empty list)
 * are dropped, so a slot without content is an empty array. `wrap` keys rendered nodes.
 */
export function cardSlots(fields, nodes, wrap = (node) => node) {
    const slots = Object.fromEntries(CARD_SLOTS.map(({ key }) => [key, []]));
    for (const { key } of CARD_ELEMENTS) {
        const node = nodes[key];
        if (node === null || node === undefined || node === false || node === '')
            continue;
        if (Array.isArray(node) && node.length === 0)
            continue;
        slots[fields[key] || DEFAULT_AGENT_CARD_FIELDS[key]].push(wrap(node, key));
    }
    return slots;
}
/**
 * PR label for the right edge of a row.
 */
export function prLabel(links) {
    if (links.length === 0)
        return null;
    if (links.length > 1) {
        return { text: String(links.length), className: prClass(links[0].state), href: null };
    }
    const link = links[0];
    const prefix = link.provider === 'gitlab' ? '!' : '#';
    return {
        text: link.number ? `${prefix}${link.number}` : 'PR',
        className: prClass(link.state),
        href: link.href,
    };
}
function prClass(state) {
    const value = (state || '').toLowerCase();
    if (/merged/.test(value))
        return 'text-purple-400 border-purple-500/40';
    if (/draft|closed/.test(value))
        return 'text-gray-500 border-gray-700';
    if (/pass|green|approved|ready/.test(value))
        return 'text-emerald-400 border-emerald-500/40';
    return 'text-yellow-400 border-yellow-500/40';
}
/**
 * Title for the browser tab: "2 awaiting input · claude agents" (`ShellLabels.documentTitle`).
 */
export function documentTitle(awaitingInput, title = shellEn.documentTitle) {
    return title(awaitingInput);
}
export function shortenPath(cwd, max = 40) {
    if (cwd.length <= max)
        return cwd;
    const parts = cwd.split('/');
    let out = parts[parts.length - 1] || cwd;
    for (let i = parts.length - 2; i >= 0; i -= 1) {
        const candidate = `${parts[i]}/${out}`;
        if (candidate.length > max - 2)
            break;
        out = candidate;
    }
    return `…/${out}`;
}
/**
 * Transcript id of the session a pane runs, or null: Claude Code's UUID (`claude --resume`), or
 * the id the server lists for another harness's session (omp). The UI view reads that transcript.
 * Harness panes without a listed session and cloud panes have none. `targets`: the transport's
 * instances (#220), local only without.
 */
export function resumableSessionId(session, targets = LOCAL_TARGETS) {
    // #220: the chat would start on the picked instance, not on the one this pane runs on
    if (targets.targetOf(session.id) !== targets.getAgentTarget())
        return null;
    return transcriptId(session);
}
/**
 * Transcript id of the session a pane runs, on whatever instance it runs (`resumableSessionId`
 * without the instance check): the UI view reads it there through the pane's own target
 */
export function transcriptId(session) {
    if (session.sessionId)
        return session.sessionId;
    if (sessionHarness(session) !== 'claude')
        return null;
    const args = session.ptyArgs ?? [];
    if (args.includes('--cloud'))
        return null;
    const at = args.findIndex((a) => a === '--resume' || a === '--session-id');
    return at === -1 ? null : (args[at + 1] ?? null);
}
/** An agent works in its worktree; its cwd is the worktree (or a folder in it) otherwise */
export function agentFolder(session, ctx) {
    return ctx?.repo?.worktreePath || session?.cwd || null;
}
