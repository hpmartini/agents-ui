import React from 'react';
/** New name of a session (no window.prompt: Electron does not have it, so nothing happened there) */
export declare const RenameDialog: React.FC<{
    name: string;
    onRename: (name: string) => void;
    onCancel: () => void;
}>;
