// A small Markdown to HTML converter for the user guide: headings, paragraphs, lists, tables,
// pictures, links, bold, italic, code and <kbd>. It covers what the guide uses, no more.

const escape = (text) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The id GitHub gives a heading: letters, their marks and digits kept, spaces to hyphens. */
export function slug(text) {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\p{Pc}\s-]/gu, '')
    .trim()
    .replace(/\s/g, '-');
}

/** The plain words of a piece of inline Markdown. */
const plain = (text) =>
  text
    .replace(/<[^>]+>/g, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_`]/g, '');

/**
 * @param {string} source
 * @param {{ link?: (href: string) => string, image?: (src: string) => string }} [options]
 * @returns {{ html: string, headings: { level: number, id: string, text: string }[] }}
 */
export function markdown(source, options = {}) {
  const link = options.link ?? ((href) => href);
  const image = options.image ?? ((src) => src);
  const headings = [];
  const used = new Map();

  const inline = (text) => {
    const kept = [];
    const keep = (html) => `\u0000${kept.push(html) - 1}\u0000`;
    let out = text.replace(/`([^`]+)`/g, (_, code) =>
      keep(`<code dir="ltr">${escape(code)}</code>`),
    );
    out = out.replace(/<\/?(kbd|br|i|b|span)(\s[^>]*)?>/g, (tag) => keep(tag));
    out = escape(out);
    out = out.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt, src) =>
      keep(`<img src="${escape(image(src))}" alt="${alt}" loading="lazy">`),
    );
    out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, href) => {
      const to = link(href);
      const outside = /^https?:/.test(to) ? ' rel="noopener"' : '';
      return `<a href="${escape(to)}"${outside}>${label}</a>`;
    });
    out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    out = out.replace(/(^|[\s(«])_([^_]+)_(?=$|[\s).,،»])/g, '$1<em>$2</em>');
    // eslint-disable-next-line no-control-regex
    return out.replace(/\u0000(\d+)\u0000/g, (_, index) => kept[Number(index)]);
  };

  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const html = [];
  const listItem = /^(\s*)([-*]|\d+\.)\s+(.*)$/;
  const isBlockStart = (line) =>
    /^#{1,6}\s/.test(line) ||
    /^\|/.test(line) ||
    listItem.test(line) ||
    /^```/.test(line) ||
    /^>\s?/.test(line) ||
    /^<\/?div[\s>]/.test(line);

  /** A list starting at lines[at], with the lists nested inside its items. */
  const list = (at, indent) => {
    const ordered = /\d/.test(listItem.exec(lines[at])[2]);
    const items = [];
    let i = at;
    while (i < lines.length) {
      const found = listItem.exec(lines[i]);
      if (!found || found[1].length < indent) break;
      if (found[1].length > indent) {
        const inner = list(i, found[1].length);
        items[items.length - 1] += inner.html;
        i = inner.next;
        continue;
      }
      items.push(inline(found[3]));
      i++;
    }
    const tag = ordered ? 'ol' : 'ul';
    return {
      html: `<${tag}>${items.map((item) => `<li>${item}</li>`).join('')}</${tag}>`,
      next: i,
    };
  };

  const cells = (line) =>
    line
      .trim()
      .replace(/^\||\|$/g, '')
      .split('|')
      .map((cell) => cell.trim());

  for (let i = 0; i < lines.length;) {
    const line = lines[i];
    if (line.trim() === '' || /^<\/?div[\s>]/.test(line)) {
      i++;
      continue;
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      const level = heading[1].length;
      const text = plain(heading[2]);
      const base = slug(text);
      const count = used.get(base) ?? 0;
      used.set(base, count + 1);
      const id = count ? `${base}-${count}` : base;
      headings.push({ level, id, text });
      html.push(`<h${level} id="${escape(id)}">${inline(heading[2])}</h${level}>`);
      i++;
      continue;
    }
    if (/^```/.test(line)) {
      const body = [];
      for (i++; i < lines.length && !/^```/.test(lines[i]); i++) body.push(lines[i]);
      i++;
      html.push(`<pre dir="ltr"><code>${escape(body.join('\n'))}</code></pre>`);
      continue;
    }
    if (/^\|/.test(line) && /^\|[\s:|-]+\|\s*$/.test(lines[i + 1] ?? '')) {
      const head = cells(line);
      const rows = [];
      for (i += 2; i < lines.length && /^\|/.test(lines[i]); i++) rows.push(cells(lines[i]));
      html.push(
        `<div class="table"><table><thead><tr>${head.map((cell) => `<th>${inline(cell)}</th>`).join('')}</tr></thead><tbody>${rows
          .map((row) => `<tr>${row.map((cell) => `<td>${inline(cell)}</td>`).join('')}</tr>`)
          .join('')}</tbody></table></div>`,
      );
      continue;
    }
    if (listItem.test(line)) {
      const made = list(i, listItem.exec(line)[1].length);
      html.push(made.html);
      i = made.next;
      continue;
    }
    if (/^>\s?/.test(line)) {
      const body = [];
      for (; i < lines.length && /^>\s?/.test(lines[i]); i++)
        body.push(lines[i].replace(/^>\s?/, ''));
      html.push(`<blockquote><p>${inline(body.join(' '))}</p></blockquote>`);
      continue;
    }
    const body = [];
    for (
      ;
      i < lines.length && lines[i].trim() !== '' && !(body.length && isBlockStart(lines[i]));
      i++
    )
      body.push(lines[i].trim());
    const text = body.join(' ');
    const picture = /^!\[([^\]]*)\]\(([^)\s]+)\)$/.exec(text);
    html.push(
      picture
        ? `<figure><img src="${escape(image(picture[2]))}" alt="${escape(picture[1])}" loading="lazy"><figcaption>${escape(picture[1])}</figcaption></figure>`
        : `<p>${inline(text)}</p>`,
    );
  }
  return { html: html.join('\n'), headings };
}
