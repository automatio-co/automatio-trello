/**
 * What the board knows about a card's task: its id, how it stands and who
 * started it. Never the result: that stays with the member who started the
 * task until they add it as a comment.
 */
const KEY = 'task';

/** The start of the task's words, for the line that says what was asked. */
const ASKED_CHARS = 200;

export const getTask = (t) => t.get('card', 'shared', KEY, null);
export const setTask = (t, task) => t.set('card', 'shared', KEY, task);

export const newTask = (t, started, tool, words) => ({
  jobId: started.jobId,
  tool,
  status: 'running',
  asked: words.replace(/\s+/g, ' ').trim().slice(0, ASKED_CHARS),
  by: t.getContext().member,
  startedAt: Date.now(),
});

export const isMine = (t, task) => task.by === t.getContext().member;
