/**
 * The connection to the member's Automatio account: OAuth 2.1 with PKCE, a
 * public client whose id is the address of client.json beside these pages.
 *
 * The tokens live in Trello's own secret storage (t.storeSecret): encrypted in
 * this browser with a key only this member can read, never on the board.
 */
import { AUTOMATIO, AUTOMATIO_API } from './config.js';

const SECRET = 'automatio';
const RESOURCE = `${AUTOMATIO_API}/api/v1/mcp`;

export const CLIENT_ID = new URL('../client.json', import.meta.url).href;
export const REDIRECT_URI = new URL('../callback.html', import.meta.url).href;

/** The member is not signed in to Automatio, or the connection has ended. */
export class NotConnected extends Error {
  constructor(message = 'Connect your Automatio account to go on.') {
    super(message);
    this.name = 'NotConnected';
  }
}

export async function loadConnection(t) {
  try {
    const raw = await t.loadSecret(SECRET);
    return raw ? JSON.parse(raw) : null;
  } catch {
    // "Remove Personal Settings" deletes the key the secret was encrypted
    // with, and a browser can refuse storage inside Trello.
    return null;
  }
}

export async function saveConnection(t, connection) {
  try {
    await t.storeSecret(SECRET, JSON.stringify(connection));
  } catch {
    throw new Error(
      'This browser does not let Automatio keep its sign-in inside Trello. Allow third-party storage for this site and connect again.'
    );
  }
}

async function tokenRequest(fields) {
  const response = await fetch(`${AUTOMATIO_API}/api/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: CLIENT_ID, ...fields }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(body.error_description || `Automatio answered with status ${response.status}.`);
    error.status = response.status;
    throw error;
  }
  return {
    access: body.access_token,
    refresh: body.refresh_token,
    expiresAt: Date.now() + body.expires_in * 1000,
  };
}

/**
 * A working access token. A refresh token works once, and using it twice ends
 * the connection, so only one page of this browser refreshes at a time and the
 * others read what it stored.
 *
 * @param {string} [refused] the token Automatio has just refused
 */
export function accessToken(t, refused) {
  return navigator.locks.request('automatio-token', async () => {
    const connection = await loadConnection(t);
    if (!connection) throw new NotConnected();
    if (connection.access !== refused && connection.expiresAt > Date.now() + 60_000) {
      return connection.access;
    }
    try {
      const tokens = await tokenRequest({ grant_type: 'refresh_token', refresh_token: connection.refresh });
      await saveConnection(t, { ...connection, ...tokens });
      return tokens.access;
    } catch (error) {
      if (error.status !== 400 && error.status !== 401) throw error;
      await t.clearSecret(SECRET);
      throw new NotConnected('Your Automatio connection has ended. Connect again to go on.');
    }
  });
}

/** Ends the connection in Automatio too, not only in this browser. */
export async function disconnect(t) {
  const connection = await loadConnection(t);
  await t.clearSecret(SECRET);
  if (connection) {
    await fetch(`${AUTOMATIO_API}/api/oauth/revoke`, {
      method: 'POST',
      keepalive: true,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: CLIENT_ID, token: connection.refresh }),
    });
  }
}

const base64url = (bytes) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const random = () => base64url(crypto.getRandomValues(new Uint8Array(32)));

/** One sign-in: where to send the person, and how to turn the answer into tokens. */
export async function startSignIn() {
  const verifier = random();
  const state = random();
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  const query = new URLSearchParams({
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT_URI,
    response_type: 'code',
    code_challenge: base64url(new Uint8Array(digest)),
    code_challenge_method: 'S256',
    state,
    scope: 'mcp:tools',
    resource: RESOURCE,
  });
  return {
    url: `${AUTOMATIO}/oauth/authorize?${query}`,
    state,
    async finish(answer) {
      if (answer.iss && answer.iss !== AUTOMATIO) throw new Error('The answer did not come from Automatio.');
      if (answer.error) {
        throw new Error(
          answer.error === 'access_denied' ? 'You did not allow the connection.' : answer.error_description || answer.error
        );
      }
      return tokenRequest({
        grant_type: 'authorization_code',
        code: answer.code,
        code_verifier: verifier,
        redirect_uri: REDIRECT_URI,
        resource: RESOURCE,
      });
    },
  };
}
