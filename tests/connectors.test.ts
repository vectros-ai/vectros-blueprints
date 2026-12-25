/**
 * Top-level `connectors` — the app context's hosted MCP connector (at most one), applied in the CLI loader's
 * bootstrap-token phase after the issuers. Structural (zod) validation, the allowlist rules, the root-key rule, and the
 * tool lists pinned to the Vectros MCP server's own tool definitions.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { z } from 'zod';
import { parseBlueprint, BlueprintValidationError, BLUEPRINT_FIELD_PHASES, type BlueprintSchema } from '../src/types.js';
import {
  CONNECTOR_READ_ONLY_TOOL_NAMES,
  CONNECTOR_CUSTOM_TOOL_PREFIX,
  CONNECTOR_TOOL_NAMES,
  connectorNeedsRootKey,
} from '../src/connector-tools.js';

type BlueprintInput = z.input<typeof BlueprintSchema>;
type ConnectorInput = NonNullable<BlueprintInput['connectors']>[number];

function minimal(overrides: Partial<BlueprintInput> = {}): BlueprintInput {
  return {
    name: 'demo',
    version: '1.0.0',
    description: 'demo blueprint',
    contextId: 'casework',
    schemas: [],
    accessProfile: { allowedActions: ['records:r'] },
    servicePrincipal: { externalId: 'demo-sp', displayName: 'Demo SP' },
    ...overrides,
  };
}

const CONNECTOR: ConnectorInput = {
  name: 'Acme casework',
  idp: { type: 'oidc', oauthClientId: '0oa1b2c3d4e5f6g7h8i9', clientType: 'confidential', scopes: ['openid', 'offline_access'] },
};

function issues(input: unknown): Array<{ path: string; message: string }> {
  try {
    parseBlueprint(input);
    return [];
  } catch (err) {
    assert.ok(err instanceof BlueprintValidationError, `expected BlueprintValidationError, got ${err}`);
    return err.issues.map((i) => ({ path: i.path, message: i.message }));
  }
}

test('a minimal connector parses; posture, status, mode and contextId are optional', () => {
  const bp = parseBlueprint(minimal({ connectors: [CONNECTOR] }));
  assert.equal(bp.connectors?.length, 1);
  assert.equal(bp.connectors?.[0].posture, undefined);
  assert.equal(bp.connectors?.[0].idp.oauthClientId, '0oa1b2c3d4e5f6g7h8i9');
  const full = parseBlueprint(
    minimal({
      connectors: [
        {
          ...CONNECTOR,
          contextId: 'casework',
          status: 'disabled',
          posture: 'full',
          toolAllowlist: ['rag_ask'],
          idp: { ...CONNECTOR.idp, mode: 'byo', clientType: 'public', audience: 'https://api.example.com' },
        },
      ],
    }),
  );
  assert.equal(full.connectors?.[0].posture, 'full');
});

test('connectors is bootstrap-phase, beside issuers', () => {
  assert.equal(BLUEPRINT_FIELD_PHASES.connectors, 'bootstrap');
});

test('a context has at most one connector', () => {
  const found = issues(minimal({ connectors: [CONNECTOR, { ...CONNECTOR, name: 'Second' }] }));
  assert.deepEqual(found.map((i) => i.path), ['connectors']);
  assert.match(found[0].message, /at most one connector/);
});

test("a connector's contextId must be the blueprint's own", () => {
  const found = issues(minimal({ connectors: [{ ...CONNECTOR, contextId: 'other-ctx' }] }));
  assert.deepEqual(found.map((i) => i.path), ['connectors[0].contextId']);
  assert.match(found[0].message, /targets app context 'other-ctx', but this blueprint provisions 'casework'/);
});

test('toolAllowlist: unknown names, the reserved custom-tool namespace and duplicates are refused', () => {
  const found = issues(minimal({ connectors: [{ ...CONNECTOR, toolAllowlist: ['rag_ask', 'x_triage', 'not_a_tool', 'rag_ask'] }] }));
  assert.deepEqual(found.map((i) => i.path), ['connectors[0].toolAllowlist[1]', 'connectors[0].toolAllowlist[2]', 'connectors[0].toolAllowlist[3]']);
  assert.match(found[0].message, /starts with 'x_', which is reserved\./);
  assert.match(found[1].message, /'not_a_tool' is not a Vectros MCP tool/);
  assert.match(found[2].message, /names 'rag_ask' more than once/);
});

test('idp: only oidc, only byo, a known client type; unknown keys refused', () => {
  const at = (idp: Record<string, unknown>) => issues(minimal({ connectors: [{ ...CONNECTOR, idp } as ConnectorInput] })).map((i) => i.path);
  assert.deepEqual(at({ ...CONNECTOR.idp, type: 'vectros' }), ['connectors[0].idp.type']);
  assert.deepEqual(at({ ...CONNECTOR.idp, mode: 'managed' }), ['connectors[0].idp.mode']);
  assert.deepEqual(at({ ...CONNECTOR.idp, clientType: 'secret' }), ['connectors[0].idp.clientType']);
  assert.deepEqual(at({ ...CONNECTOR.idp, issuerUrl: 'https://example.com' }), ['connectors[0].idp']);
  const { oauthClientId: _omit, ...noClient } = CONNECTOR.idp;
  assert.deepEqual(at(noClient), ['connectors[0].idp.oauthClientId']);
});

test('a client secret in a blueprint is refused, with the way to set it instead', () => {
  const found = issues(minimal({ connectors: [{ ...CONNECTOR, idp: { ...CONNECTOR.idp, clientSecret: 'hunter2' } } as unknown as ConnectorInput] }));
  assert.deepEqual(found.map((i) => i.path), ['connectors[0].idp.clientSecret']);
  assert.match(found[0].message, /never part of a blueprint/);
  assert.match(found[0].message, /vectros connector set-secret/);
  assert.ok(!found[0].message.includes('hunter2'), 'the value is never echoed');
});

test('name: 1-64 characters, a visible one among them, no control or direction characters; unknown connector keys refused', () => {
  const at = (c: Record<string, unknown>) => issues(minimal({ connectors: [c as ConnectorInput] })).map((i) => i.path);
  assert.deepEqual(at({ ...CONNECTOR, name: '' }), ['connectors[0].name']);
  assert.deepEqual(at({ ...CONNECTOR, name: '   ' }), ['connectors[0].name']);
  assert.deepEqual(at({ ...CONNECTOR, name: 'x'.repeat(65) }), ['connectors[0].name']);
  assert.deepEqual(at({ ...CONNECTOR, name: 'Acme\u202ecasework' }), ['connectors[0].name']);
  assert.deepEqual(at({ ...CONNECTOR, name: 'x'.repeat(64) }), []);
  assert.deepEqual(at({ ...CONNECTOR, url: 'https://mcp.example.com' }), ['connectors[0]']);
  assert.deepEqual(at({ ...CONNECTOR, posture: 'write' }), ['connectors[0].posture']);
});

test('connectorNeedsRootKey: full, or any allowlisted tool that writes data', () => {
  assert.equal(connectorNeedsRootKey({}), false);
  assert.equal(connectorNeedsRootKey({ posture: 'readOnly', toolAllowlist: ['record_get'] }), false);
  assert.equal(connectorNeedsRootKey({ posture: 'full' }), true);
  assert.equal(connectorNeedsRootKey({ toolAllowlist: ['rag_ask'] }), true, 'rag_ask is not annotated read-only');
  assert.equal(connectorNeedsRootKey({ toolAllowlist: ['record_create'] }), true);
});

test('the tool lists: the read-only list is a subset of the tools, in tool order, and no built-in uses the custom prefix', () => {
  // Their equality with the platform's own lists is checked outside this package, where the platform source is.
  const order = new Map(CONNECTOR_TOOL_NAMES.map((t, i) => [t, i]));
  assert.ok(CONNECTOR_READ_ONLY_TOOL_NAMES.every((t) => order.has(t)));
  assert.equal(new Set(CONNECTOR_TOOL_NAMES).size, CONNECTOR_TOOL_NAMES.length, 'no tool is listed twice');
  assert.deepEqual(
    [...CONNECTOR_READ_ONLY_TOOL_NAMES],
    [...CONNECTOR_READ_ONLY_TOOL_NAMES].sort((a, b) => order.get(a)! - order.get(b)!),
  );
  assert.ok(!CONNECTOR_TOOL_NAMES.some((t) => t.startsWith(CONNECTOR_CUSTOM_TOOL_PREFIX)));
});

test('idp rules match the platform: client id and scope token grammar, no repeated scope, audience equals the declared issuer', () => {
  const at = (idp: Record<string, unknown>, extra: Partial<BlueprintInput> = {}) =>
    issues(minimal({ ...extra, connectors: [{ name: 'c', idp: { type: 'oidc', oauthClientId: 'id', clientType: 'public', ...idp } } as ConnectorInput] }))
      .map((x) => x.message)
      .join(' | ');
  assert.match(at({ oauthClientId: 'has space' }), /printable ASCII with no spaces/);
  assert.notEqual(at({ oauthClientId: 'x'.repeat(256) }), '');
  assert.match(at({ scopes: ['open id'] }), /scope token/);
  assert.match(at({ scopes: ['a"b'] }), /scope token/);
  assert.match(at({ scopes: ['openid', 'openid'] }), /must not repeat/);
  assert.equal(at({ scopes: ['openid', 'offline_access'], audience: 'a'.repeat(1024) }), '');
  const issuer = { issuerId: 'auth0', issuer: 'https://t.example.com/', jwksUri: 'https://t.example.com/jwks.json', audience: 'api://one', contextId: 'casework' };
  assert.match(at({ audience: 'api://two' }, { issuers: [issuer] } as Partial<BlueprintInput>), /must equal the audience/);
  assert.equal(at({ audience: 'api://one' }, { issuers: [issuer] } as Partial<BlueprintInput>), '');
  // Left out, the platform compares the client ID: refused here before the apply registers the issuer.
  assert.match(at({}, { issuers: [issuer] } as Partial<BlueprintInput>), /^connector 'c': idp\.audience is required, because the audience of the app context's issuer declared in this blueprint is not idp\.oauthClientId$/);
  assert.equal(at({}, { issuers: [{ ...issuer, audience: 'id' }] } as Partial<BlueprintInput>), '');
  assert.equal(at({}), '', 'an issuer registered outside the blueprint is checked at the apply');
});
