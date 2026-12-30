/**
 * Automatio's agent, over the endpoint a signed-in app may use (/api/v1/mcp,
 * JSON-RPC over HTTP). Three calls: which task tools the member allowed, start
 * a task, read a task.
 */
import { NotConnected, accessToken } from './auth.js';
import { AUTOMATIO } from './config.js';

const START_TIMEOUT_MS = 45_000;
/** Reading a task waits on the server for up to 40 seconds. */
const READ_TIMEOUT_MS = 60_000;

export const FINISHED = ['completed', 'failed', 'cancelled', 'awaiting_input'];

/** The tools that run a task, widest first, each with the one that reads it. */
const TASK_TOOLS = [
  { start: 'run_task', read: 'get_task', text: 'task' },
  { start: 'browse_web', read: 'get_browse_job', text: 'request' },
];

/** Automatio refused, in its own words. */
export class Refused extends Error {
  constructor(message, { status, url, retryAfter, code } = {}) {
    super(message);
    this.name = 'Refused';
    Object.assign(this, { status, url, retryAfter, code });
  }
}

/** The request did not arrive, or its answer did not. */
export class ConnectionLost extends Error {
  constructor() {
    super('The connection to Automatio was lost.');
    this.name = 'ConnectionLost';
  }
}

export const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** The JSON-RPC answer, sent as JSON or as one server-sent event. */
function readAnswer(text) {
  const line = text.split('\n').find((l) => l.startsWith('data:'));
  try {
    return JSON.parse(line ? line.slice(5) : text);
  } catch {
    return null;
  }
}

async function rpc(token, method, params, timeoutMs) {
  let response;
  let text;
  try {
    response = await fetch(`${AUTOMATIO}/api/v1/mcp`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    text = await response.text();
  } catch {
    throw new ConnectionLost();
  }
  const body = readAnswer(text);
  if (!response.ok) {
    if (!body && response.status >= 500) throw new ConnectionLost();
    const said = typeof body?.error === 'string' ? body.error : `Automatio answered with status ${response.status}.`;
    const fix = body?.remedy?.action;
    throw new Refused(fix ? `${said.replace(/[.!]?$/, '.')} ${fix}` : said, {
      status: response.status,
      url: body?.remedy?.url,
      retryAfter: Number(response.headers.get('retry-after')) || undefined,
    });
  }
  if (!body) throw new ConnectionLost();
  if (body.error) throw new Refused(body.error.message || 'Automatio refused this request.', { code: body.error.code });
  return body.result;
}

/** One call as the connected member; a token refused once is renewed once. */
async function call(t, method, params, timeoutMs) {
  const token = await accessToken(t);
  try {
    return await rpc(token, method, params, timeoutMs);
  } catch (error) {
    if (error.status !== 401) throw error;
    const renewed = await accessToken(t, token);
    try {
      return await rpc(renewed, method, params, timeoutMs);
    } catch (again) {
      throw again.status === 401 ? new NotConnected('Your Automatio connection has ended. Connect again to go on.') : again;
    }
  }
}

/** The task tool this connection may use, or null when no box for one was ticked. */
export async function findTaskTool(access) {
  let tools;
  try {
    ({ tools } = await rpc(access, 'tools/list', {}, START_TIMEOUT_MS));
  } catch (error) {
    // Automatio's answer to a connection that may use no tool at all.
    if (error.code === -32601) return null;
    throw error;
  }
  const names = new Set(tools.map((tool) => tool.name));
  return TASK_TOOLS.find((tool) => names.has(tool.start))?.start ?? null;
}

async function callTool(t, name, args, timeoutMs) {
  const result = await call(t, 'tools/call', { name, arguments: args }, timeoutMs);
  const text = result.content?.find((part) => part.type === 'text')?.text ?? '';
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = null;
  }
  if (result.isError) throw new Refused(data?.error || text || 'Automatio refused this request.');
  if (!data) throw new ConnectionLost();
  return data;
}

/**
 * Start a task. Automatio gives the same words, sent again within ten minutes,
 * the task that is already running, so a lost answer is asked for again and
 * never starts (or bills) a second task.
 */
export async function startTask(t, tool, words, jobId) {
  const names = TASK_TOOLS.find((entry) => entry.start === tool);
  for (let attempt = 1; ; attempt++) {
    try {
      return await callTool(t, names.start, { [names.text]: words, ...(jobId ? { jobId } : {}) }, START_TIMEOUT_MS);
    } catch (error) {
      if (!(error instanceof ConnectionLost) || attempt === 3) throw error;
      await wait(attempt * 2000);
    }
  }
}

/** Read a task: `{ jobId, status, result?, creditsSpent?, note? }`. */
export function readTask(t, task) {
  const names = TASK_TOOLS.find((entry) => entry.start === task.tool);
  return callTool(t, names.read, { jobId: task.jobId }, READ_TIMEOUT_MS);
}
