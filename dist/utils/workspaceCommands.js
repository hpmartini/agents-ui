let handler = null;
/** Called by the agents view; returns the unregister function */
export function registerWorkspaceCommands(next) {
    handler = next;
    return () => {
        if (handler === next)
            handler = null;
    };
}
/** Runs `command` in the mounted agents view; false when none is mounted */
export function runWorkspaceCommand(command) {
    if (!handler)
        return false;
    handler(command);
    return true;
}
