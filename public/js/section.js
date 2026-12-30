/* global TrelloPowerUp */
import { ConnectionLost, FINISHED, Refused, readTask, wait } from './automatio.js';
import { addComment, canComment } from './comment.js';
import { AUTOMATIO, TRELLO_CLIENT_ID } from './config.js';
import { needsConnection, showConnect } from './connect-view.js';
import { getTask, isMine, setTask } from './task-store.js';
import { el, link, markdown, show } from './ui.js';

const t = TrelloPowerUp.iframe(
  TRELLO_CLIENT_ID
    ? { clientId: TRELLO_CLIENT_ID, redirectUri: new URL('../trello-callback.html', import.meta.url).href }
    : {}
);
const root = document.getElementById('app');
const MAX_HEIGHT = 600;
const PAUSE_MS = 3000;

const STATUS = {
  running: 'Working on it',
  completed: 'Done',
  failed: 'The task failed',
  cancelled: 'The task was stopped',
  awaiting_input: 'Automatio needs an answer from you',
};

/** Counts renders, so a loop of an older render ends by itself. */
let turn = 0;

/** The result on screen: Trello renders again on every change of the card, and that is no reason to ask again. */
let shown = { of: '', answer: null };
const runOf = (task) => `${task.jobId}:${task.startedAt}`;

const fit = () => t.sizeTo(Math.min(root.scrollHeight + 8, MAX_HEIGHT)).catch(() => {});

const head = (task, status) =>
  el(
    'div',
    { className: 'head' },
    el('span', { className: `dot ${status}` }),
    el('strong', {}, STATUS[status] ?? status),
    el('span', { className: 'quiet asked', title: task.asked }, task.asked)
  );

const openInAutomatio = (task) => link(`${AUTOMATIO}/chat/${encodeURIComponent(task.jobId)}`, 'Open in Automatio');

function showResult(task, answer) {
  const said = answer.result || answer.note || '';
  const note = el('span', { className: 'quiet', role: 'status' });
  const copy = el(
    'button',
    {
      type: 'button',
      onclick: async () => {
        try {
          await navigator.clipboard.writeText(said);
          note.textContent = 'Copied.';
        } catch {
          note.textContent = 'This browser did not allow the copy. Select the text instead.';
        }
      },
    },
    'Copy'
  );
  const comment = el(
    'button',
    {
      type: 'button',
      onclick: async () => {
        comment.disabled = true;
        note.textContent = '';
        try {
          await addComment(t, said);
          note.textContent = 'Added as a comment.';
        } catch (error) {
          comment.disabled = false;
          note.textContent = error.message;
        }
      },
    },
    'Add as comment'
  );
  const again = el(
    'button',
    {
      type: 'button',
      onclick: (event) =>
        t.popup({ title: 'Ask Automatio', url: './task.html', height: 260, args: { followUp: task.jobId }, mouseEvent: event }),
    },
    'Ask for more'
  );
  const done = answer.status === 'completed' && Boolean(answer.result);
  show(
    root,
    head(task, answer.status),
    said ? markdown(said) : el('p', { className: 'quiet' }, 'There is no text to show. Open the task in Automatio to see what happened.'),
    answer.stoppedAtLimit && el('p', { className: 'quiet' }, 'It stopped at the credit limit of one task.'),
    el(
      'div',
      { className: 'actions' },
      done && canComment(t) && comment,
      done && copy,
      answer.status !== 'awaiting_input' && again,
      openInAutomatio(task),
      typeof answer.creditsSpent === 'number' &&
        el('span', { className: 'quiet' }, `${Math.round(answer.creditsSpent).toLocaleString('en-US')} credits`),
      note
    )
  );
  fit();
}

async function follow(task, mine) {
  if (shown.of === runOf(task)) {
    showResult(task, shown.answer);
    return;
  }
  const problem = el('p', { className: 'quiet', role: 'status' });
  show(
    root,
    head(task, task.status),
    task.status === 'running' && el('p', { className: 'quiet' }, 'You can close this card. The task goes on without it.'),
    problem,
    openInAutomatio(task)
  );
  fit();
  while (mine === turn) {
    try {
      const answer = await readTask(t, task);
      if (mine !== turn) return;
      if (FINISHED.includes(answer.status)) {
        shown = { of: runOf(task), answer };
        showResult(task, answer);
        if (task.status !== answer.status || !task.seen) {
          await setTask(t, { ...task, status: answer.status, endedAt: task.endedAt ?? Date.now(), seen: true });
        }
        return;
      }
      problem.textContent = '';
    } catch (error) {
      if (needsConnection(error)) {
        showConnect(t, root, { reason: `${error.message} The task is not lost.`, then: render });
        fit();
        return;
      }
      if (error instanceof Refused && error.status !== 429 && error.status !== 503) {
        problem.textContent = error.message;
        fit();
        return;
      }
      problem.textContent = error instanceof ConnectionLost ? 'No answer from Automatio. Trying again.' : error.message;
      fit();
      await wait((error.retryAfter ?? 10) * 1000);
    }
    await wait(PAUSE_MS);
  }
}

async function render() {
  const mine = ++turn;
  const task = await getTask(t);
  if (mine !== turn) return;
  if (!task) {
    show(root);
  } else if (isMine(t, task)) {
    await follow(task, mine);
  } else {
    show(
      root,
      head(task, task.status),
      el(
        'p',
        { className: 'quiet' },
        task.status === 'running'
          ? 'Another member gave this card to Automatio. The status changes when they open the board.'
          : 'Another member gave this card to Automatio. They can add the result as a comment.'
      )
    );
    fit();
  }
}

// Trello calls this at the start and again when the data of the card changes.
t.render(render);
