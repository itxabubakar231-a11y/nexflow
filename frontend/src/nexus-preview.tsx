// Standalone entry. The production route never imports fixtures or mounts this tree.
import { createRoot } from 'react-dom/client';
import { useState, useEffect } from 'react';
import { PulseWorkspace } from './pages/BusinessPulsePage';
import { CopilotWorkspace } from './pages/CopilotPage';
import { NexusWorkspace, type NexusReview } from './pages/BusinessNexusPage';
import { useCopilot } from './hooks/useCopilot';
import { Dialog } from './components/Dialog';
import { destinations, type Account, type Section } from './layouts/workspace';
import snapshot from '../review/nexus.json';
import './styles/index.css';
const review = snapshot as NexusReview;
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
  const [route, change] = useState(location.hash.split('?')[0]);
  const [other, show] = useState<Section>();
  function go(section: Section) {
    if (['nexus', 'copilot', 'pulse'].includes(section)) location.hash = section;
    else show(section);
  }
  useEffect(() => {
    function navigate() {
      change(location.hash.split('?')[0]);
      window.scrollTo(0, 0);
    }
    window.addEventListener('hashchange', navigate);
    return () => window.removeEventListener('hashchange', navigate);
  }, []);
  const shared = { account, review, onNavigate: go };
  return (
    <>
      {route === '#copilot' ? (
        <CopilotWorkspace {...shared} chat={chat} />
      ) : route === '#pulse' ? (
        <PulseWorkspace
          {...shared}
          onInspect={chat.attachInsight}
          initialAlert={chat.linked?.alert.id}
        />
      ) : (
        <NexusWorkspace
          {...shared}
          onAsk={(q) => {
            chat.attachInsight(null);
            chat.setInputValue(q);
            go('copilot');
          }}
        />
      )}
      {other && (
        <Dialog title={destinations[other][0]} onClose={() => show(undefined)}>
          The offline review includes Business Nexus, Business Pulse and Copilot drafting. Open the
          signed-in app for other modules.
        </Dialog>
      )}
    </>
  );
}
createRoot(document.getElementById('root')!).render(<Preview />);
