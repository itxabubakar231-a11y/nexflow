import { useState } from 'react';
import { Dialog } from '../../components/Dialog';
import { Steps } from './RuleMap';
import { object, payloadScoped, titleFor, type Workflow, type Run } from './studio';

export type Command =
  'run' | 'enable' | 'disable' | 'duplicate' | 'delete' | 'due' | 'approve' | 'retry';
const labels: Record<Command, [string, string]> = {
  run: ['Run manually', 'Run workflow'],
  enable: ['Activate workflow', 'Activate'],
  disable: ['Deactivate workflow', 'Deactivate'],
  duplicate: ['Duplicate workflow', 'Create draft copy'],
  delete: ['Delete workflow', 'Delete workflow'],
  due: ['Check due follow-ups', 'Check and run'],
  approve: ['Approve execution', 'Approve and run'],
  retry: ['Retry failed execution', 'Retry execution'],
};
export function ManualRunModal({
  w,
  ws,
  command,
  run,
  all,
  onClose,
  perform,
}: {
  w?: Workflow;
  ws: string;
  command: Command;
  run?: Run;
  all: Workflow[];
  onClose: () => void;
  perform: (payload: Record<string, unknown>) => Promise<void>;
}) {
  const [text, set] = useState('{}'),
    [review, show] = useState(command !== 'run'),
    [busy, wait] = useState(false),
    [error, fail] = useState('');
  const [heading, button] = labels[command];
  const batch = command === 'due';
  const selected = batch
    ? all.filter((x) => x.trigger_event === 'follow_up.due' && x.status === 'Active')
    : w
      ? [w]
      : [];
  async function submit() {
    if (busy) return;
    let input: unknown;
    try {
      input = JSON.parse(text);
    } catch {
      fail('Enter valid JSON.');
      return;
    }
    if (!object(input) || !payloadScoped(input, ws)) {
      fail('Enter a JSON object for this workspace only.');
      return;
    }
    fail('');
    if (!review) {
      show(true);
      return;
    }
    wait(true);
    try {
      await perform(input);
    } catch (e) {
      fail(
        e instanceof Error
          ? e.message
          : 'Could not verify the result. Refresh history before trying again.'
      );
    } finally {
      wait(false);
    }
  }
  return (
    <Dialog title={heading} variant="ws-dialog" onClose={() => !busy && onClose()}>
      {!batch && <h3>{w?.name}</h3>}
      {command === 'run' && (
        <>
          <p>
            This is a real run, including for draft or inactive workflows. Manual runs bypass event
            status filters. Use Test conditions for a local check.
          </p>
          {!review ? (
            <label>
              Event data (JSON)
              <textarea data-initial rows={7} value={text} onChange={(e) => set(e.target.value)} />
              <small>
                Use current workspace IDs only. Never include credentials. The event is stored in
                execution history.
              </small>
            </label>
          ) : (
            <pre>{text}</pre>
          )}
        </>
      )}
      {review && (
        <>
          {command === 'delete' ? (
            <p className="ws-warning">
              This permanently removes the rule and its entire execution history. Existing business
              records remain.
            </p>
          ) : command === 'duplicate' ? (
            <p>Create a separate draft with the same rules and actions.</p>
          ) : command === 'disable' ? (
            <p>
              Stop new event dispatch. Existing pending runs and manual execution remain available.
            </p>
          ) : (
            <>
              {batch && (
                <p className="ws-warning">
                  This checks pending CRM reminders due today or earlier across the workspace. Every
                  matching active rule can run. New or changed rules may also apply.
                </p>
              )}
              {command === 'retry' && (
                <p className="ws-warning">
                  This runs the current rule again with the original payload and approves its
                  actions immediately. Earlier steps may have succeeded. Check for duplicates before
                  retrying.
                </p>
              )}
              {command === 'approve' && (
                <p className="ws-warning">
                  The original {run?.branch_taken} branch will execute with the current saved
                  actions. The conditions are not evaluated again.
                </p>
              )}
              {selected.map((rule) => (
                <div key={rule.id} className="ws-confirm">
                  <h4>{batch ? rule.name : titleFor[rule.trigger_event]}</h4>
                  {command !== 'approve' && command !== 'retry' && (
                    <p>
                      {rule.requires_confirmation
                        ? 'Matching actions wait for approval.'
                        : 'Matching actions can immediately change business records.'}
                    </p>
                  )}
                  {(['THEN', 'ELSE'] as const).map((branch) => {
                    const list = branch === 'THEN' ? rule.actions : rule.else_actions;
                    return list.length &&
                      (command !== 'approve' || branch === run?.branch_taken) ? (
                      <div key={branch}>
                        <small>{branch}</small>
                        <Steps list={list} />
                      </div>
                    ) : null;
                  })}
                </div>
              ))}
            </>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <footer>
        <button className="nf-button" disabled={busy} onClick={onClose}>
          Cancel
        </button>
        {review && command === 'run' && (
          <button disabled={busy} className="ws-link" onClick={() => show(false)}>
            Edit data
          </button>
        )}
        <button
          disabled={busy}
          className={'nf-button primary ' + (command === 'delete' ? 'ws-delete' : '')}
          onClick={submit}
        >
          {busy ? 'Waiting…' : review ? button : 'Review run'}
        </button>
      </footer>
    </Dialog>
  );
}
