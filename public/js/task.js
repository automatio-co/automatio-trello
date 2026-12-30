/* global TrelloPowerUp */
import { loadConnection } from './auth.js';
import { ConnectionLost, startTask } from './automatio.js';
import { MAX_TASK_CHARS } from './config.js';
import { needsConnection, showConnect } from './connect-view.js';
import { getTask, newTask, setTask } from './task-store.js';
import { el, link, show } from './ui.js';

const t = TrelloPowerUp.iframe();
const root = document.getElementById('app');
const followUp = t.arg('followUp');

const fit = () => t.sizeTo('#app').catch(() => {});

async function start(words, button, problem) {
  button.disabled = true;
  button.textContent = 'Starting';
  problem.replaceChildren();
  try {
    const { tool } = (await loadConnection(t)) ?? {};
    const started = await startTask(t, tool, words, followUp);
    await setTask(t, newTask(t, started, tool, words));
    await t.closePopup();
  } catch (error) {
    if (needsConnection(error)) {
      await showForm(words, error.message);
      return;
    }
    button.disabled = false;
    button.textContent = 'Start';
    problem.append(
      error instanceof ConnectionLost
        ? 'Automatio did not answer. The task may have started: press Start again with the same words within ten minutes and it will not run twice.'
        : error.message
    );
    if (error.url) problem.append(' ', link(error.url, 'Open Automatio'));
    fit();
  }
}

async function showForm(words, reason) {
  if (!(await loadConnection(t))) {
    showConnect(t, root, { reason, then: () => showForm(words) });
    fit();
    return;
  }
  const running = (await getTask(t))?.status === 'running';
  const text = el('textarea', { id: 'words', rows: 8, maxLength: MAX_TASK_CHARS, value: words, required: true });
  const problem = el('p', { className: 'problem', role: 'alert' });
  const button = el('button', { className: 'mod-primary', type: 'submit' }, 'Start');
  show(
    root,
    el(
      'form',
      {
        onsubmit: (event) => {
          event.preventDefault();
          if (text.value.trim()) start(text.value.trim(), button, problem);
        },
      },
      el('label', { htmlFor: 'words' }, followUp ? 'What should Automatio do next?' : 'What should Automatio do?'),
      text,
      running && !followUp && el('p', { className: 'problem' }, 'A task is running on this card. A new one takes its place here; the first keeps running in Automatio.'),
      el('p', { className: 'quiet' }, 'This text is sent to Automatio. The task uses your credits and can take several minutes.'),
      button,
      problem
    )
  );
  text.focus();
  fit();
}

t.card('name', 'desc')
  .then((card) => showForm(followUp ? '' : [card.name, card.desc].filter(Boolean).join('\n\n').slice(0, MAX_TASK_CHARS)))
  .catch((error) => {
    show(root, el('p', { className: 'problem' }, error.message));
  });
