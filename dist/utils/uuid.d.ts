/**
 * RFC 4122 v4 id. crypto.randomUUID only exists in secure contexts (https, localhost);
 * a host reached over http://<lan-ip> lacks it, while getRandomValues is always there.
 */
export declare function newUuid(): string;
