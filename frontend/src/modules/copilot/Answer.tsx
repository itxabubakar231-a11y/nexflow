import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowUpRight, Check, Copy } from 'lucide-react';
import type { ChatMessage } from '../../hooks/useCopilot';
import { destinations, type Account, type Navigate } from '../../layouts/workspace';
import './answer.css';

// Deliberately small, text-only Markdown subset. No HTML or model-provided URLs.
function inline(value: string) {
  return value
    .split(/(\*\*[^*\n]+\*\*|`[^`\n]+`)/g)
    .map((s, i) =>
      i % 2 === 0 ? (
        s
      ) : s.startsWith('**') ? (
        <strong key={i}>{s.slice(2, -2)}</strong>
      ) : (
        <code key={i}>{s.slice(1, -1)}</code>
      )
    );
}
const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((t) => t.trim());
const bullet = /^\s*(?:[-*+] |\d+[.)] )/;
export function AnswerBody({ text }: { text: string }) {
  const lines = text.replace(/\r/g, '').split('\n');
  const out: ReactNode[] = [];
  for (let i = 0; i < lines.length;) {
    const start = i,
      line = lines[i++].trim();
    if (!line) continue;
    const head = cells(line);
    const rule = cells(lines[i] ?? '');
    if (
      head.length > 1 &&
      rule.length === head.length &&
      rule.every((c) => /^:?-{3,}:?$/.test(c))
    ) {
      i++;
      const body: string[][] = [];
      while (i < lines.length && cells(lines[i]).length === head.length)
        body.push(cells(lines[i++]));
      out.push(
        <div
          key={start}
          role="region"
          tabIndex={0}
          aria-label="Response table"
          className="ans-table"
        >
          <table>
            <thead>
              <tr>
                {head.map((h, k) => (
                  <th key={k} scope="col">
                    {inline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {body.map((row, j) => (
                <tr key={j}>
                  {row.map((v, k) => (
                    <td key={k}>{inline(v)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    } else if (bullet.test(line)) {
      const ordered = /^\d/.test(line),
        List = ordered ? 'ol' : 'ul';
      const items = [line];
      while (i < lines.length && bullet.test(lines[i]) && /^\d/.test(lines[i].trim()) === ordered)
        items.push(lines[i++]);
      out.push(
        <List key={start} start={ordered ? parseInt(line, 10) : undefined}>
          {items.map((v, k) => (
            <li key={k}>{inline(v.replace(bullet, ''))}</li>
          ))}
        </List>
      );
    } else if (/^#{1,6} /.test(line)) {
      out.push(<h4 key={start}>{inline(line.replace(/^#+ /, ''))}</h4>);
    } else out.push(<p key={start}>{inline(line)}</p>);
  }
  return <div className="ans-body">{out}</div>;
}
export function Answer({
  message,
  account,
  navigate,
}: {
  message: ChatMessage;
  account: Account;
  navigate: Navigate;
}) {
  const [status, setStatus] = useState('');
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  async function copy() {
    try {
      await navigator.clipboard.writeText(message.content);
      setStatus('Copied');
    } catch {
      setStatus('Select the response and copy manually.');
    }
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setStatus(''), 2600);
  }
  return (
    <div className="ans-result">
      <AnswerBody text={message.content} />
      {!!message.evidence?.length && (
        <section className="ans-evidence" aria-label="Response evidence">
          <h4>Sources</h4>
          {message.evidence.map((ev, i) => {
            const access =
              Object.hasOwn(destinations, ev.module_section) && account.canView(ev.module_section);
            return (
              <details key={i}>
                <summary>{ev.module}</summary>
                {access ? (
                  <>
                    <p>{ev.summary}</p>
                    <button onClick={() => navigate(ev.module_section)}>
                      Open {destinations[ev.module_section][0]} <ArrowUpRight />
                    </button>
                  </>
                ) : (
                  <p>Source unavailable for this role.</p>
                )}
              </details>
            );
          })}
        </section>
      )}
      <div className="ans-copy">
        <button aria-label="Copy response" onClick={copy}>
          {status === 'Copied' ? <Check /> : <Copy />} Copy
        </button>
        <span role="status">{status}</span>
      </div>
    </div>
  );
}
