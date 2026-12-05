// npm run examples: src/examples/code.ts, the source of each example of the package (what ExampleBrowser shows under
// it). For each `{ id, title, render }` in an array of type Example[]: the declaration of its render (a component of the
// same file, or of the file it is imported from), or the function itself when it is written there.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const dir = path.join(path.dirname(new URL(import.meta.url).pathname), '../src/examples');

const parsed = new Map();
const parse = (file) => {
  if (!parsed.has(file)) parsed.set(file, ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX));
  return parsed.get(file);
};
const resolve = (from, spec) => {
  for (const ext of ['.tsx', '.ts', '/index.tsx', '/index.ts']) {
    const f = path.resolve(path.dirname(from), spec + ext);
    if (fs.existsSync(f)) return f;
  }
};
/** the text of the top-level declaration of name in file (following one import) */
const declaration = (file, name, depth = 0) => {
  const src = parse(file);
  for (const st of src.statements) {
    if (ts.isVariableStatement(st) && st.declarationList.declarations.some((d) => d.name.getText() === name)) return st.getText().replace(/^export /, '');
    if (ts.isFunctionDeclaration(st) && st.name?.getText() === name) return st.getText().replace(/^export /, '');
    if (depth === 0 && ts.isImportDeclaration(st) && st.importClause?.namedBindings && ts.isNamedImports(st.importClause.namedBindings)) {
      const spec = st.moduleSpecifier.text;
      if (spec.startsWith('.') && st.importClause.namedBindings.elements.some((e) => e.name.getText() === name)) {
        const other = resolve(file, spec);
        if (other) return declaration(other, name, 1);
      }
    }
  }
};

const code = {};
const files = fs.readdirSync(dir, { recursive: true }).filter((f) => /\.tsx?$/.test(f)).map((f) => path.join(dir, f));
for (const file of files) {
  const src = parse(file);
  const visit = (node) => {
    if (ts.isVariableDeclaration(node) && node.type?.getText() === 'Example[]' && node.initializer && ts.isArrayLiteralExpression(node.initializer)) {
      for (const el of node.initializer.elements) {
        if (!ts.isObjectLiteralExpression(el)) continue;
        const prop = (n) => el.properties.find((p) => ts.isPropertyAssignment(p) && p.name.getText() === n)?.initializer;
        const id = prop('id');
        const render = prop('render');
        if (!id || !ts.isStringLiteral(id) || !render) continue;
        const text = ts.isIdentifier(render) ? declaration(file, render.text) : render.getText();
        if (!text) throw new Error(`${path.relative(dir, file)}: no declaration of ${render.getText()} (example ${id.text})`);
        if (code[id.text]) throw new Error(`${path.relative(dir, file)}: the example id ${id.text} is used twice`);
        code[id.text] = text;
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(src);
}

const out = path.join(dir, 'code.ts');
const body = Object.entries(code)
  .map(([id, text]) => `  ${JSON.stringify(id)}: ${JSON.stringify(text)},`)
  .join('\n');
fs.writeFileSync(
  out,
  `// Made by npm run examples (scripts/examples-code.mjs): the source of each example of the package, by its id.\nconst code: { [id: string]: string } = {\n${body}\n};\nexport const codeOf = (id: string): string | undefined => code[id];\n`
);
console.log(`${path.relative(process.cwd(), out)}: ${Object.keys(code).length} examples, ${(fs.statSync(out).size / 1024).toFixed(0)} KB`);
