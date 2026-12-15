// Offline review entry only. A snapshot exported from the upstream Python tests.
import { createRoot } from 'react-dom/client';
import { useEffect, useState } from 'react';
import { PulseWorkspace } from './pages/BusinessPulsePage';
import { CopilotWorkspace } from './pages/CopilotPage';
import { useCopilot } from './hooks/useCopilot';
import { Dialog } from './components/Dialog';
import { destinations, type Account, type Section } from './layouts/workspace';
import type { ReviewData } from './modules/intelligence/links';
import snapshot from '../review/intelligence.json';
import './styles/index.css';

const review = snapshot as ReviewData;
const account: Account = {
  name: '',
  workspace: 'Pulse review',
  role: 'Read-only',
  preview: true,
  canView: (section) => section !== 'nexus',
  canCreate: () => false,
};
function Review() {
  const chat = useCopilot(false);
  const [route, change] = useState('pulse');
  const [other, setOther] = useState<Section>();
  function go(s: Section) {
    if (s !== 'copilot' && s !== 'pulse') {
      setOther(s);
      return;
    }
    location.hash = s;
  }
  useEffect(() => {
    function routeChanged() {
      change(location.hash === '#copilot' ? 'copilot' : 'pulse');
      window.scrollTo(0, 0);
    }
    routeChanged();
    window.addEventListener('hashchange', routeChanged);
    return () => window.removeEventListener('hashchange', routeChanged);
  }, []);
  return (
    <>
      {route === 'pulse' ? (
        <PulseWorkspace
          {...{ account, review }}
          onNavigate={go}
          onInspect={chat.attachInsight}
          initialAlert={chat.linked?.alert.id}
        />
      ) : (
        <CopilotWorkspace {...{ account, review, chat }} onNavigate={go} />
      )}
      {other && (
        <Dialog title={destinations[other][0]} onClose={() => setOther(undefined)}>
          <p>
            This offline preview covers Business Pulse and AI Copilot. Open the application for
            other modules.
          </p>
        </Dialog>
      )}
    </>
  );
}
createRoot(document.getElementById('root')!).render(<Review />);
