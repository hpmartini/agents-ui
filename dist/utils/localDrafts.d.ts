export declare function readLocalDraft<T>(key: string): Promise<T | undefined>;
export declare function writeLocalDraft<T>(key: string, value: T | null): Promise<void>;
