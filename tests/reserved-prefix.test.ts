/**
 * The `vectros` field-name prefix, kept for platform fields in any letter case. Exported for tools (the CLI lint refuses it), and
 * not refused by the parser, like RESERVED_FIELD_NAMES. The name list is shared with the platform's parity test
 * (`tests/fixtures/reserved-prefix-names.json`), so the two predicates cannot drift.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  parseBlueprint, BlueprintValidationError, RESERVED_FIELD_NAME_PREFIX, hasReservedPlatformPrefix,
} from '../src/types.js';
import * as pkg from '../src/index.js';

const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/reserved-prefix-names.json', import.meta.url)), 'utf8')) as {
  prefix: string; reserved: string[]; free: string[];
};

function withSchema(schema: Record<string, unknown>): unknown {
  return {
    name: 'demo', version: '1.0.0', description: 'demo blueprint', contextId: 'mcp',
    schemas: [{ typeName: 'campaign', displayName: 'Campaign', ...schema }],
    accessProfile: { allowedActions: ['records:r'] }, servicePrincipal: { externalId: 'demo-sp', displayName: 'Demo SP' },
  };
}
function issues(input: unknown): string[] {
  try {
    parseBlueprint(input);
    return [];
  } catch (err) {
    assert.ok(err instanceof BlueprintValidationError, String(err));
    return err.issues.map((i) => `${i.path}: ${i.message}`);
  }
}

test('the prefix and the predicate are the shared list, and are exported', () => {
  assert.equal(RESERVED_FIELD_NAME_PREFIX, fixture.prefix);
  assert.ok(fixture.reserved.length > 0 && fixture.free.length > 0);
  for (const n of fixture.reserved) assert.ok(hasReservedPlatformPrefix(n), n);
  for (const n of fixture.free) assert.ok(!hasReservedPlatformPrefix(n), n);
  assert.equal(pkg.RESERVED_FIELD_NAME_PREFIX, 'vectros');
  assert.equal(pkg.hasReservedPlatformPrefix, hasReservedPlatformPrefix);
});

test('the parser does not refuse a prefixed name, so a blueprint that declares one still loads (the CLI lint refuses it)', () => {
  for (const name of ['vectrosOcrEngine', 'VectrosId', 'VECTROS_x']) {
    assert.deepEqual(issues(withSchema({
      fields: [{ fieldId: name, fieldType: 'string' }, { fieldId: 'address', fieldType: 'object', fields: [{ fieldId: name, fieldType: 'string' }] }],
      lookupFields: [name],
    })), [], name);
  }
});
