// Standalone sample only. Never imported by the app entry.
import { createRoot } from 'react-dom/client';
import { useState, useEffect } from 'react';
import { Studio } from './pages/WorkflowAutomationPage';
import type { Sample, Link } from './modules/automation/studio';
import { PulseWorkspace } from './pages/BusinessPulsePage';
import { CopilotWorkspace } from './pages/CopilotPage';
import { NexusWorkspace, type NexusReview } from './pages/BusinessNexusPage';
import { Dialog } from './components/Dialog';
import { useCopilot } from './hooks/useCopilot';
import { destinations, type Account, type Section } from './layouts/workspace';
import snapshot from '../review/nexus.json';
import data from '../review/studio.json';
import { formatCurrency } from './modules/dashboard/formatters';
import './styles/index.css';
const review = snapshot as NexusReview;
const sample = data as Sample;
const account: Account = {
  name: 'Amina Shah',
  workspace: 'Studio North',
  role: 'Founder',
  preview: true,
  canView: () => true,
  canCreate: () => false,
};

function Preview() {
  const chat = useCopilot(false);
  const [route, set] = useState(location.hash.split('?')[0]),
    [other, show] = useState<Section>();
  const [record, read] = useState<{ label: string; title: string; info: string }>();
  function go(s: Section) {
    if (['automation', 'nexus', 'copilot', 'pulse'].includes(s)) location.hash = s;
    else show(s);
  }
  function open({ hash }: Link) {
    if (hash === '#tasks?record=' + data.task.id)
      read({
        label: 'Task',
        title: data.task.title,
        info: [
          data.task.status,
          data.task.priority + ' priority',
          'Due ' + data.task.due_date,
        ].join(' · '),
      });
    else if (hash === '#customers?followUp=' + data.followUp.id)
      read({
        label: 'CRM follow-up',
        title: data.followUp.title,
        info: [data.followUp.status, 'Due ' + data.followUp.due_date, data.followUp.notes].join(
          ' · '
        ),
      });
    else if (hash === '#finance?record=' + review.invoice.id)
      read({
        label: 'Invoice',
        title: review.invoice.invoice_number,
        info: [
          review.invoice.status,
          formatCurrency(review.invoice.balance_due) + ' outstanding',
          'Due ' + review.invoice.due_date,
        ].join(' · '),
      });
    else if (hash.startsWith('#pulse') || hash.startsWith('#nexus')) location.hash = hash;
  }
  useEffect(() => {
    function routeChanged() {
      set(location.hash.split('?')[0]);
      window.scrollTo(0, 0);
    }
    window.addEventListener('hashchange', routeChanged);
    return () => window.removeEventListener('hashchange', routeChanged);
  }, []);
  const shared = { account, review, onNavigate: go };
  function ask(text: string) {
    chat.attachInsight(null);
    chat.setInputValue(text);
    go('copilot');
  }
  return (
    <>
      {route === '#nexus' ? (
        <NexusWorkspace {...shared} onAsk={ask} />
      ) : route === '#pulse' ? (
        <PulseWorkspace
          {...shared}
          onInspect={chat.attachInsight}
          initialAlert={chat.linked?.alert.id}
        />
      ) : route === '#copilot' ? (
        <CopilotWorkspace {...shared} chat={chat} />
      ) : (
        <Studio account={account} onNavigate={go} sample={sample} previewLink={open} onAsk={ask} />
      )}
      {record && (
        <Dialog title={record.label} variant="ws-dialog" onClose={() => read(undefined)}>
          <p>Sample record · Read only</p>
          <h3>{record.title}</h3>
          <p>{record.info}</p>
        </Dialog>
      )}
      {other && (
        <Dialog title={destinations[other][0]} onClose={() => show(undefined)}>
          This offline case includes workflow inspection, Business Nexus, Pulse and Copilot
          drafting. Open the signed-in app for the full workspace.
        </Dialog>
      )}
    </>
  );
}
createRoot(document.getElementById('root')!).render(<Preview />);
