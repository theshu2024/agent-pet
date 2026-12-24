import {
  applyDshPlugin as apply,
  dshPluginName as name,
  type AgentPetConfig,
  type CordisContextLike,
} from '../packages/agent-collector/src/index.js';
import {
  AgentStateRegistry,
  type AgentActivity,
  type AgentCapabilities,
  type AgentPhase,
  type AgentSnapshot,
  type CanonicalAgentState,
} from '../packages/agent-state/src/index.js';
import {
  AgentBusClient,
  AgentBusServer,
  AgentStateHubServer,
} from '../packages/agent-bus/src/index.js';
import {
  DEFAULT_PET_CAPTIONS,
  DesktopPetBridge,
  PetConsumer,
  type PetAction,
} from '../packages/pet-consumer/src/index.js';

export {
  name,
  apply,
  AgentStateRegistry,
  AgentBusServer,
  AgentBusClient,
  AgentStateHubServer,
  PetConsumer,
  DesktopPetBridge,
  DEFAULT_PET_CAPTIONS,
  type AgentPetConfig,
  type CordisContextLike,
  type AgentPhase,
  type AgentActivity,
  type AgentCapabilities,
  type CanonicalAgentState,
  type AgentSnapshot,
  type PetAction,
};
export default { name, apply };
