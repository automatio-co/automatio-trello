/** The Automatio site: sign-in, and the endpoint the tasks run on. */
export const AUTOMATIO = 'https://automatio.ai';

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
