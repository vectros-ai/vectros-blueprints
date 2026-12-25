/**
 * Typed fields inside an object field and inside each object element of an array, the `T[]` spellings of an array field, and
 * the field names a record payload cannot hold: refused offline as the platform refuses them on a schema write.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseBlueprint, BlueprintValidationError, RESERVED_FIELD_NAMES, arrayAliasItemType, ARRAY_ITEM_TYPES,
} from '../src/types.js';

function withFields(fields: unknown[]): unknown {
  return {
    name: 'demo', version: '1.0.0', description: 'demo blueprint', contextId: 'mcp',
    schemas: [{ typeName: 'campaign', displayName: 'Campaign', fields: [{ fieldId: 'name', fieldType: 'string' }, ...fields] }],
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
const has = (got: string[], re: RegExp) => assert.ok(got.some((i) => re.test(i)), JSON.stringify(got));

const creatives = {
  fieldId: 'creatives', fieldType: 'array', itemType: 'object',
  fields: [
    { fieldId: 'width', fieldType: 'number', required: true },
    { fieldId: 'label', fieldType: 'string', description: 'shown under the image' },
    { fieldId: 'sizes', fieldType: 'number[]' },
    { fieldId: 'meta', fieldType: 'object', fields: [{ fieldId: 'weight', fieldType: 'number', validation: { min: 0 } }] },
  ],
};

test('nested fields: an object field and an array of objects parse, and the nested list is kept', () => {
  const bp = parseBlueprint(withFields([creatives, { fieldId: 'address', fieldType: 'object', fields: [{ fieldId: 'zip', fieldType: 'string' }] }]));
  const f = bp.schemas[0].fields.find((x) => x.fieldId === 'creatives');
  assert.equal(f?.fields?.length, 4);
  assert.equal(f?.fields?.[3].fields?.[0].fieldId, 'weight');
  assert.deepEqual(issues(withFields([{ fieldId: 'rows', fieldType: 'object[]', fields: [{ fieldId: 'n', fieldType: 'number' }] }])), []);
});

test('nested fields: only on an object field or an array of objects', () => {
  has(issues(withFields([{ fieldId: 'tags', fieldType: 'string', fields: [{ fieldId: 'x', fieldType: 'number' }] }])),
    /field 'tags': fields applies only to an object field or an array field with itemType object/);
  has(issues(withFields([{ fieldId: 'tags', fieldType: 'array', itemType: 'string', fields: [{ fieldId: 'x', fieldType: 'number' }] }])),
    /fields applies only to/);
  has(issues(withFields([{ fieldId: 'meta', fieldType: 'object', fields: [] }])), /fields must declare at least one field, or be left out/);
});

test('nested fields: a top-level-only property is refused, and sensitive says why', () => {
  for (const [k, v] of [['searchable', true], ['filterable', true], ['inline', true], ['targetTypeName', 'x'], ['documentTypes', ['p']], ['geocode', { from: ['a'] }]] as const) {
    has(issues(withFields([{ fieldId: 'meta', fieldType: 'object', fields: [{ fieldId: 'w', fieldType: 'string', [k]: v }] }])),
      new RegExp(`field 'meta.w': ${k} cannot be set on a nested field`));
  }
  has(issues(withFields([{ fieldId: 'meta', fieldType: 'object', fields: [{ fieldId: 'w', fieldType: 'string', sensitive: true }] }])),
    /field 'meta.w': sensitive cannot be set on a nested field: a value inside another value is not masked in a response/);
  // an unknown key is still refused by the strict parser
  has(issues(withFields([{ fieldId: 'meta', fieldType: 'object', fields: [{ fieldId: 'w', fieldType: 'string', colour: 'red' }] }])), /colour/);
});

test('nested fields: depth is capped at four, a name once per list, and one hundred in all', () => {
  const level = (id: string, inner: unknown) => ({ fieldId: id, fieldType: 'object', fields: [inner] });
  const four = level('a', level('b', level('c', level('d', { fieldId: 'e', fieldType: 'number' }))));
  assert.deepEqual(issues(withFields([four])), []);
  const five = level('a', level('b', level('c', level('d', level('e', { fieldId: 'f', fieldType: 'number' })))));
  has(issues(withFields([five])), /field 'a.b.c.d.e': fields can be nested at most 4 levels deep/);
  has(issues(withFields([{ fieldId: 'meta', fieldType: 'object', fields: [{ fieldId: 'a', fieldType: 'number' }, { fieldId: 'a', fieldType: 'string' }] }])),
    /field 'meta.a' is declared more than once in field 'meta'/);
  const many = Array.from({ length: 101 }, (_, i) => ({ fieldId: `f${i}`, fieldType: 'number' }));
  has(issues(withFields([{ fieldId: 'meta', fieldType: 'object', fields: many }])), /at most 100 nested fields can be declared inside one field/);
  assert.deepEqual(issues(withFields([{ fieldId: 'meta', fieldType: 'object', fields: many.slice(0, 100) }])), []);
});

test('T[] aliases: each item type has one, exact and lowercase; a conflicting itemType is refused', () => {
  for (const t of ARRAY_ITEM_TYPES) assert.equal(arrayAliasItemType(`${t}[]`), t);
  for (const other of ['String[]', 'geo[]', 'string[][]', '[]', 'array[]', 'string']) assert.equal(arrayAliasItemType(other), undefined, other);
  assert.deepEqual(issues(withFields([{ fieldId: 'tags', fieldType: 'string[]' }])), []);
  assert.deepEqual(issues(withFields([{ fieldId: 'tags', fieldType: 'string[]', itemType: 'string' }])), []);
  has(issues(withFields([{ fieldId: 'tags', fieldType: 'string[]', itemType: 'number' }])),
    /field 'tags': fieldType 'string\[\]' sets itemType 'string', but itemType is 'number'/);
});

test('reserved field names: exported for tools, and not refused by the parser, so a blueprint that declares one still loads', () => {
  assert.deepEqual([...RESERVED_FIELD_NAMES].sort(), ['externalId', 'partnerUserId', 'scopes', 'userId']);
  for (const name of RESERVED_FIELD_NAMES) {
    for (const allowedSurfaces of [['record'], ['document'], ['record', 'document']]) {
      const blueprint = {
        name: 'demo', version: '1.0.0', description: 'demo blueprint', contextId: 'mcp',
        schemas: [{ typeName: 'thing', displayName: 'Thing', allowedSurfaces, fields: [{ fieldId: name, fieldType: 'string' }] }],
        accessProfile: { allowedActions: ['records:r'] }, servicePrincipal: { externalId: 'demo-sp', displayName: 'Demo SP' },
      };
      assert.deepEqual(issues(blueprint), [], `${name} on ${JSON.stringify(allowedSurfaces)}`);
    }
  }
  assert.deepEqual(issues(withFields([{ fieldId: 'owner', fieldType: 'object', fields: [{ fieldId: 'userId', fieldType: 'string' }] }])), []);
});

test('nested fields: a bad fieldId, a top-level-only type, an item count and an alias with another itemType are refused', () => {
  const got = issues(withFields([{ fieldId: 'meta', fieldType: 'object', fields: [
    { fieldId: 'a.b', fieldType: 'string' },
    { fieldId: 'link', fieldType: 'reference' },
    { fieldId: 'at', fieldType: 'geo' },
    { fieldId: 'pic', fieldType: 'asset' },
    { fieldId: 'sizes', fieldType: 'number[]', validation: { maxItems: 2 } },
    { fieldId: 'tags', fieldType: 'string[]', itemType: 'number' },
  ] }]));
  has(got, /fields\[0\]\.fieldId: field 'meta\.a\.b': fieldId must be 1 to 64 letters/);
  has(got, /field 'meta\.link': a nested field's fieldType is one of .*, not reference/);
  has(got, /field 'meta\.at': a nested field's fieldType is one of .*, not geo/);
  has(got, /field 'meta\.pic': a nested field's fieldType is one of .*, not asset/);
  has(got, /field 'meta\.sizes': validation\.minItems or validation\.maxItems cannot be set on a nested field/);
  has(got, /field 'meta\.tags': fieldType 'string\[\]' sets itemType 'string', but itemType is 'number'/);
  // a nested type this package does not know is left to the platform (and to the CLI's check), as at the top level
  assert.deepEqual(issues(withFields([{ fieldId: 'meta', fieldType: 'object', fields: [{ fieldId: 'x', fieldType: 'decimal' }] }])), []);
});

test('the nested count is across every level of one top-level field', () => {
  const leaf = (i: number) => ({ fieldId: `f${i}`, fieldType: 'string' });
  const split = (outer: number, inner: number) => withFields([{ fieldId: 'meta', fieldType: 'object', fields: [
    ...Array.from({ length: outer }, (_, i) => leaf(i)),
    { fieldId: 'inner', fieldType: 'object', fields: Array.from({ length: inner }, (_, i) => leaf(i)) },
  ] }]);
  assert.deepEqual(issues(split(59, 40)), [], '59 + 1 + 40 = 100 is the limit');
  const over = issues(split(60, 40));
  assert.equal(over.filter((i) => /at most 100 nested fields/.test(i)).length, 1, JSON.stringify(over));
});
