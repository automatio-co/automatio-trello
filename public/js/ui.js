/** Small helpers for building the pages. Text is always set as text, never as HTML. */

export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (name.startsWith('on')) node.addEventListener(name.slice(2), value);
    else if (name in node) node[name] = value;
    else node.setAttribute(name, value);
  }
  node.append(...children.flat().filter((child) => child !== null && child !== undefined && child !== false));
  return node;
}

export const show = (root, ...children) => root.replaceChildren(...children.flat().filter(Boolean));

export const link = (href, text) => el('a', { href, target: '_blank', rel: 'noopener noreferrer' }, text);

/** A link only for a web address: an answer can hold any text. */
function safeLink(href, text) {
  return /^https?:\/\//i.test(href) ? link(href, text) : text;
}

const INLINE =
  /`([^`\n]+)`|\*\*([^*\n]+)\*\*|\[([^\]\n]+)\]\(([^()\s]+(?:\([^()\s]*\)[^()\s]*)*)\)|(https?:\/\/[^\s<>()\]]*[^\s<>()\].,;:!?'"*])/g;

function inline(text) {
  const out = [];
  let last = 0;
  for (const match of text.matchAll(INLINE)) {
    out.push(text.slice(last, match.index));
    const [whole, code, bold, label, href, url] = match;
    if (code) out.push(el('code', {}, code));
    else if (bold) out.push(el('strong', {}, bold));
    else if (label) out.push(safeLink(href, label));
    else out.push(safeLink(url, url));
    last = match.index + whole.length;
  }
  out.push(text.slice(last));
  return out.filter((part) => part !== '');
}

/** The agent writes Markdown. This shows the parts it uses most; the rest stays readable text. */
export function markdown(source) {
  const root = el('div', { className: 'answer' });
  const lines = source.replace(/\r/g, '').split('\n');
  let list = null;
  let paragraph = null;
  const close = () => {
    list = null;
    paragraph = null;
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*```/.test(line)) {
      const block = [];
      while (++i < lines.length && !/^\s*```/.test(lines[i])) block.push(lines[i]);
      root.append(el('pre', {}, block.join('\n')));
      close();
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(line)) {
      const block = [line];
      while (/^\s*\|.*\|\s*$/.test(lines[i + 1] ?? '')) block.push(lines[++i]);
      root.append(el('pre', {}, block.join('\n')));
      close();
      continue;
    }
    const heading = line.match(/^#{1,6}\s+(.+?)\s*#*$/);
    const item = line.match(/^\s*(?:[-*+]|(\d+)[.)])\s+(.+)$/);
    if (!line.trim() || /^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      close();
    } else if (heading) {
      root.append(el('h4', {}, inline(heading[1])));
      close();
    } else if (item) {
      const kind = item[1] ? 'OL' : 'UL';
      if (list?.tagName !== kind) {
        list = el(kind.toLowerCase(), item[1] ? { start: Number(item[1]) } : {});
        root.append(list);
      }
      list.append(el('li', {}, inline(item[2])));
      paragraph = null;
    } else if (paragraph) {
      paragraph.append(el('br'), ...inline(line));
    } else {
      paragraph = el('p', {}, inline(line));
      root.append(paragraph);
      list = null;
    }
  }
  return root;
}
