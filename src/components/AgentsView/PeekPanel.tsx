import React, { useEffect, useRef, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { X, ArrowRight, RefreshCw, Copy, ExternalLink, Maximize2, Minimize2 } from 'lucide-react';
import type { AgentSession, AgentLogs } from '../../types';
import { useHost, useTransport } from '../../host';
import { useLabels } from '../../labels';
import { extractNumberedChoices, screenPrompt } from '../../utils/agentInput';
import { renderTerminalScreen } from '../../utils/terminalScreen';
import { useDialogA11y } from '../CommandPalette/useDialogA11y';
import { appOriginLabel, sessionHarness, stateGlyph } from '../../utils/agentSessions';
import { openInSystemBrowser } from '../../utils/links';
import {
  deliveryUnknown,
  readPeekReply,
  usePeekReply,
  writePeekReply,
} from '../../utils/peekReplies';
import { pollWhileVisible } from '../../utils/visiblePoll';

interface PeekPanelProps {
  session: AgentSession;
  onClose: () => void;
  onAttach?: () => void;
  onReply: (text: string) => Promise<void>;
  /** Only the General Director popover sends to harness sessions through an existing pane */
  paneReply?: boolean;
}

/**
 * Peek panel: recent output / blocking question of a session plus a reply input.
 * Numbered keys pick predefined choices, Tab inserts the suggested reply,
 * a `!` prefix sends a shell command instead of a prompt. The maximize button shows the same
 * panel as a near full-screen modal for wide output (tables, long answers).
 * Without the transport's `logs` group there is no output; without `messaging` no reply input
 * and no choice buttons (read-only peek).
 */
export const PeekPanel: React.FC<PeekPanelProps> = ({
  session,
  onClose,
  onAttach,
  onReply,
  paneReply = false,
}) => {
  const [logs, setLogs] = useState<AgentLogs | null>(null);
  const [loading, setLoading] = useState(true);
  const { text: reply, open: openDelivery } = usePeekReply(session.id);
  const setReply = (text: string) => writePeekReply(session.id, { text });
  // the session a reply is under way to: the panel may show another one meanwhile
  const [sendingTo, setSendingTo] = useState<string | null>(null);
  const sending = sendingTo === session.id;
  const replyRef = useRef<HTMLInputElement>(null);
  const outputRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const { toast } = useHost();
  const labels = useLabels();
  const t = labels.panels;
  const transport = useTransport();
  const logsApi = transport.logs;
  const canReply = !!transport.messaging;
  const [expanded, setExpanded] = useState(false);
  // `claude logs` is a raw TUI stream; this is its final screen as plain text
  const [screen, setScreen] = useState('');
  const trapTab = useDialogA11y(expanded, dialogRef, () => replyRef.current);

  // A harness session the server lists (#195, omp) has a transcript; one only started here not yet
  const harness = sessionHarness(session) !== 'claude';
  const harnessTranscript = harness && !!session.sessionId;
  const replyInTerminal = harness && !paneReply;
  const load = useCallback(async () => {
    if (session.kind === 'interactive' && !harnessTranscript) {
      setLogs({
        source: 'logs',
        text: '',
        entries: [],
        note: harness ? t.peekHarnessNote : t.peekInteractiveNote,
      });
      setLoading(false);
      return;
    }
    if (!logsApi) {
      setLoading(false);
      return;
    }
    try {
      const data = await logsApi.fetchAgentLogs(session.id, 60);
      setLogs(data);
    } catch (err) {
      setLogs({
        source: 'logs',
        text: '',
        entries: [],
        note: err instanceof Error ? err.message : t.peekLoadFailed,
      });
    } finally {
      setLoading(false);
    }
  }, [session.id, session.kind, harness, harnessTranscript, logsApi, t]);

  useEffect(() => {
    setLoading(true);
    return pollWhileVisible(load, 4000);
  }, [load]);

  useEffect(() => {
    setExpanded(false);
  }, [session.id]);

  // The panel remounts when it moves into / out of the modal, so focus follows explicitly
  useEffect(() => {
    replyRef.current?.focus();
  }, [session.id, expanded]);

  const rawText = logs?.source === 'logs' ? logs.text : '';
  useEffect(() => {
    let cancelled = false;
    renderTerminalScreen(rawText).then((text) => {
      if (!cancelled) setScreen(text);
    });
    return () => {
      cancelled = true;
    };
  }, [rawText]);

  useEffect(() => {
    outputRef.current?.scrollTo({ top: outputRef.current.scrollHeight });
  }, [logs, screen, expanded]);

  // only a dialog's options: a numbered list in an answer or the input's ghost text "❯ 1." is none
  const prompt = canReply && logs?.source === 'logs' ? screenPrompt(screen) : null;
  const choices = prompt ? extractNumberedChoices(prompt) : [];

  // `again`: the explicit button. Enter never repeats a message whose delivery is open
  const send = async (text: string, again = false) => {
    if (!text.trim() || sendingTo !== null) return;
    if (!again && text === openDelivery) return;
    const id = session.id;
    setSendingTo(id);
    // open until the answer is here, also for a panel that closes or reloads meanwhile
    writePeekReply(id, { open: text });
    try {
      await onReply(text);
      const typed = readPeekReply(id).text;
      writePeekReply(id, { open: null, text: typed === text ? '' : typed });
      toast.success(text.startsWith('!') ? t.peekCommandSent : t.peekReplySent);
      setTimeout(load, 1500);
    } catch (err) {
      if (!deliveryUnknown(err)) {
        writePeekReply(id, { open: null });
        toast.error(err instanceof Error ? err.message : t.peekReplyFailed);
      } else setTimeout(load, 1500);
    } finally {
      setSendingTo(null);
    }
  };
  const settleDelivery = () => {
    writePeekReply(session.id, { open: null, text: reply === openDelivery ? '' : reply });
    replyRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      send(reply);
      return;
    }
    if (e.key === 'Tab' && session.suggestedReply && !reply) {
      e.preventDefault();
      setReply(session.suggestedReply);
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      if (expanded) setExpanded(false);
      else onClose();
      return;
    }
    if (!reply && /^[1-9]$/.test(e.key) && choices.some((c) => c.number === Number(e.key))) {
      e.preventDefault();
      send(e.key);
    }
  };

  const glyph = stateGlyph(session.displayState, labels.shell.displayStates);
  const appUrl = session.app?.url;
  const outputLines = screen
    .split('\n')
    .filter((line, idx, arr) => line.trim() || (idx > 0 && arr[idx - 1].trim()));

  const panel = (
    <div
      className={`flex flex-col h-full min-h-0 bg-gray-950 ${expanded ? 'w-full rounded-xl border border-gray-700 shadow-2xl overflow-hidden' : 'border-l border-gray-800'}`}
      data-peek-panel
      onClick={expanded ? (e) => e.stopPropagation() : undefined}
    >
      <div className="flex items-center gap-2 px-3 py-2 border-b border-gray-800 shrink-0">
        <span className={`${glyph.className} ${glyph.animate ? 'animate-spin' : ''}`}>
          <glyph.Icon size={12} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <div id="peek-title" className="text-sm font-medium text-gray-100 truncate">
            {session.name}
          </div>
          <div className="text-[11px] text-gray-500 font-mono truncate">
            {session.id} · {session.cwd}
          </div>
        </div>
        {logsApi && (
          <button
            onClick={load}
            className="p-1 rounded text-gray-500 hover:text-white hover:bg-gray-800"
            title={t.peekRefresh}
          >
            <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
          </button>
        )}
        <button
          onClick={() => {
            navigator.clipboard?.writeText(session.sessionId || session.id);
            toast.success(t.peekIdCopied);
          }}
          className="p-1 rounded text-gray-500 hover:text-white hover:bg-gray-800"
          title={t.peekCopyId}
        >
          <Copy size={12} />
        </button>
        <button
          onClick={() => setExpanded((v) => !v)}
          className="p-1 rounded text-gray-500 hover:text-white hover:bg-gray-800"
          title={expanded ? t.peekBackToPanelEsc : t.peekOpenLarge}
          aria-label={expanded ? t.peekBackToPanel : t.peekOpenLarge}
        >
          {expanded ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
        </button>
        {appUrl ? (
          <button
            onClick={() => openInSystemBrowser(appUrl)}
            className="flex items-center gap-1 px-2 py-1 rounded text-xs bg-blue-600/20 text-blue-300 hover:bg-blue-600/40"
            title={t.peekOpenOnClaudeAi}
          >
            <ExternalLink size={12} /> claude.ai
          </button>
        ) : onAttach ? (
          <button
            onClick={onAttach}
            className="flex items-center gap-1 px-2 py-1 rounded text-xs bg-blue-600/20 text-blue-300 hover:bg-blue-600/40"
            title={harness ? t.peekOpenInTerminal : t.peekAttachTitle}
          >
            <ArrowRight size={12} /> {harness ? t.open : t.peekAttach}
          </button>
        ) : null}
        <button
          onClick={onClose}
          className="p-1 rounded text-gray-500 hover:text-white hover:bg-gray-800"
          title={t.peekCloseTitle}
        >
          <X size={14} />
        </button>
      </div>

      {/* Meta */}
      <div className="px-3 py-2 border-b border-gray-800 text-xs space-y-1 shrink-0">
        <div className="text-gray-400">
          <span className="text-gray-500">{t.peekState}</span>
          {glyph.label.toLowerCase()}
          {session.app && (
            <span className="text-violet-300">
              {t.peekStartedInApp(appOriginLabel(session) ?? '')}
            </span>
          )}
          {session.waitingFor && (
            <span className="text-yellow-400">{t.peekWaitingFor(session.waitingFor)}</span>
          )}
          {session.tokens != null && (
            <span className="text-gray-500">{t.peekTokens(session.tokens)}</span>
          )}
        </div>
        {session.detail && <div className="text-gray-300">{session.detail}</div>}
        {session.intent && (
          <div className="text-gray-500 line-clamp-3" title={session.intent}>
            <span className="text-gray-500">{t.peekTask}</span>
            {session.intent}
          </div>
        )}
        {session.worktree && (
          <div className="text-gray-500 font-mono truncate">
            {t.peekWorktree} {session.worktree}
          </div>
        )}
        {session.links.length > 0 && (
          <div className="flex flex-wrap gap-1 pt-1">
            {session.links.map((link) => (
              <a
                key={link.id}
                href={link.href}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1 px-1.5 py-0.5 rounded border border-gray-700 text-gray-300 hover:border-blue-500/50 hover:text-white"
              >
                {link.provider === 'gitlab' ? '!' : '#'}
                {link.number ?? 'PR'} {link.title ? `· ${link.title}` : ''}
                <ExternalLink size={9} />
              </a>
            ))}
          </div>
        )}
      </div>

      {/* Output (needs the `logs` group, except for the interactive-session note) */}
      {(logsApi || logs) && (
        <div
          ref={outputRef}
          className="flex-1 overflow-auto min-h-0 p-3 font-mono text-xs leading-5"
          style={{ backgroundColor: '#1a274b' }}
        >
          {loading && !logs ? (
            <div className="text-gray-500 italic">{t.peekLoading}</div>
          ) : logs?.source === 'transcript' ? (
            logs.entries.length === 0 ? (
              <div className="text-gray-500 italic">{logs.note || t.peekNoOutput}</div>
            ) : (
              logs.entries.map((entry, idx) => (
                <div
                  key={idx}
                  className={`mb-3 whitespace-pre-wrap break-words ${entry.role === 'user' ? 'text-blue-300' : 'text-gray-200'}`}
                >
                  <span className="text-gray-500 select-none">
                    {entry.role === 'user' ? '❯ ' : '● '}
                  </span>
                  {entry.text}
                </div>
              ))
            )
          ) : outputLines.length === 0 ? (
            <div className="text-gray-500 italic">{logs?.note || t.peekNoOutput}</div>
          ) : (
            // Terminal layout: no wrapping (it would tear tables apart), scroll sideways instead
            <pre className="w-max min-w-full whitespace-pre text-gray-300" data-peek-screen>
              {outputLines.join('\n')}
            </pre>
          )}
          {session.result && logs?.source === 'transcript' && (
            <div className="mt-2 pt-2 border-t border-gray-800 text-emerald-300 whitespace-pre-wrap">
              {session.result}
            </div>
          )}
        </div>
      )}

      {/* Choices */}
      {choices.length > 0 && (
        <div className="flex flex-wrap gap-1 px-3 py-2 border-t border-gray-800 shrink-0">
          {choices.map((choice) => (
            <button
              key={choice.number}
              onClick={() => send(String(choice.number))}
              className="px-2 py-1 rounded border border-gray-700 text-xs text-gray-200 hover:border-blue-500/60 hover:bg-blue-600/10"
            >
              <span className="text-blue-300 font-mono mr-1">{choice.number}</span>
              {choice.label}
            </button>
          ))}
        </div>
      )}

      {/* Reply */}
      {canReply && (
        <div className="border-t border-gray-800 px-3 py-2 shrink-0">
          {session.suggestedReply && !reply && (
            <div className="text-[11px] text-gray-500 mb-1 truncate">
              <kbd className="kbd">Tab</kbd> {session.suggestedReply}
            </div>
          )}
          {openDelivery !== null && !sending && (
            <div
              role="alert"
              className="mb-2 rounded border border-yellow-600/50 px-2 py-1.5 text-xs text-yellow-200"
            >
              <p>{t.peekDeliveryOpen}</p>
              <p className="my-1 truncate font-mono text-gray-300" title={openDelivery}>
                {openDelivery}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={settleDelivery}
                  className="rounded border border-gray-600 px-2 py-0.5 text-gray-100 hover:bg-gray-800"
                >
                  {t.peekDeliveryArrived}
                </button>
                <button
                  type="button"
                  onClick={() => send(openDelivery, true)}
                  className="rounded border border-gray-600 px-2 py-0.5 text-gray-100 hover:bg-gray-800"
                >
                  {t.peekDeliveryAgain}
                </button>
              </div>
            </div>
          )}
          <div className="flex items-center gap-2">
            <span className="text-blue-300 font-mono">❯</span>
            <input
              ref={replyRef}
              value={reply}
              onChange={(e) => setReply(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={sending || !!session.app || replyInTerminal}
              placeholder={
                session.app
                  ? t.peekReplyInApp
                  : replyInTerminal
                    ? t.peekReplyHarness
                    : session.kind === 'interactive'
                      ? t.peekReplyInteractive
                      : t.peekReplyPlaceholder
              }
              className="flex-1 bg-transparent text-sm text-gray-100 placeholder-gray-600 outline-none font-mono"
              aria-label={t.peekReplyLabel}
            />
            {sending && <RefreshCw size={12} className="animate-spin text-gray-500" />}
          </div>
        </div>
      )}
    </div>
  );

  if (!expanded) return panel;
  return createPortal(
    <div
      ref={dialogRef}
      className="agents-ui fixed inset-0 z-50 bg-gray-950/70 flex p-4 md:p-8"
      role="dialog"
      aria-modal="true"
      aria-labelledby="peek-title"
      tabIndex={-1}
      onClick={() => setExpanded(false)}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !e.defaultPrevented) {
          e.preventDefault();
          setExpanded(false);
        } else if (!e.defaultPrevented) trapTab(e);
      }}
    >
      {panel}
    </div>,
    document.body
  );
};
