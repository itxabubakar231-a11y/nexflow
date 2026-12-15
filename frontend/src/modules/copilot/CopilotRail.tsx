import { useEffect, useRef, useState } from 'react';
import { Answer } from './Answer';
import { ArrowRight, ChevronDown, ExternalLink, Send, Square, X } from 'lucide-react';
import { Brand } from '../../components/Brand';
import { MAX_MESSAGE_LENGTH, useCopilot } from '../../hooks/useCopilot';
import { destinations, type Account, type Navigate, type Section } from '../../layouts/workspace';
import type { DashboardOverviewResponse, PulseHealthScore } from '../../types/api';
import { formatCurrency } from '../dashboard/formatters';

interface RailProps {
  data?: DashboardOverviewResponse;
  health?: PulseHealthScore;
  account: Account;
  navigate: Navigate;
  chat: ReturnType<typeof useCopilot>;
  close: () => void;
  previewQuestions?: string[];
}

function Brief({
  data,
  health,
  account,
  navigate,
}: Pick<RailProps, 'data' | 'health' | 'account' | 'navigate'>) {
  const [visible, setVisible] = useState(true);
  if (!data) return null;
  const delta = data.comparisons.monthly_revenue_change_pct;
  const invoices = data.finance_summary?.overdue_invoices_count;
  const delayed = data.projects_summary?.delayed_projects;
  const overdue = data.tasks_summary?.overdue_tasks;
  const lines: [Section, string][] = [];
  if (data.monthly_revenue != null) {
    const change = delta != null ? ' (' + (delta > 0 ? '+' : '') + delta + '%)' : '';
    lines.push([
      'finance',
      'Revenue ' +
        formatCurrency(data.monthly_revenue, data.data_status.currency) +
        ' MTD' +
        change +
        '.',
    ]);
  }
  if (invoices != null)
    lines.push([
      'finance',
      invoices + (invoices === 1 ? ' invoice is' : ' invoices are') + ' overdue.',
    ]);
  if (delayed != null)
    lines.push([
      'projects',
      delayed + (delayed === 1 ? ' project is' : ' projects are') + ' behind schedule.',
    ]);
  if (overdue != null && (delayed == null || !delayed || !invoices || health?.score == null))
    lines.push(['tasks', overdue + (overdue === 1 ? ' task is' : ' tasks are') + ' past due.']);
  if (health?.score != null)
    lines.push([
      'pulse',
      'Business Pulse scored ' + health.score + ' out of ' + health.max_score + '.',
    ]);
  if (!lines.length) return null;
  const links = [...new Set(lines.map(([id]) => id))].filter(account.canView).slice(0, 3);
  return (
    <div className="nf-brief">
      <button aria-expanded={visible} onClick={() => setVisible(!visible)}>
        Dashboard summary
        <ChevronDown />
      </button>
      {visible && (
        <div className="nf-message">
          <div>
            <ul>
              {lines.map(([, text]) => (
                <li key={text}>{text}</li>
              ))}
            </ul>
            {!!links.length && (
              <div className="nf-sources">
                View records
                <div>
                  {links.map((id) => {
                    const [name, Icon] = destinations[id];
                    return (
                      <button key={id} onClick={() => navigate(id)}>
                        <Icon />
                        {id === 'pulse' ? 'Pulse' : name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function CopilotRail({
  data,
  health,
  account,
  navigate,
  chat,
  close,
  previewQuestions,
}: RailProps) {
  const {
    messages,
    meta,
    metaLoading,
    metaError,
    sending,
    inputValue,
    sendError,
    lastFailedPrompt,
    validationError,
  } = chat;
  const feed = useRef<HTMLDivElement>(null);
  const preview = !!account.preview;
  const questions =
    previewQuestions ??
    (chat.latestFollowUps.length ? chat.latestFollowUps : chat.suggestedQuestions);
  const ready = !preview && chat.ready;
  const issue =
    (!chat.canSend ? 'Your role allows viewing Copilot only.' : '') ||
    metaError ||
    (meta && !meta.ai_configured
      ? 'Copilot is not configured.'
      : meta && !meta.database_configured
        ? 'Workspace data is unavailable.'
        : '');
  useEffect(() => {
    if (messages.length && feed.current) feed.current.scrollTop = feed.current.scrollHeight;
  }, [messages, sending, sendError]);

  return (
    <aside className="nf-card nf-rail" aria-label="AI Copilot">
      <header>
        <div>
          <Brand small />
          <h2>AI Copilot</h2>
          <button
            className="nf-icon"
            aria-label="Open full Copilot"
            title="Open full Copilot"
            onClick={() => navigate('copilot')}
          >
            <ExternalLink />
          </button>
          <button className="nf-icon" aria-label="Close Copilot" onClick={close}>
            <X />
          </button>
        </div>
        {preview && <p>Sample data · Chat disabled</p>}
      </header>
      <div className="nf-conversation" ref={feed}>
        {!messages.length && <Brief {...{ data, health, account, navigate }} />}
        <div role="log" aria-label="Conversation" aria-live="polite">
          {messages.map((m) =>
            m.role === 'user' ? (
              <p className="nf-question" key={m.id}>
                {m.content}
              </p>
            ) : (
              <div key={m.id} className="nf-message">
                <Brand small />
                <Answer message={m} account={account} navigate={navigate} />
              </div>
            )
          )}
          {sending && <p className="nf-note">Checking workspace records…</p>}
        </div>
        {chat.cancelled && (
          <p role="status" className="nf-note">
            Stopped waiting for the reply.
          </p>
        )}
        {!preview && metaLoading && <div className="nf-skeleton" aria-label="Loading Copilot" />}
        {issue && (
          <div className="nf-notice" role="status">
            {issue}
            <button className="nf-link" onClick={() => void chat.loadSuggestions()}>
              Check again
            </button>
          </div>
        )}
        {sendError && lastFailedPrompt && (
          <div className="nf-notice" role="alert">
            {sendError}
            <button
              className="nf-link"
              disabled={sending}
              onClick={() => void chat.submitPrompt(lastFailedPrompt, { isRetry: true })}
            >
              Retry question
            </button>
          </div>
        )}
        {questions.length > 0 && !sending && (
          <div className="nf-prompts">
            <b>Suggested questions</b>
            {questions.slice(0, 4).map((q) => (
              <button
                key={q}
                disabled={!ready && !preview}
                onClick={() => {
                  chat.setInputValue(q);
                  chat.setValidationError(null);
                  chat.textareaRef.current?.focus();
                }}
              >
                {q}
                <ArrowRight />
              </button>
            ))}
          </div>
        )}
      </div>
      {validationError && (
        <p className="nf-notice" role="alert">
          {validationError}
        </p>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) void chat.submitPrompt(inputValue);
        }}
      >
        <textarea
          rows={1}
          aria-label="Ask Copilot"
          data-initial
          ref={chat.textareaRef}
          value={inputValue}
          maxLength={MAX_MESSAGE_LENGTH}
          disabled={!ready && !preview}
          onChange={(e) => {
            chat.setInputValue(e.target.value);
            chat.setValidationError(null);
          }}
          onKeyDown={ready ? chat.handleKeyDown : undefined}
          placeholder="Ask anything about your business…"
        />
        {sending ? (
          <button type="button" aria-label="Stop waiting" onClick={chat.stop}>
            <Square />
          </button>
        ) : (
          <button
            type="submit"
            disabled={!ready || !inputValue.trim() || sending}
            aria-label="Send question"
            title={preview ? 'Sending is unavailable in the design preview' : 'Send question'}
          >
            <Send />
          </button>
        )}
      </form>
    </aside>
  );
}
