import { NotConnected, saveConnection } from './auth.js';
import { el, link, show } from './ui.js';

const CONNECT_PAGE = new URL('../connect.html', import.meta.url).href;

const isConnection = (value) => {
  try {
    return Boolean(JSON.parse(value).refresh);
  } catch {
    return false;
  }
};

/** Asks the member to connect Automatio, then runs `then`. */
export function showConnect(t, root, { then, reason }) {
  const problem = el('p', { className: 'problem', role: 'alert' });
  const button = el(
    'button',
    {
      className: 'mod-primary',
      type: 'button',
      onclick: () => {
        problem.textContent = '';
        // The window stays the member's to close, so the button stays usable.
        t.authorize(CONNECT_PAGE, { width: 560, height: 640, validToken: isConnection })
          .then((value) => saveConnection(t, JSON.parse(value)))
          .then(then)
          .catch((error) => {
            problem.textContent = error.message;
          });
      },
    },
    'Connect Automatio'
  );
  show(
    root,
    reason && el('p', {}, reason),
    el('p', {}, 'Automatio is an AI agent. It does the work a card describes in a browser in the cloud and brings back the result.'),
    el('p', { className: 'quiet' }, 'You need your own Automatio account. Free to start: 1,000 credits, no card. ', link('https://automatio.ai/pricing', 'Pricing')),
    button,
    problem
  );
}

export const needsConnection = (error) => error instanceof NotConnected;
