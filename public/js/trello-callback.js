/* global TrelloPowerUp */
import { TRELLO_CLIENT_ID } from './config.js';

const t = TrelloPowerUp.iframe({ clientId: TRELLO_CLIENT_ID, redirectUri: `${location.origin}${location.pathname}` });
const status = document.getElementById('status');
try {
  await t.getOAuth2ApiClient().redirectUriCallback();
  status.textContent = 'Done. You can close this window.';
} catch {
  status.textContent = 'Trello did not give the permission. Close this window and try again.';
}
