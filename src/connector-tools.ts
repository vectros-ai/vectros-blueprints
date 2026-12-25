/**
 * The tools a hosted MCP connector can expose, by name, and the ones among them that never write data.
 *
 * A connector's `posture` decides its base set: `readOnly` (the default) exposes {@link CONNECTOR_READ_ONLY_TOOL_NAMES}; `full`
 * exposes every name in {@link CONNECTOR_TOOL_NAMES}. Its `toolAllowlist` adds tools by name. `full`, or an allowlisted tool
 * outside the read-only set, needs a root API key. These lists follow the Vectros MCP server's own tool definitions (a
 * read-only tool is one annotated `readOnlyHint: true`), and the platform validates the names again on every write.
 */
export const CONNECTOR_TOOL_NAMES = [
  'hybrid_search',
  'record_query',
  'record_aggregate',
  'record_get',
  'record_batch_get',
  'record_create',
  'record_batch_write',
  'record_update',
  'record_delete',
  'rag_ask',
  'document_ask',
  'list_schemas',
  'document_get',
  'document_query',
  'document_update',
  'document_delete',
  'folder_query',
  'folder_create',
  'folder_update',
  'folder_delete',
  'current_identity',
  'document_ingest',
  'lookup_principal',
  'version_history',
  'agent_list',
  'agent_run',
  'run_get',
] as const;

export type ConnectorToolName = (typeof CONNECTOR_TOOL_NAMES)[number];

/** The tools that never write data: the `readOnly` posture. In {@link CONNECTOR_TOOL_NAMES} order. */
export const CONNECTOR_READ_ONLY_TOOL_NAMES: readonly ConnectorToolName[] = [
  'hybrid_search',
  'record_query',
  'record_aggregate',
  'record_get',
  'record_batch_get',
  'list_schemas',
  'document_get',
  'document_query',
  'folder_query',
  'current_identity',
  'lookup_principal',
  'version_history',
  'agent_list',
  'run_get',
];

/** Names that start with this prefix are reserved: a `toolAllowlist` entry that uses one is refused. */
export const CONNECTOR_CUSTOM_TOOL_PREFIX = 'x_';

/** Whether a connector with this posture and allowlist exposes a tool that writes data, which needs a root API key. */
export function connectorNeedsRootKey(connector: { posture?: 'readOnly' | 'full'; toolAllowlist?: readonly string[] }): boolean {
  if (connector.posture === 'full') return true;
  const readOnly = new Set<string>(CONNECTOR_READ_ONLY_TOOL_NAMES);
  return (connector.toolAllowlist ?? []).some((t) => !readOnly.has(t));
}
