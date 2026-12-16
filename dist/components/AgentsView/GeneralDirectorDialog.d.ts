import type { AgentSession } from '../../types';
export declare const GENERAL_DIRECTOR_EVENT = "orkumo:general-director";
export declare function GeneralDirectorDialog({ sessions, target, onClose, onReply, }: {
    sessions: AgentSession[];
    target: string;
    onClose: () => void;
    onReply: (session: AgentSession, text: string) => Promise<void>;
}): import("react").ReactPortal;
