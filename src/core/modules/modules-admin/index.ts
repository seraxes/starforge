/**
 * Settings → Modules install manager (M4+).
 * Prefer deep imports for client UI (`view-model`) and server load (`load`).
 * This barrel is for server pages / scripts — it pulls Node fs via `load`.
 */

export type { ModuleCatalogRow } from './catalog-row'
export {
  MODULES_CHECK_RESULT_FILE_NAME,
  MODULES_CHECK_STATE_DIR_NAME,
  modulesCheckResultPath,
  emptyModulesCheckResult,
  mergeModulesCheckResult,
  parseModulesCheckResultJson,
  type ModulesCheckResult,
} from './check-result'
export {
  planModulesCheckArgv,
  planModulesCheckDailyArgv,
  planModulesCheckNowArgv,
  type ModulesCheckCommand,
} from './check-argv'
export {
  CORE_PACKAGE_NAME,
  expandModulesInstallAllIds,
  packRowJoinsPass,
  planModulesRows,
  refuseMultiIdModulesClick,
  type ExpandModulesInstallAllResult,
  type ModulesRowsPlan,
  type ModulesCoreRowPlan,
  type ModulesPackRowPlan,
} from './row-plan'
export {
  MODULES_APPLY_SERVICE_UNIT,
  planModulesApply,
  planModulesApplySteps,
  resolveAllowlistIdsFromFile,
  type ModulesApplyAction,
  type ModulesApplyAllowlistFile,
  type ModulesApplyPlan,
  type ModulesApplyStep,
} from './apply-plan'
export {
  DEFAULT_HOST_SOCK_PATH,
  executeModulesApplyIfSocketPresent,
  sendHostSockCommand,
  type HostSockCommand,
  type HostSockResult,
} from './host-sock'
export {
  buildModulesAdminView,
  modulesKindLabel,
  type ModulesAdminView,
  type ModulesAdminCoreView,
  type ModulesAdminPackView,
} from './view-model'
export {
  loadModulesAdminPageData,
  resolveModulesCheckResultPath,
  readModulesCheckResultFromDisk,
  readInstalledCoreVersion,
  readInstalledPackVersions,
  type ModulesAdminPageData,
  type ModulesAdminLoadDeps,
} from './load'
