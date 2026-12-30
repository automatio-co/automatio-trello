/* global TrelloPowerUp */
import { loadConnection } from './auth.js';
import { showConnect } from './connect-view.js';
import { el, show } from './ui.js';

const t = TrelloPowerUp.iframe();
const root = document.getElementById('app');

async function render() {
  if (await loadConnection(t)) {
    show(root, el('strong', {}, 'Automatio is connected. Open a card to start.'));
  } else {
    showConnect(t, root, { then: render });
  }
}
render();
