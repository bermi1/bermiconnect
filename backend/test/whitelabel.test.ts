/** Customers must never see the upstream vendor's name: public docs, SDKs and OpenAPI stay clean. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

const root = path.resolve(import.meta.dirname, '../..');
const SKIP = new Set(['node_modules', 'dist', 'vendor', '__pycache__', '.git']);

function files(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (SKIP.has(e.name)) return [];
    const p = path.join(dir, e.name);
    return e.isDirectory() ? files(p) : [p];
  });
}

describe('white-label', () => {
  it('docs/ and sdks/ never mention the upstream vendor', () => {
    const hits = [...files(path.join(root, 'docs')), ...files(path.join(root, 'sdks'))]
      .filter((f) => /\.(html|ya?ml|md|js|ts|py|php|json|css)$/.test(f))
      .filter((f) => /textify/i.test(fs.readFileSync(f, 'utf8')))
      .map((f) => path.relative(root, f));
    assert.deepEqual(hits, []);
  });
});
