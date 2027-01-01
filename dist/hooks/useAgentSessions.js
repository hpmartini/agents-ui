import { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_AGENT_VIEW_SETTINGS } from '../types';
/** Nested preferences merge one level deep, so older settings files gain new keys */
const withDefaults = (loaded) => ({
    ...DEFAULT_AGENT_VIEW_SETTINGS,
    ...loaded,
    dispatch: { ...DEFAULT_AGENT_VIEW_SETTINGS.dispatch, ...loaded.dispatch },
    cardFields: { ...DEFAULT_AGENT_VIEW_SETTINGS.cardFields, ...loaded.cardFields },
});
import { useHost, useTransport } from '../host';
import { useLabels } from '../labels';
import { LOCAL_TARGETS } from '../transport';
import { summarizeSessions } from '../utils/agentSessions';
import { pollWhileVisible } from '../utils/visiblePoll';
const DAEMON_REFRESH_MS = 60_000;
/**
 * Loads the agent view settings, keeps the session list live via SSE and
 * surfaces notifications (needs input / completed / failed).
 */
export function useAgentSessions({ active = true } = {}) {
    const [sessions, setSessions] = useState([]);
    const [daemon, setDaemon] = useState(null);
    const [userSettings, setUserSettings] = useState(null);
    const [cliInstalled, setCliInstalled] = useState(null);
    const [capabilities, setCapabilities] = useState(null);
    const [settings, setSettings] = useState(DEFAULT_AGENT_VIEW_SETTINGS);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    // HTTP status of `error`, where there is one (no access, service down)
    const [errorStatus, setErrorStatus] = useState(null);
    // A list of the current target arrived (fetch or stream): an error before that replaces the list
    const [received, setReceived] = useState(false);
    const [connected, setConnected] = useState(false);
    const [lastCompleted, setLastCompleted] = useState(null);
    const settingsRef = useRef(settings);
    settingsRef.current = settings;
    const { agents, settings: settingsApi, targets = LOCAL_TARGETS } = useTransport();
    const { toast } = useHost();
    // Refs: a host object or labels rebuilt on every render must not resubscribe the stream
    const toastRef = useRef(toast);
    toastRef.current = toast;
    const shellLabels = useLabels().shell;
    const labelsRef = useRef(shellLabels);
    labelsRef.current = shellLabels;
    // #220: the list belongs to the instance picked in the agents rail (transport `targets`)
    const target = targets.useAgentTarget();
    // Target the current `sessions` came from; null while a switch waits for the new list
    const [listTarget, setListTarget] = useState(null);
    // Order of the lists: an answer asked for before the shown list arrived is older than it. Taking
    // it would drop a row that is there already (an agent just started, with its tab) for a moment
    const listClock = useRef({ now: 0, shown: 0 });
    const refresh = useCallback(async () => {
        const asked = targets.getAgentTarget();
        const askedAt = ++listClock.current.now;
        try {
            const data = await agents.fetchAgents({ cwd: settingsRef.current.scopeCwd });
            // An answer from the instance picked before a switch is not this list
            if (asked !== targets.getAgentTarget())
                return;
            if (askedAt > listClock.current.shown) {
                listClock.current.shown = askedAt;
                setSessions(data.sessions);
            }
            setListTarget(asked);
            setReceived(true);
            setDaemon(data.daemon);
            setUserSettings(data.userSettings);
            setCliInstalled(data.cli.installed);
            setCapabilities(data.capabilities ?? null);
            setError(null);
            setErrorStatus(null);
        }
        catch (err) {
            if (asked !== targets.getAgentTarget())
                return;
            setError(err instanceof Error ? err.message : labelsRef.current.loadAgentsFailed);
            setErrorStatus(err?.status ?? null);
        }
        setLoading(false);
    }, [agents, targets]);
    // A switch empties the list until the picked instance answers: no rows of the previous one
    useEffect(() => {
        setSessions([]);
        setListTarget(null);
        setError(null);
        setErrorStatus(null);
        setReceived(false);
        setLoading(true);
    }, [target]);
    // Load settings once
    useEffect(() => {
        let mounted = true;
        settingsApi
            .fetchAgentViewSettings()
            .then((loaded) => {
            if (mounted)
                setSettings(withDefaults(loaded));
        })
            .catch(() => {
            /* keep defaults */
        });
        return () => {
            mounted = false;
        };
    }, [settingsApi]);
    // Bumped when an update starts and when it ends: a settings read issued before is outdated
    const settingsEpoch = useRef(0);
    const settingsRead = useRef({ running: false, again: false });
    const readSettingsRef = useRef(() => { });
    /**
     * Reads the settings again (the server changed them on its own). One read at a time, the newest
     * answer wins: a burst of events costs one more read, an answer that an update or an instance
     * switch overtook is dropped and asked again.
     */
    const readSettings = useCallback(() => {
        const state = settingsRead.current;
        if (state.running) {
            state.again = true;
            return;
        }
        state.running = true;
        const epoch = settingsEpoch.current;
        const asked = targets.getAgentTarget();
        settingsApi
            .fetchAgentViewSettings()
            .then((loaded) => {
            if (asked === targets.getAgentTarget() && epoch === settingsEpoch.current)
                setSettings(withDefaults(loaded));
            else
                state.again = true;
        })
            .catch(() => {
            /* keep what is shown */
        })
            .finally(() => {
            state.running = false;
            if (state.again) {
                state.again = false;
                readSettingsRef.current();
            }
        });
    }, [settingsApi, targets]);
    readSettingsRef.current = readSettings;
    const updateSettings = useCallback(
    /**
     * `change` as a function gets the latest settings when it runs: use it where the new value is
     * built from the current one (marks, roles) and an `await` came before
     */
    async (change) => {
        const previous = settingsRef.current;
        const partial = typeof change === 'function' ? change(previous) : change;
        const optimistic = {
            ...previous,
            ...partial,
            dispatch: { ...previous.dispatch, ...(partial.dispatch || {}) },
            cardFields: { ...previous.cardFields, ...(partial.cardFields || {}) },
        };
        settingsEpoch.current += 1;
        setSettings(optimistic);
        try {
            const saved = await settingsApi.updateAgentViewSettings({
                ...partial,
                revision: previous.revision,
            });
            setSettings(withDefaults(saved));
        }
        catch (err) {
            setSettings(previous);
            toastRef.current.error(err instanceof Error ? err.message : labelsRef.current.saveSettingsFailed);
        }
        finally {
            settingsEpoch.current += 1;
        }
    }, [settingsApi]);
    // Initial fetch and refetch when scope changes
    useEffect(() => {
        if (!active)
            return;
        refresh();
    }, [active, refresh, settings.scopeCwd, target]);
    // Daemon status rides along a slow refresh (SSE only carries sessions); none while hidden
    useEffect(() => {
        if (!active)
            return;
        return pollWhileVisible(refresh, DAEMON_REFRESH_MS, { immediate: false });
    }, [active, refresh]);
    // SSE subscription
    useEffect(() => {
        if (!active)
            return;
        const reducedMotion = typeof window !== 'undefined' &&
            typeof window.matchMedia === 'function' &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const notify = (notification) => {
            const current = settingsRef.current;
            if (!current.notifications)
                return;
            const name = notification.session.name;
            const t = labelsRef.current;
            const messages = {
                agent_needs_input: { text: t.notifyNeedsInput(name), icon: '✻' },
                agent_completed: { text: t.notifyFinished(name), icon: '✓' },
                agent_failed: { text: t.notifyFailed(name), icon: '✗' },
            };
            const message = messages[notification.type];
            const toast = toastRef.current;
            if (notification.type === 'agent_failed')
                toast.error(message.text);
            else
                toast.info(message.text, { icon: message.icon, duration: reducedMotion ? 2500 : 4000 });
            if (notification.type === 'agent_completed') {
                setLastCompleted((prev) => ({
                    count: (prev && Date.now() - prev.at < 5000 ? prev.count : 0) + 1,
                    at: Date.now(),
                }));
            }
            if (current.desktopNotifications &&
                typeof Notification !== 'undefined' &&
                Notification.permission === 'granted' &&
                document.visibilityState !== 'visible') {
                try {
                    new Notification(t.notificationTitle, {
                        body: message.text,
                        tag: `agent-${notification.session.id}`,
                    });
                }
                catch {
                    // Notification API unavailable
                }
            }
        };
        let droppedOnce = false;
        const unsubscribe = agents.subscribeToAgents({
            onSessions: (next) => {
                if (targets.getAgentTarget() !== target)
                    return;
                const scope = settingsRef.current.scopeCwd;
                listClock.current.shown = ++listClock.current.now;
                setSessions(scope ? next.filter((s) => s.cwd === scope || s.cwd.startsWith(`${scope}/`)) : next);
                setReceived(true);
                setLoading(false);
            },
            onNotify: notify,
            onError: (message, status) => {
                setError(message);
                setErrorStatus(status ?? null);
            },
            onConnectionChange: (up) => {
                setConnected(up);
                // events sent while the stream was down are lost: catch up with the server's settings
                if (!up)
                    droppedOnce = true;
                else if (droppedOnce)
                    readSettingsRef.current();
            },
            onSettingsChanged: () => readSettingsRef.current(),
        });
        return unsubscribe;
    }, [active, target, agents, targets]);
    const counts = summarizeSessions(sessions);
    return {
        sessions,
        listTarget,
        daemon,
        userSettings,
        cliInstalled,
        capabilities,
        settings,
        updateSettings,
        loading,
        error,
        errorStatus,
        received,
        connected,
        counts,
        lastCompleted,
        refresh,
    };
}
