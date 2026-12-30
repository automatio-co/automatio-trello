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

const post = (token, card, text) =>
  fetch(`https://api.trello.com/1/cards/${card}/actions/comments`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  });

export async function addComment(t, result) {
  const { card } = t.getContext();
  const text = result.length > MAX_COMMENT_CHARS ? `${result.slice(0, MAX_COMMENT_CHARS)}\n\n[cut: the full text is in Automatio]` : result;
  let response = await post(await trelloToken(t), card, text);
  // The permission is given for one Workspace: this board can be in another.
  if (response.status === 401 || response.status === 403) response = await post(await trelloToken(t, true), card, text);
  if (!response.ok) throw new Error(`Trello did not take the comment (status ${response.status}).`);
}
