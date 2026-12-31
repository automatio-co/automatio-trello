# Automatio for Trello

Give a Trello card to Automatio. The title and the description of the card become the task; you can change the words first. The status and the result come back to the card.

Automatio is one AI agent for automation, coding and research, in one chat. You describe a job in plain words; the agent opens a real browser, does research, writes and runs code, and brings back the finished result.

You need an Automatio account. It is free to start: 1,000 credits, no card. Paid plans start at $18 a month, see https://automatio.ai/pricing.

![The result on the card](https://automatio-co.github.io/automatio-trello/listing/2-result.png)

## What it adds to a board

- **A card button, "Give this to Automatio".** It opens the task for a last edit, then starts it.
- **A section on the card** with the status and the result, and the buttons Copy, Ask for more and, when Trello permission is switched on, Add as comment.
- **A badge on the card** while a task runs, and when a result waits for you.
- **Settings** to connect and to disconnect your Automatio account.

## How it works

`public/` holds static pages and nothing else. There is no build step and no server of its own. The pages talk to `https://api.automatio.ai` from the member's browser; the member signs in on `https://automatio.ai`.

- Sign-in is OAuth 2.1 with PKCE. `public/client.json` is the client metadata document, and its address is the client id. Nobody copies a key.
- The tokens are kept with Trello's `t.storeSecret`: encrypted, in this member's browser, never on the board.
- The card holds the id of the task, its status, its start and end time, the first 200 characters of the words, and the Trello id of the member who started it. Everybody who sees the card can read these. The result is not stored in Trello until the member adds it as a comment.
- A start whose answer got lost can be pressed again with the same words within ten minutes: Automatio answers with the task that is already running.

## Host it

The pages are served by GitHub Pages from `public/` at `https://automatio-co.github.io/automatio-trello/` (`.github/workflows/pages.yml`). The address is written in `public/client.json`; the pages take it from where they are served. The content policy is a meta tag in every page, because GitHub Pages sends no headers of ours.

## Test

```
npm install
npm test
```

The tests open the real pages in Chrome with Trello's own client library, a stand-in for the Trello page around them and a stand-in for Automatio. They need Google Chrome and a connection to `p.trellocdn.com`, start no server and call Automatio never.

## Help

Docs: https://automatio.ai/api-docs. Support: support@automatio.ai. Privacy: https://automatio.ai/privacy. Terms: https://automatio.ai/terms-of-service.

MIT licence.
