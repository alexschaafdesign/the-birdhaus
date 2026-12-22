import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

// A settlements row can exist just to hold paid flags (paid_flags_only). These
// read settlements as saved ones, so each query has to leave those rows out.
// Readers of the flags themselves (lib/show-health-data.ts) keep them.
const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

const SAVED_ONLY = [
  'app/api/admin/settlements/summary/route.ts',
  'app/api/admin/year/route.ts',
  'app/admin/(dashboard)/(crew)/photographers/page.tsx',
  'app/admin/(dashboard)/(crew)/door-persons/page.tsx',
  'lib/photographers.ts',
  'lib/door-persons.ts',
  'scripts/year-stats.mjs',
];

for (const path of SAVED_ONLY) {
  test(`${path}: every settlements query leaves out paid-flags-only rows`, () => {
    const queries = read(path).split('from settlements').slice(1).map((q) => q.split('`')[0]);
    assert.ok(queries.length > 0);
    for (const q of queries) assert.match(q, /not (s|st)\.paid_flags_only/);
  });
}

test('the shows list still reads the paid flags from every row', () => {
  const source = read('lib/show-health-data.ts');
  assert.match(source, /left join settlements st on st\.show_id = s\.id/);
  assert.doesNotMatch(source, /paid_flags_only/);
});
