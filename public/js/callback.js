/** Where Automatio sends the person back to: hands the answer to connect.html. */
const answer = Object.fromEntries(new URLSearchParams(location.search));
// The code works once and only with the other window's secret; still, it does not stay in the history.
history.replaceState(null, '', location.pathname);

const title = document.getElementById('title');
const status = document.getElementById('status');
const channel = new BroadcastChannel('automatio-sign-in');
const unheard = setTimeout(() => {
  title.textContent = 'This sign-in was not finished';
  status.textContent = 'The window that started it is closed. Go back to Trello and connect again.';
}, 3000);

channel.addEventListener('message', ({ data }) => {
  if (data.type !== 'heard') return;
  clearTimeout(unheard);
  title.textContent = answer.error ? 'Not connected' : 'Signed in';
  status.textContent = 'Go back to the first window. You can close this one.';
  window.close();
});
channel.postMessage({ ...answer, type: 'answer' });
