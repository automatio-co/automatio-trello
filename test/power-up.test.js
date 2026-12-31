import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { after, test } from 'node:test';
import { withoutMentions } from '../public/js/comment.js';
import { HOST, closeBrowser, fakeAutomatio, world } from './world.js';

after(closeBrowser);

const running = (jobId, by = '5f0000000000000000000009') => ({
  task: { jobId, tool: 'browse_web', status: 'running', asked: 'Find a venue', by, startedAt: 1 },
});
const cardTask = (page) => page.evaluate(() => window.store.shared.card.task);

/** From the card button to a started task. */
async function giveCard(w) {
  await w.page.evaluate(() => window.press());
  const signIn = await w.connect();
  await w.frame('popup').getByRole('button', { name: 'Start', exact: true }).click();
  await w.page.locator('iframe[name=popup]').waitFor({ state: 'detached' });
  return signIn;
}

test('from the button to the result, with a real sign-in', async () => {
  const automatio = fakeAutomatio();
  automatio.readsUntilDone = 3;
  const w = await world({ automatio });
  assert.equal(await w.page.evaluate(() => window.section()), null, 'no section on a card without a task');
  const button = await w.page.evaluate(() => window.press());
  assert.equal(button.text, 'Give this to Automatio');
  const { opener } = await w.connect();
  assert.equal(opener, 'null', 'Automatio cut its opener, as the live page does');

  const words = w.frame('popup').getByLabel('What should Automatio do?');
  assert.equal(await words.inputValue(), 'Find a venue\n\nFor 40 people in Tallinn.');
  await words.fill('Find three venues for 40 people in Tallinn.');
  await w.frame('popup').getByRole('button', { name: 'Start', exact: true }).click();
  await w.page.locator('iframe[name=popup]').waitFor({ state: 'detached' });
  assert.equal([...automatio.tasks.values()][0].words, 'Find three venues for 40 people in Tallinn.');
  assert.equal((await cardTask(w.page)).status, 'running');

  await w.page.evaluate(() => window.section());
  await w.frame('section').getByText('Working on it').waitFor();
  await w.frame('section').getByText('Done', { exact: true }).waitFor();
  assert.equal(await w.frame('section').getByRole('link', { name: 'a page' }).getAttribute('href'), 'https://example.com/a');
  assert.equal(await w.frame('section').locator('.answer img').count(), 0, 'the answer is text, never HTML');
  assert.equal(automatio.starts, 1);

  const stored = await w.page.evaluate(() => JSON.stringify(window.store));
  assert.doesNotMatch(stored, /aoa_|aor_/, 'no token leaves this browser');
  assert.doesNotMatch(stored, /example\.com/, 'the result is not put on the board by itself');
  assert.deepEqual(w.problems, []);
  await w.close();
});

for (const tools of [['web_search'], []]) {
  test(`a connection with ${tools.length ? 'other boxes' : 'no box'} ticked is told what to tick`, async () => {
    const automatio = fakeAutomatio();
    automatio.tools = tools;
    const w = await world({ automatio });
    await w.page.evaluate(() => window.press());
    const { connect } = await w.connect();
    await connect.getByText('tick "Use a cloud browser" before you press Allow').waitFor();
    automatio.tools.push('browse_web', 'get_browse_job');
    const again = w.context.waitForEvent('page');
    await connect.getByRole('button', { name: 'Sign in to Automatio' }).click();
    await (await again).locator('#allow').click();
    await w.frame('popup').getByLabel('What should Automatio do?').waitFor();
    await w.close();
  });
}

test('a refused permission is said, and nothing is connected', async () => {
  const automatio = fakeAutomatio();
  automatio.behave.deny = true;
  const w = await world({ automatio });
  await w.page.evaluate(() => window.press());
  const { connect } = await w.connect();
  await connect.getByText('You did not allow the connection.').waitFor();
  await w.close();
});

for (const lost of ['lost before', 'lost after']) {
  test(`the connection is ${lost} the start: one task`, async () => {
    const automatio = fakeAutomatio();
    automatio.behave.browse_web = [lost];
    const w = await world({ automatio });
    await giveCard(w);
    assert.equal(automatio.calls.filter((c) => c.name === 'browse_web').length, 2, 'asked twice');
    assert.equal(automatio.starts, 1, 'started once');
    await w.close();
  });
}

test('no credits: the words of Automatio, and the button works again', async () => {
  const automatio = fakeAutomatio();
  const said = 'The Automatio account has no credits available for this.';
  automatio.behave.browse_web = [{ refuse: said }];
  const w = await world({ automatio });
  await w.page.evaluate(() => window.press());
  await w.connect();
  const start = w.frame('popup').getByRole('button', { name: 'Start', exact: true });
  await start.click();
  await w.frame('popup').getByText(said).waitFor();
  assert.equal(await cardTask(w.page), undefined);
  await start.click();
  await w.page.locator('iframe[name=popup]').waitFor({ state: 'detached' });
  await w.close();
});

test('402 and 429 as HTTP answers show the reason and where to fix it', async () => {
  const automatio = fakeAutomatio();
  automatio.behave.browse_web = [
    { status: 402, body: { error: 'API key daily credit limit reached', remedy: { action: 'Raise the limit.', url: 'https://automatio.ai/integrations' } } },
    { status: 429, body: { error: 'Rate limit exceeded', remedy: { action: 'Wait a minute.' } }, headers: { 'retry-after': '30' } },
  ];
  const w = await world({ automatio });
  await w.page.evaluate(() => window.press());
  await w.connect();
  const popup = w.frame('popup');
  await popup.getByRole('button', { name: 'Start', exact: true }).click();
  await popup.getByText('API key daily credit limit reached. Raise the limit.').waitFor();
  assert.equal(await popup.getByRole('link', { name: 'Open Automatio' }).getAttribute('href'), 'https://automatio.ai/integrations');
  await popup.getByRole('button', { name: 'Start', exact: true }).click();
  await popup.getByText('Rate limit exceeded. Wait a minute.').waitFor();
  assert.equal(automatio.starts, 0);
  await w.close();
});

test('an ended access token is renewed once, also when two pages ask together', async () => {
  const automatio = fakeAutomatio();
  const w = await world({ automatio });
  await giveCard(w);
  automatio.access.clear();
  automatio.readsUntilDone = 2;
  // The section and a badge on the board read at the same time.
  await w.page.evaluate(async () => {
    const [badge] = await window.capability('card-badges');
    await Promise.all([window.section(), window.dynamicBadge(badge)]);
  });
  await w.frame('section').getByText('Done', { exact: true }).waitFor();
  assert.equal(automatio.refresh.size, 1, 'the connection is still alive');
  await w.close();
});

test('a connection revoked in Automatio: the card asks to connect again and keeps the task', async () => {
  const automatio = fakeAutomatio();
  const w = await world({ automatio });
  await giveCard(w);
  automatio.access.clear();
  automatio.refresh.clear();
  await w.page.evaluate(() => window.section());
  await w.frame('section').getByText('The task is not lost.').waitFor();
  await w.connect('section');
  await w.frame('section').getByText('Done', { exact: true }).waitFor();
  await w.close();
});

test('lost and refused reads are asked again', async () => {
  const automatio = fakeAutomatio();
  automatio.behave.get_browse_job = [{ status: 429, body: { error: 'Rate limit exceeded' }, headers: { 'retry-after': '1' } }];
  const w = await world({ automatio });
  await giveCard(w);
  await w.page.evaluate(() => window.section());
  await w.frame('section').getByText('Rate limit exceeded').waitFor();
  await w.frame('section').getByText('Done', { exact: true }).waitFor();
  await w.close();
});

test('the badge shows a slow task and turns to the result without the card open', async () => {
  const automatio = fakeAutomatio();
  const w = await world({ automatio });
  await giveCard(w);
  const first = await w.page.evaluate(async () => window.dynamicBadge((await window.capability('card-badges'))[0]));
  assert.equal(first.text, 'Automatio: working');
  assert.equal(first.refresh, 30);
  await w.page.waitForFunction(() => window.store.shared.card.task.status === 'completed');
  const [second] = await w.page.evaluate(() => window.capability('card-badges'));
  assert.equal(second.text, 'Automatio: result ready');
  await w.page.evaluate(() => window.section());
  await w.page.waitForFunction(() => window.store.shared.card.task.seen);
  assert.deepEqual(await w.page.evaluate(() => window.capability('card-badges')), []);
  await w.close();
});

test('another member sees the status and never asks Automatio', async () => {
  const w = await world({ shared: running('1', '5f00000000000000000000aa') });
  await w.page.evaluate(() => window.section());
  await w.frame('section').getByText('Another member gave this card to Automatio.').waitFor();
  assert.equal((await w.page.evaluate(() => window.capability('card-badges')))[0].dynamic, undefined);
  assert.equal(w.automatio.calls.length, 0);
  await w.close();
});

test('a failed task and one that waits for an answer', async () => {
  for (const [status, words] of [['failed', 'The task failed'], ['awaiting_input', 'Automatio needs an answer from you']]) {
    const automatio = fakeAutomatio();
    automatio.behave.status = status;
    const w = await world({ automatio });
    await giveCard(w);
    await w.page.evaluate(() => window.section());
    await w.frame('section').getByText(words).waitFor();
    assert.match(await w.frame('section').getByRole('link', { name: 'Open in Automatio' }).getAttribute('href'), /^https:\/\/automatio\.ai\/chat\//);
    await w.close();
  }
});

test('"Ask for more" continues the same task', async () => {
  const w = await world();
  await giveCard(w);
  await w.page.evaluate(() => window.section());
  await w.frame('section').getByRole('button', { name: 'Ask for more' }).click();
  await w.frame('popup').getByLabel('What should Automatio do next?').fill('Only the ones with parking.');
  const before = await cardTask(w.page);
  await w.frame('popup').getByRole('button', { name: 'Start', exact: true }).click();
  await w.page.locator('iframe[name=popup]').waitFor({ state: 'detached' });
  assert.equal((await cardTask(w.page)).jobId, before.jobId);
  assert.equal(w.automatio.calls.filter((c) => c.name === 'browse_web')[1].arguments.jobId, before.jobId);
  await w.close();
});

test('"Add as comment" asks Trello for permission once and posts the result', async () => {
  const w = await world();
  await giveCard(w);
  // A permission given earlier, as Trello's library stores it.
  await w.page.evaluate(() => {
    window.store.private.organization = { oauth2: { accessToken: 'madeUpTrelloToken', expireTime: Date.now() + 1e6 } };
  });
  w.automatio.result += ' Ask @card.';
  await w.page.evaluate(() => window.section());
  await w.frame('section').getByRole('button', { name: 'Add as comment' }).click();
  await w.frame('section').getByText('Added as a comment.').waitFor();
  assert.equal(w.comments.length, 1);
  assert.equal(w.comments[0].body.text, w.automatio.result.replace('@', '@\u2060'));
  assert.match(w.comments[0].url, /\/1\/cards\/5f0000000000000000000002\/actions\/comments$/);
  assert.deepEqual(w.problems, []);
  await w.close();
});

test('an answer that names people or the card notifies nobody', () => {
  const quiet = (text) => withoutMentions(text).replaceAll('\u2060', '~');
  assert.equal(quiet('@card, ask @anna (@board) or x/@Card, @types/node'), '@~card, ask @~anna (@~board) or x/@~Card, @~types/node');
  assert.equal(quiet('``` @card and \\`@card\\`'), '``` @~card and \\`@~card\\`');
  for (const same of ['a@example.com', '`npm i @types/node`', '``a ` @card``', '```\n@media print\n```', 'https://example.com/@card/x', '[t](https://example.com/?q=@card)', 'at @ noon']) {
    assert.equal(withoutMentions(same), same);
  }
});

test('without a Trello client there is no comment button', async () => {
  const config = await readFile(new URL('../public/js/config.js', import.meta.url), 'utf8');
  const without = config.replace(/(TRELLO_CLIENT_ID = )'.+'/, "$1''");
  assert.notEqual(without, config);
  const w = await world({ files: { '/js/config.js': without } });
  await giveCard(w);
  await w.page.evaluate(() => window.section());
  await w.frame('section').getByRole('button', { name: 'Copy' }).waitFor();
  assert.equal(await w.frame('section').getByRole('button', { name: 'Add as comment' }).count(), 0);
  await w.close();
});

test('disconnect ends the connection here and in Automatio', async () => {
  const w = await world();
  await giveCard(w);
  assert.deepEqual(await w.page.evaluate(() => window.capability('authorization-status')), { authorized: true });
  const [refresh] = w.automatio.refresh;
  await w.page.evaluate(() => window.capability('remove-data'));
  assert.deepEqual(w.automatio.revoked, [refresh]);
  assert.deepEqual(await w.page.evaluate(() => window.capability('authorization-status')), { authorized: false });
  await w.close();
});

test('the client document names our address, and every page carries the content policy', async () => {
  const client = JSON.parse(await readFile(new URL('../public/client.json', import.meta.url), 'utf8'));
  assert.equal(client.client_id, `${HOST}/client.json`);
  assert.deepEqual(client.redirect_uris, [`${HOST}/callback.html`]);
  for (const file of (await readdir(new URL('../public/', import.meta.url))).filter((f) => f.endsWith('.html'))) {
    const html = await readFile(new URL(`../public/${file}`, import.meta.url), 'utf8');
    const script = html.match(/Content-Security-Policy" content="[^"]*script-src ([^;]+)/)?.[1];
    assert.ok(script, `${file} has a content policy`);
    assert.doesNotMatch(script, /unsafe-/, 'Trello: script-src without unsafe-inline, unsafe-eval and unsafe-hashes');
    assert.doesNotMatch(html, /<script>|\son\w+=|\sstyle=/, `${file} has no inline script or style`);
  }
});
