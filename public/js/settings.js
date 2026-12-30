/* global TrelloPowerUp */
import { disconnect, loadConnection } from './auth.js';
import { showConnect } from './connect-view.js';
import { el, link, show } from './ui.js';

const t = TrelloPowerUp.iframe();
const root = document.getElementById('app');
const fit = () => t.sizeTo('#app').catch(() => {});

async function render() {
  if (!(await loadConnection(t))) {
    showConnect(t, root, { then: render });
    fit();
    return;
  }
  const button = el(
    'button',
    {
      className: 'mod-danger',
      type: 'button',
      onclick: async () => {
        button.disabled = true;
        // Signed out here even when Automatio could not be told.
        await disconnect(t).catch(() => {});
        render();
      },
    },
    'Disconnect Automatio'
  );
  show(
    root,
    el('p', {}, 'Your Automatio account is connected in this browser. Tasks you start use your credits.'),
    el('p', {}, link('https://automatio.ai/integrations?tab=api-keys', 'Daily limit and connections in Automatio')),
    button
  );
  fit();
}
render();
