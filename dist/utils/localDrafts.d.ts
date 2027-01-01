export declare function canStoreDraftFiles(files: readonly File[]): boolean;
export declare function readLocalDraft<T>(key: string): Promise<T | undefined>;
export declare function writeLocalDraft<T>(key: string, value: T | null): Promise<void>;
export declare function readDraftMedia<T>(scope: string): Promise<T | undefined>;
export declare function writeDraftMedia<T>(scope: string, value: T): Promise<void>;
export declare function readDraftText(scope: string): Promise<string | undefined>;
export declare function peekDraftText(scope: string): string | undefined;
/** A draft kept under an earlier scope moves to the one used now, unless that has its own */
export declare function adoptDraftText(from: string, to: string): void;
export declare function saveDraftText(scope: string, text: string, previous: string, archive?: (text: string) => boolean): Promise<boolean>;
/** IndexedDB serializes the check and claim across windows, including while files upload. */
export declare function claimDraftSend(scope: string, text: string, confirmed?: boolean): Promise<((sent: boolean) => Promise<void>) | null>;
