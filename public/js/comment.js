/** "Add as comment": the one thing that needs a Trello permission, asked for at the first use. */
import { MAX_COMMENT_CHARS, TRELLO_CLIENT_ID, TRELLO_SCOPES } from './config.js';

export const canComment = (t) => Boolean(TRELLO_CLIENT_ID) && t.memberCanWriteToModel('card');

async function trelloToken(t, renew) {
  const client = t.getOAuth2ApiClient();
  const token = renew ? null : await client.getAccessToken();
  if (token) return token;
  await client.authorize({ scopes: TRELLO_SCOPES });
  return client.getAccessToken();
}

/**
 * An answer can hold "@card" or "@somebody", and Trello would notify people.
 * An invisible joiner after the @ keeps the words and stops that. Trello reads
 * no names inside code and addresses, so those stay as they are.
 */
const QUIET = /\\[`\\]|^ {0,3}```[^`\n]*\n[\s\S]*?(?:^ {0,3}```|$(?![\s\S]))|(`+)(?!`)[^\n]*?(?<!`)\1(?!`)|`+|https?:\/\/[^\s<>()[\]]+|(?<!\w)@(?=\w)/gm;
export const withoutMentions = (text) => text.replace(QUIET, (part) => (part === '@' ? '@\u2060' : part));

const post = (token, card, text) =>
  fetch(`https://api.trello.com/1/cards/${card}/actions/comments`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  });

export async function addComment(t, result) {
  const { card } = t.getContext();
  const quiet = withoutMentions(result);
  const text = quiet.length > MAX_COMMENT_CHARS ? `${quiet.slice(0, MAX_COMMENT_CHARS)}\n\n[cut: the full text is in Automatio]` : quiet;
  let response = await post(await trelloToken(t), card, text);
  // The permission is given for one Workspace: this board can be in another.
  if (response.status === 401 || response.status === 403) response = await post(await trelloToken(t, true), card, text);
  if (!response.ok) throw new Error(`Trello did not take the comment (status ${response.status}).`);
}
