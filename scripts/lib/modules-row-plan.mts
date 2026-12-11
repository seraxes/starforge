/**
 * Settings → Modules row planner (M3).
 * Implementation lives in Core (`src/core/modules/modules-admin/row-plan.ts`).
 * This file re-exports for CLI / install scripts.
 */

export {
  CORE_PACKAGE_NAME,
  expandModulesInstallAllIds,
  isVersionNewer,
  packageNameForCatalogRow,
  packRowJoinsPass,
  planModulesRows,
  refuseMultiIdModulesClick,
  type ExpandModulesInstallAllResult,
  type ModulesCoreRowPlan,
  type ModulesInstallPlan,
  type ModulesPackRowPlan,
  type ModulesRemovePlan,
  type ModulesRowsPlan,
  type PlanModulesRowsInput,
} from '../../src/core/modules/modules-admin/row-plan.ts'
