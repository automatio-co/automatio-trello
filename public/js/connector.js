/* global TrelloPowerUp */
import { disconnect, loadConnection } from './auth.js';
import { FINISHED, readTask } from './automatio.js';
import { getTask, isMine, setTask } from './task-store.js';

const icon = (name) => new URL(`../img/${name}.svg`, import.meta.url).href;
const GRAY = icon('icon-gray');
const BUTTON_ICON = { dark: icon('icon-light'), light: GRAY };
const REFRESH_SECONDS = 30;

const BADGES = {
  running: { text: 'Automatio: working', color: 'blue' },
  completed: { text: 'Automatio: result ready', color: 'green' },
  awaiting_input: { text: 'Automatio: needs an answer', color: 'orange' },
  failed: { text: 'Automatio: failed', color: 'red' },
  cancelled: { text: 'Automatio: stopped', color: 'light-gray' },
};

/**
 * Tasks being read at the moment. Reading waits on the server for up to 40
 * seconds, and a badge has to answer at once: it shows what is known, and the
 * read writes the new state on the card when it comes.
 */
const reading = new Set();

function readInBackground(t, task) {
  if (reading.has(task.jobId)) return;
  reading.add(task.jobId);
  readTask(t, task)
    .then(async ({ status }) => {
      const current = await getTask(t);
      if (FINISHED.includes(status) && current?.jobId === task.jobId && current.startedAt === task.startedAt) {
        await setTask(t, { ...current, status, endedAt: Date.now() });
      }
    })
    // Not connected in this browser, or Automatio did not answer: the badge
    // asks again later, and the card's own section says what is wrong.
    .catch(() => {})
    .finally(() => reading.delete(task.jobId));
}

async function badges(t) {
  const task = await getTask(t);
  if (!task || task.seen || !BADGES[task.status]) return [];
  const badge = { ...BADGES[task.status], icon: GRAY };
  if (task.status !== 'running' || !isMine(t, task)) return [badge];
  return [
    {
      dynamic: () => {
        readInBackground(t, task);
        return { ...badge, refresh: REFRESH_SECONDS };
      },
    },
  ];
}

const openTask = (t) => t.popup({ title: 'Give this to Automatio', url: './task.html', height: 320 });
const openSettings = (t) => t.popup({ title: 'Automatio', url: './settings.html', height: 200 });

TrelloPowerUp.initialize({
  'card-buttons': () => [{ icon: BUTTON_ICON, text: 'Give this to Automatio', callback: openTask, condition: 'edit' }],
  'card-back-section': async (t) =>
    (await getTask(t))
      ? {
          title: 'Automatio',
          icon: GRAY,
          content: { type: 'iframe', url: t.signUrl('./section.html'), height: 80 },
        }
      : null,
  'card-badges': badges,
  'authorization-status': async (t) => ({ authorized: Boolean(await loadConnection(t)) }),
  'show-authorization': openSettings,
  'show-settings': openSettings,
  'on-enable': (t) => t.modal({ title: 'Automatio for Trello', url: './welcome.html', height: 520 }),
  'remove-data': (t) => disconnect(t),
});
