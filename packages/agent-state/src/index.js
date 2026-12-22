export {
  PROTOCOL_VERSION,
  DEFAULT_HUB_HOST,
  DEFAULT_HUB_PORT,
  KNOWN_PROVIDERS,
  resolveProviderMeta,
} from './types.js';
export { AgentStateMachine, classifyToolActivity } from './normalizer.js';
export { AgentStateRegistry } from './registry.js';
export { AgentStateHubServer } from './hub.js';
export { AgentStateClient, postSignal, probeHub } from './client.js';
export {
  fromDshSessionEvent,
  fromDshAssistantStream,
  fromDshApprovalAsked,
  fromDshApprovalDecided,
  fromDshToolResult,
  fromDshError,
} from './providers/dsh.js';
export { translateHookToSignal } from './providers/hooks.js';
export {
  buildHookCommand,
  getProviderDescriptors,
  detectInstalledProviders,
  installProviderHooks,
  uninstallProviderHooks,
} from './providers/setup.js';
