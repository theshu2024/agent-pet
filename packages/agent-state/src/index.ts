export {
  PROTOCOL_VERSION,
  DEFAULT_HUB_HOST,
  DEFAULT_HUB_PORT,
  KNOWN_PROVIDERS,
  resolveProviderMeta,
  type AgentPhase,
  type AgentActivity,
  type AgentCapabilities,
  type AgentProviderMeta,
  type AgentStateRecord,
  type CanonicalAgentState,
  type AgentSnapshot,
  type RawAgentSignal,
} from './types.js';
export {
  AgentStateMachine,
  classifyToolActivity,
  type AgentStateMachineOptions,
  type ClassifiedTool,
} from './normalizer.js';
export { AgentStateRegistry, type AgentStateRegistryOptions } from './registry.js';
export {
  AgentStateHubServer,
  type AgentStateHubOptions,
  type HubStartResult,
} from './hub.js';
export { AgentStateClient, postSignal, probeHub, type HubEndpointOptions } from './client.js';
export {
  fromDshSessionEvent,
  fromDshAssistantStream,
  fromDshApprovalAsked,
  fromDshApprovalDecided,
  fromDshToolResult,
  fromDshError,
} from './providers/dsh.js';
export { translateHookToSignal, type HookHints } from './providers/hooks.js';
export {
  REPO_ROOT,
  buildHookCommand,
  getProviderDescriptors,
  detectInstalledProviders,
  installProviderHooks,
  uninstallProviderHooks,
  type ProviderInstallMode,
  type ProviderDescriptor,
  type DetectedProvider,
} from './providers/setup.js';
export {
  LAUNCH_AGENT_LABEL,
  WATCHED_GUI_APPS,
  matchRunningAgentsFromProcessList,
  scanRunningGuiAgents,
  getLaunchAgentPath,
  isCompanionDaemonInstalled,
  buildLaunchAgentPlist,
  installCompanionDaemon,
  uninstallCompanionDaemon,
  type WatchedAppRule,
  type DaemonManageResult,
} from './providers/daemon.js';
