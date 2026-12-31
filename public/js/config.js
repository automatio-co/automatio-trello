/** The Automatio site, for the person: sign-in and links. No card words are sent here. */
export const AUTOMATIO = 'https://automatio.ai';
/**
 * Every request of these pages: tokens and tasks. This address goes straight to
 * our servers and meets Atlassian's server rules (P-384 certificate, no TLS 1.0 or 1.1).
 */
export const AUTOMATIO_API = 'https://api.automatio.ai';

/**
 * The client ID of this Power-Up's own OAuth 2.0 client in Trello
 * (trello.com/apps/admin, tab "OAuth 2.0", security type Public). It is public
 * by design. Without one the button "Add as comment" is not shown and the
 * Power-Up asks for no Trello permission at all.
 */
export const TRELLO_CLIENT_ID = 'jJ7sVoWBdIT20hVLTyhxWQILUPHHgE4v';
export const TRELLO_SCOPES = ['read:board:trello', 'write:board:trello'];

/** Automatio refuses a longer task. */
export const MAX_TASK_CHARS = 25_000;
/** Trello refuses a longer comment. */
export const MAX_COMMENT_CHARS = 16_000;
