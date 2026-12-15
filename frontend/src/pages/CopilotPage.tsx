import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  ChevronLeft,
  FileText,
  Loader2,
  MessageSquarePlus,
  Send,
  Square,
  X,
  Activity,
} from 'lucide-react';
import { WorkspaceShell } from '../layouts/DashboardLayout';
import { useAccount, type Navigate, type Account } from '../layouts/workspace';
import { Dialog } from '../components/Dialog';
import { Brand } from '../components/Brand';
import { Answer } from '../modules/copilot/Answer';
import { MAX_MESSAGE_LENGTH, type useCopilot } from '../hooks/useCopilot';
import { formatActivityTimestamp } from '../modules/dashboard/formatters';
import { sourceFor, alertQuestions, type ReviewData } from '../modules/intelligence/links';
import { LinkedInvoice, OpenSource } from '../modules/intelligence/SourceRecord';
import '../styles/intelligence.css';

interface Props {
  chat: ReturnType<typeof useCopilot>;
  onNavigate: Navigate;
}
export function CopilotPage(props: Props) {
  const account = useAccount();
  return <CopilotWorkspace {...props} account={account} />;
}
export function CopilotWorkspace({
  chat,
  onNavigate,
  account,
  review,
}: Props & { account: Account; review?: ReviewData }) {
  const {
    meta,
    metaError,
    metaLoading,
    messages,
    sending,
    sendError,
    inputValue,
    linked,
    ready,
    lastFailedPrompt,
    validationError,
    latestFollowUps,
  } = chat;
  const source =
    linked && account.canView('pulse') && sourceFor(linked.alert, account) ? linked : null;
  const [confirm, askClear] = useState(false);
  const [inspect, setInspect] = useState(false);
  const [mobile, setMobile] = useState(() => matchMedia('(max-width: 940px)').matches);
  useEffect(() => {
    const media = matchMedia('(max-width: 940px)');
    function update() {
      setMobile(media.matches);
      setInspect(false);
    }
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  const form = useRef<HTMLFormElement>(null);
  const feed = useRef<HTMLDivElement>(null);
  const openPulse = account.canView('pulse');
  const unavailable = review
    ? ''
    : metaError ||
      (!chat.canSend
        ? 'Your role allows viewing Copilot only.'
        : !metaLoading && meta
          ? [
              !meta.ai_configured ? 'Copilot is not configured.' : '',
              !meta.database_configured ? 'Workspace data is unavailable.' : '',
            ]
              .filter(Boolean)
              .join(' ')
          : '');
  const suggestions = review?.questions ?? chat.suggestedQuestions;
  const questions = source ? alertQuestions(source.alert) : suggestions;
  const starters = latestFollowUps.length ? latestFollowUps : questions.slice(0, 3);
  const replies = messages.filter((m) => m.role === 'assistant').length;
  useEffect(() => {
    const el = feed.current;
    if (!el || !messages.length) return;
    const reply = el.querySelector<HTMLElement>('.ix-turn.assistant:last-child');
    if (reply && !sending && !sendError) {
      el.scrollTop += reply.getBoundingClientRect().top - el.getBoundingClientRect().top;
    } else el.scrollTop = el.scrollHeight;
  }, [messages, sending, sendError]);
  function draft(q: string) {
    setInspect(false);
    chat.setInputValue(q);
    chat.setValidationError(null);
    chat.textareaRef.current?.focus({ preventScroll: true });
    form.current?.scrollIntoView({
      block: 'nearest',
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  }
  const context = (
    <aside className="ix-context ix-card" aria-label="Workspace context">
      {source ? (
        <>
          <div className="ix-split">
            <h2>Source record</h2>
            <span className="ix-level" data-level={source.alert.severity}>
              <i />
              {source.alert.severity}
            </span>
          </div>
          <div className="ix-record">
            <small>{source.alert.module}</small>
            <h3>{source.alert.record_label || source.alert.title}</h3>
          </div>
          {source.alert.record_type === 'invoice' && sourceFor(source.alert, account)?.recordId ? (
            <LinkedInvoice insight={source} {...{ account, review }} />
          ) : (
            <p>{source.alert.description}</p>
          )}
          <div className="ix-recommend">
            <h3>Pulse recommendation</h3>
            <p>{source.alert.recommended_action}</p>
          </div>
          <OpenSource insight={source} {...{ account, review }} />
          <small>Pulse snapshot · {formatActivityTimestamp(source.scanned)}</small>
        </>
      ) : (
        <>
          <h2>Workspace sources</h2>
          <p className="ix-note">
            Expand a source beneath a reply to inspect its summary and open the relevant module.
          </p>
          {openPulse && (
            <div className="ix-next">
              <h3>Investigate an alert</h3>
              <p>Choose an alert in Business Pulse to bring its record into the conversation.</p>
              <button className="ix-btn" onClick={() => onNavigate('pulse')}>
                Review alerts
                <ArrowUpRight />
              </button>
            </div>
          )}
        </>
      )}
      {messages.length > 0 && !sending && starters.length > 0 && (
        <section className="ix-next">
          <h3>Follow-up questions</h3>
          {starters.map((q) => (
            <button className="ix-prompt" key={q} onClick={() => draft(q)}>
              {q}
              <ArrowRight />
            </button>
          ))}
        </section>
      )}
    </aside>
  );
  return (
    <WorkspaceShell
      activeNav="copilot"
      account={account}
      onNavigate={onNavigate}
      health={review?.pulse.health}
    >
      <div className="ix-page ix-copilot">
        <header className="ix-head">
          <div>
            <h1 className="nf-module-title">AI Copilot</h1>
            <p>
              {review
                ? 'Sample data · Offline preview · Sending disabled'
                : 'Read-only workspace assistant'}
            </p>
          </div>
          <div className="ix-actions">
            {openPulse && (
              <button className="ix-btn" onClick={() => onNavigate('pulse')}>
                {source ? <ChevronLeft /> : <Activity />}Business Pulse
              </button>
            )}
            {!!(messages.length || inputValue) && !review && (
              <button className="ix-btn" disabled={sending} onClick={() => askClear(true)}>
                <MessageSquarePlus />
                Clear conversation
              </button>
            )}
          </div>
        </header>
        {confirm && (
          <Dialog title="Clear the conversation?" onClose={() => askClear(false)}>
            <p className="nf-note">Remove the messages and draft from this view.</p>
            <div className="ix-actions">
              <button
                className="nf-button primary"
                onClick={() => {
                  askClear(false);
                  chat.handleClearConversation();
                }}
              >
                Confirm clear
              </button>
              <button className="nf-button" data-initial onClick={() => askClear(false)}>
                Cancel
              </button>
            </div>
          </Dialog>
        )}
        {unavailable && (
          <div className="ix-error" role="alert">
            {unavailable}
            {chat.canSend && <button onClick={() => void chat.loadSuggestions()}>Retry</button>}
          </div>
        )}
        <div className="ix-chat-layout">
          <section className="ix-chat ix-card" aria-label="Conversation">
            <div className="ix-chat-head">
              <Brand small />
              <strong>{source ? 'Alert review' : 'Workspace conversation'}</strong>
              {source && (
                <button
                  onClick={() => setInspect(!inspect)}
                  className="ix-mobile-source"
                  aria-haspopup="dialog"
                  aria-expanded={inspect}
                >
                  Source <FileText />
                </button>
              )}
              {replies > 0 && (
                <span>
                  {replies} {replies === 1 ? 'reply' : 'replies'}
                </span>
              )}
            </div>
            <div className={messages.length ? 'ix-chat-feed has-turns' : 'ix-chat-feed'} ref={feed}>
              {!messages.length && (
                <div className="ix-start">
                  {source ? (
                    <>
                      <div className="ix-overline">From Business Pulse</div>
                      <h2>{source.alert.title}</h2>
                      <p>{source.alert.why_it_matters}</p>
                      <h3>Questions about this alert</h3>
                    </>
                  ) : (
                    <>
                      <div className="ix-overline">Start a conversation</div>
                      <h2>What needs a closer look?</h2>
                      <p>Ask about collections, delivery deadlines or your sales pipeline.</p>
                      {questions.length > 0 && <h3>Suggested questions</h3>}
                    </>
                  )}
                  {!review && metaLoading && <p role="status">Checking workspace access…</p>}
                  {questions.map((q) => (
                    <button
                      className="ix-prompt"
                      key={q}
                      disabled={!ready && !review}
                      onClick={() => (source || review ? draft(q) : void chat.submitPrompt(q))}
                    >
                      {q}
                      <ArrowRight />
                    </button>
                  ))}
                </div>
              )}
              <div role="log" aria-live="polite" aria-label="Messages">
                {messages.map((m) => (
                  <article className={'ix-turn ' + m.role} key={m.id}>
                    <header>
                      {m.role === 'user' ? 'You' : 'NexFlow Copilot'}
                      <time dateTime={m.timestamp}>
                        {new Date(m.timestamp).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </time>
                    </header>
                    {m.role === 'user' ? (
                      <p>{m.content}</p>
                    ) : (
                      <Answer message={m} account={account} navigate={onNavigate} />
                    )}
                  </article>
                ))}
              </div>
              {sending && (
                <div className="ix-wait" role="status">
                  <Loader2 />
                  Waiting for Copilot…
                </div>
              )}
              {chat.cancelled && (
                <p className="ix-note" role="status">
                  Stopped waiting for this reply. The server may still finish the request.
                </p>
              )}
              {sendError && (
                <div className="ix-error" role="alert">
                  {sendError}
                  {lastFailedPrompt && (
                    <button
                      disabled={!ready}
                      onClick={() => void chat.submitPrompt(lastFailedPrompt, { isRetry: true })}
                    >
                      Retry question
                    </button>
                  )}
                </div>
              )}
            </div>
            <form
              className="ix-compose"
              ref={form}
              onSubmit={(e) => {
                e.preventDefault();
                if (ready) void chat.submitPrompt(inputValue);
              }}
            >
              {validationError && (
                <p role="alert" className="ix-error">
                  {validationError}
                </p>
              )}
              {source && (
                <div className="ix-linked">
                  <FileText />
                  {source.alert.record_label || source.alert.module}
                  <button
                    type="button"
                    aria-label="Remove alert context"
                    onClick={() => chat.attachInsight(null)}
                  >
                    <X />
                  </button>
                </div>
              )}
              <div className="ix-write">
                <textarea
                  aria-label="Message Copilot"
                  ref={chat.textareaRef}
                  rows={2}
                  disabled={!ready && !review}
                  value={inputValue}
                  onChange={(e) => {
                    chat.setInputValue(e.target.value);
                    chat.setValidationError(null);
                  }}
                  maxLength={MAX_MESSAGE_LENGTH}
                  onKeyDown={ready ? chat.handleKeyDown : undefined}
                  placeholder="Ask a business question…"
                />
                {sending ? (
                  <button
                    type="button"
                    className="ix-send"
                    aria-label="Stop waiting"
                    onClick={chat.stop}
                  >
                    <Square />
                  </button>
                ) : (
                  <button
                    className="ix-send"
                    aria-label="Send"
                    disabled={!ready || !inputValue.trim()}
                  >
                    <Send />
                  </button>
                )}
              </div>
              <div className="ix-hint">
                <span>
                  {review
                    ? 'Draft only · No AI response in preview'
                    : source
                      ? 'Only the text you send is shared with Copilot.'
                      : 'Enter to send · Shift + Enter for a new line'}
                </span>
                <span>
                  {inputValue.length}/{MAX_MESSAGE_LENGTH}
                </span>
              </div>
            </form>
          </section>
          {source && mobile
            ? inspect && (
                <Dialog title="Alert source" variant="ix-sheet" onClose={() => setInspect(false)}>
                  {context}
                </Dialog>
              )
            : context}
        </div>
      </div>
    </WorkspaceShell>
  );
}
