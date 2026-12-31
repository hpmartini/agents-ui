import { useEffect, useMemo } from 'react';
import { useHost, useTransport } from '../host';
import { useLabels } from '../labels';
import type { OpenFileOptions, TransportError } from '../transport';
import { registerLinkOpener } from './links';

export type OpenFile = (path: string, cwd: string, options?: OpenFileOptions) => Promise<void>;

/**
 * Opens a file path the user clicked (#188): VS Code, the default app or Finder, through the
 * transport's `files`. Relative paths resolve against `cwd`. The server keeps folders and
 * launchable files in Finder; failures surface as a toast. null without `files`: callers then
 * leave paths as plain text.
 */
export function useOpenFile(): OpenFile | null {
  const files = useTransport().files;
  const { toast } = useHost();
  const t = useLabels().terminal;
  return useMemo(
    () =>
      files
        ? async (path, cwd, options = {}) => {
            try {
              const { action } = await files.openFile(path, cwd, options);
              if (action === 'revealed' && !options.reveal) toast.info(t.launchableRevealed(path));
            } catch (err) {
              // text that may be no path at all: a miss is no error
              const status = (err as TransportError | null)?.status;
              if (options.guess && (status === 404 || status === 400)) return;
              toast.error(t.openFileFailed(String(err instanceof Error ? err.message : err)));
            }
          }
        : null,
    [files, toast, t]
  );
}

/** Cmd-click and middle click on paths anywhere in the page open through this provider's transport */
export function useLinkOpener() {
  const openFile = useOpenFile();
  const { toast } = useHost();
  const t = useLabels().terminal;
  useEffect(
    () =>
      registerLinkOpener({
        file: ({ path, line, col, candidates, guess }, cwd, editor) => {
          if (!openFile) return guess ? undefined : void toast.error(t.filesNotAvailable);
          void openFile(path, cwd, { editor, line, col, candidates, guess });
        },
        blocked: (url) => void toast.error(t.linkBlocked(url.slice(0, 120))),
      }),
    [openFile, toast, t]
  );
}

/** Renders nothing: registers the opener for the document's link gestures */
export const LinkOpener = () => {
  useLinkOpener();
  return null;
};
