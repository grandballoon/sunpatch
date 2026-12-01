/* PROTOTYPE. Build step: the p5.js reference, as data, from the JSDoc in the
 * type declarations p5.js 2 ships (`types/global.d.ts`), which p5.js
 * generates from its own reference documentation.
 *
 * Every global gets an entry: the functions declared in `declare global`,
 * and the variables and constants declared as properties of its `Window`.
 * Overloads are kept as signatures of one entry, with the first doc comment
 * that has text.
 *
 * The text is made plain for a pop-up: HTML is reduced to its text, with
 * `<code>` as backticks, which are the only markup left; and a description
 * is cut to its first two paragraphs, the pop-up linking to the rest.
 */
import ts from 'typescript';
import { readFileSync } from 'node:fs';

/** @returns {Record<string, { kind: 'function' | 'variable', signatures: string[], description: string, params: { name: string, text: string }[], returns: string | null }>} */
export function extractDocs(path) {
  const src = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true);
  const docs = {};
  const text = (comment) => plain(ts.getTextOfJSDocComment(comment) ?? '');

  const add = (name, kind, node) => {
    const entry = (docs[name] ??= { kind, signatures: [], description: '', params: [], returns: null });
    if (kind === 'function') {
      const signature = node
        .getText(src)
        .replace(/;\s*$/, '')
        .replace(/^function\s+/, '')
        .replace(/\s+/g, ' ')
        // As a sketch writes them: `WEBGL`, not `typeof P5.WEBGL`; `p5.Color`, not `P5.Color`.
        .replace(/typeof P5\.(\w+)/g, '$1')
        .replace(/\bP5\./g, 'p5.');
      // Each global is declared twice, as a function and on Window.
      if (!entry.signatures.includes(signature)) entry.signatures.push(signature);
    }
    const doc = node.jsDoc?.find((d) => text(d.comment));
    if (!doc || entry.description) return;
    entry.description = text(doc.comment).split(/\n\s*\n/).slice(0, 2).join('\n\n');
    for (const tag of doc.tags ?? []) {
      if (ts.isJSDocParameterTag(tag)) entry.params.push({ name: tag.name.getText(src), text: text(tag.comment) });
      else if (tag.tagName.text === 'returns' || tag.tagName.text === 'return') entry.returns = text(tag.comment) || null;
    }
  };

  const visit = (node, inWindow) => {
    if (ts.isFunctionDeclaration(node) && node.name) add(node.name.text, 'function', node);
    else if (inWindow && ts.isPropertySignature(node) && ts.isIdentifier(node.name) && node.name.text !== 'p5') add(node.name.text, 'variable', node);
    else if (inWindow && ts.isMethodSignature(node) && ts.isIdentifier(node.name)) add(node.name.text, 'function', node);
    if (ts.isClassDeclaration(node)) return;
    ts.forEachChild(node, (child) => visit(child, inWindow || (ts.isInterfaceDeclaration(node) && node.name.text === 'Window')));
  };
  visit(src, false);
  return docs;
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/** Reference text as plain text with backticks for code. */
export function plain(html) {
  return html
    .replace(/<code>([\s\S]*?)<\/code>/g, '`$1`')
    .replace(/<[^>]+>/g, '')
    .replace(/&(#\d+|[a-z]+);/g, (m, e) => (e[0] === '#' ? String.fromCharCode(Number(e.slice(1))) : (ENTITIES[e] ?? m)))
    .replace(/[ \t]+\n/g, '\n')
    .trim();
}
