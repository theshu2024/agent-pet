export {
  fromDshSessionEvent,
  fromDshAssistantStream,
  fromDshApprovalAsked,
  fromDshApprovalDecided,
  fromDshToolResult,
  fromDshError,
} from './dsh/normalizer.js';
export {
  name as dshPluginName,
  apply as applyDshPlugin,
  type AgentPetConfig,
  type CordisContextLike,
} from './dsh/plugin.js';
export { translateHookToSignal, type HookHints } from './hooks/translator.js';
export {
  REPO_ROOT,
  DEFAULT_CLI_PATH,
  DOUBAO_PLUGIN_DIR,
  DEFAULT_DOUBAO_ZIP_PATH,
  buildHookCommand,
  buildMcpServerConfig,
  buildDoubaoStatusSkill,
  packDoubaoPluginZip,
  getProviderDescriptors,
  detectInstalledProviders,
  installProviderHooks,
  uninstallProviderHooks,
  type ProviderInstallMode,
  type ProviderDescriptor,
  type DetectedProvider,
} from './hooks/setup.js';
export {
  MCP_PHASE_ENUM,
  mapMcpPhaseToSignals,
  handleMcpRpcRequest,
  startMcpStdioServer,
  type McpReportedPhase,
  type McpCollectorServerOptions,
} from './mcp/server.js';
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
} from './lifecycle/watcher.js';
export {
  shouldAutoStartService,
  dispatchHookSignal,
  startMiddleLayerService,
  type DispatchHookSignalOptions,
  type MiddleLayerServiceOptions,
  type RunningMiddleLayerService,
} from './service.js';
