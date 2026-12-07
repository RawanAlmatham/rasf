// Turns a format module into CodeMirror extensions: incremental parsing,
// colouring and direction display, all from the format's one parser.

import { Language, defineLanguageFacet, syntaxHighlighting } from '@codemirror/language';
import type { Extension } from '@codemirror/state';
import type { FormatModule } from '@rasf/formats';
import { tagHighlighter, tags as t } from '@lezer/highlight';
import { directionDisplay } from './direction.ts';
import { fieldsSupport } from './fields.ts';
import { formatFolds } from './folding.ts';
import { brackets } from './pairing.ts';
import { digitsFor } from './digits.ts';

// Colouring gives every token a stable class; the theme colours the classes.
// Stable names let the theme treat a token differently inside a content
// region (the text of a string) and outside it (the quotes around it).
const highlighter = tagHighlighter([
  // The more exact kinds first: an attribute name is a property name too,
  // and a tag name a type name, but each has its own colour.
  { tag: t.attributeName, class: 'jt-attr' },
  { tag: t.tagName, class: 'jt-tag' },
  { tag: t.propertyName, class: 'jt-key' },
  { tag: [t.typeName, t.labelName], class: 'jt-name' },
  { tag: t.string, class: 'jt-string' },
  { tag: t.content, class: 'jt-text' },
  { tag: t.number, class: 'jt-number' },
  { tag: [t.bool, t.atom, t.keyword, t.null], class: 'jt-literal' },
  { tag: t.comment, class: 'jt-comment' },
  { tag: [t.punctuation, t.operator, t.meta, t.contentSeparator], class: 'jt-punct' },
  { tag: t.heading, class: 'jt-heading' },
  { tag: t.strong, class: 'jt-strong' },
  { tag: t.emphasis, class: 'jt-emphasis' },
  { tag: t.strikethrough, class: 'jt-strike' },
  { tag: t.link, class: 'jt-link' },
  { tag: t.url, class: 'jt-url' },
  { tag: t.monospace, class: 'jt-code' },
  { tag: t.quote, class: 'jt-quote' },
  { tag: [t.escape, t.character], class: 'jt-escape' },
  { tag: t.invalid, class: 'jt-invalid' },
]);

const languages = new Map<string, Language>();

function languageFor(format: FormatModule): Language | undefined {
  if (!format.parser) return undefined;
  let language = languages.get(format.id);
  if (!language) {
    language = new Language(defineLanguageFacet(), format.parser, [], format.id);
    languages.set(format.id, language);
  }
  return language;
}

/** Everything the editor needs for one format. */
export function formatSupport(format: FormatModule): Extension {
  const language = languageFor(format);
  return [
    language ? [language.extension, syntaxHighlighting(highlighter)] : [],
    directionDisplay(format),
    fieldsSupport(format),
    brackets(format),
    digitsFor(format),
    formatFolds(format),
  ];
}
