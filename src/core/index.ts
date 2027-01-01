export { decodeIni } from "./decodeIni";
export { parseIni } from "./parseIni";
export type { Token } from "./parseIni";
export { buildBuilding, buildingId, isKnownToken, kindOf, NON_FLOW_RESOURCES } from "./buildBuilding";
export type { BuildingSource } from "./buildBuilding";
export type { Building, Flow, GameData, LineKind, Resource, Vehicle, VehicleSkill, UtilityBuilding, UtilityRole, WasteInfraBuilding, WasteInfraRole, WasteKind, WasteModel, WasteProfile } from "./types";
export { isLineResource, lineResourceId, LINE_KINDS } from "./vehicleLine";
export type { LineWasteModel } from "./vehicleLine";
export {
  DAYS_PER_MONTH,
  DAYS_PER_YEAR,
  lineConsumptionPerWorkDay,
  lineTargets,
  lineWorkDays,
  modelLinePace,
  modelLineKind,
  resolveVehicleTargets,
  unitsPerDay,
  usableDemands,
  withLineFlows,
  MAX_FACTORY_MODELS,
  MAX_FACTORY_QUEUE,
  factoryCycle,
  normalizeShares,
  setShare,
  displayShares,
  factoryLineKind,
  factoryTargets,
} from "./vehicleTarget";
export type { FactoryBatch, FactoryCycle, FactoryCycleInput, FactoryCycleResult } from "./vehicleTarget";
export type { FactoryInput, FactoryModelInput, VehicleCatalog, VehicleCatalogModel, VehicleDemand, VehiclePeriod, VehicleTargetError, VehicleTargetMode, VehicleTargetInput } from "./vehicleTarget";
export {
  addWaste,
  buildingWaste,
  inputShares,
  isWasteMine,
  lineWasteOf,
  livestockCapacity,
  livestockWaste,
  livestockMaxStock,
  NO_WASTE,
  splitWaste,
  WASTE_KIND_RESOURCE,
  WASTE_KINDS,
  WASTE_MIXED,
  WASTE_TOXIC,
  WASTE_UNKNOWN,
  wasteForm,
  wasteVehicles,
  workerKgOf,
  workerShares,
  workersWaste,
} from "./waste";
export type { BuildingWaste, WasteAmounts, WasteComposition, WasteForm, WasteShareKey } from "./waste";
export { DEFAULT_UTILITIES, powerStage, sewageStage, utilities, utilitiesOf, utilityNeeds, wastePowerStage } from "./utilities";
export type { PowerStage, SewageStage, UtilitiesDemand, UtilitiesResult, UtilityNeeds, UtilityParams, UtilityStage, WastePowerStage } from "./utilities";
export { buildUtilityInfra, isUtilityRole } from "./utilityInfra";
export { DEFAULT_WASTE_PATH, dumpFill, incinerate, PRIMARY_SORTED_KINDS, primarySort, sortStep, wastePath } from "./wastePath";
export type {
  WasteDumpStage,
  WasteHazardousStage,
  WasteIncineratorStage,
  WastePathParams,
  WastePathResult,
  WastePathStage,
  WasteProcessing,
  WasteProcessingBuilding,
  WasteSortingStage,
} from "./wastePath";
export { buildVehicle, vehicleId } from "./buildVehicle";
export type { VehicleSource } from "./buildVehicle";
export { clampCount, DEFAULT_NO_WORKERS, defaultMachines, groupMachine, resolveMachines, restSkillTotal, usesMachines, vehiclesFor } from "./machines";
export type { GroupMachine, MachineChoice, MachineWarningCode, ResolvedMachines } from "./machines";
export { fCons, fProd } from "./yearFactors";
export type { ConsumptionYearFactor, ProductionYearFactor } from "./yearFactors";
export { buildingFlows, buildingOutput, clampQuality } from "./flows";
export type { BuildingFlows, FlowOptions } from "./flows";
export { emptyStaffing } from "./staffing";
export type { Staffing, StaffGroup, StaffRun, StaffSection, StaffTotals, Headcount } from "./staffing";
export { outputWorkers, professorsOf, staff, withoutStaff } from "./staff";
export { buildingPower, BASE_MW_PER_WORKER, MWH_PER_MW_DAY, WATER_PER_WORKER_DAY } from "./power";
export type { Accuracy, BuildingPower } from "./power";
export { isDepositMachine, depositResource, hasDepositGroups, isWaterMine, normalizeDeposits, restQuality, usesDepositQuality, withoutDepositGroups } from "./deposits";
export type { DepositMachine, BuildingDeposits, DepositGroup, Deposits } from "./deposits";
export { autoOf, isWorkshopBuilding, takenInAuto } from "./chain";
export { buildingDlc, buildingDlcOn, DLC_IDS, dlcEnabled, vehicleSrcDlc, type DlcId } from "./dlc";
export { applyHorseConfig, horseByPrefix, type HorseConfig } from "./horse";
export type { AutoOptions } from "./chain";
export { AUTO_PEOPLE_TOLERANCE, isDepositMine, isBaseGame, calculateChain, NO_PURIFIED_WATER, defaultProducer, depositProducer, depositTypes, depositTypeCapacity, nodeDepositTypes, nodeUsesBuilding, emptyChainResult, mergeTargets, produces, producersOf, rankCandidates, WATER_MAX_ITERATIONS } from "./chain";
export {
  addSewage,
  CHEMICALS,
  DEFAULT_OUT_QUALITY,
  DEFAULT_WELL_QUALITY,
  DRINKING_WATER,
  isWaterTreatment,
  needsTreatedWater,
  SEWAGE,
  sewageOf,
  sewagePollution,
  TECH_WATER,
  treatmentCapacity,
  treatmentOutQuality,
  TREATMENT_POLLUTION_LIMIT,
  WORKERS_SEWAGE_POLLUTION,
  workersWaterPerDay,
} from "./water";
export type { Sewage, TreatmentCapacity } from "./water";
export type { BuildingWater } from "./types";
export type {
  DrinkingWater,
  PurifiedWater,
  TreatmentPlant,
  WaterOptions,
  ChainBuildingRow,
  ChainBuildingTotals,
  ChainEdge,
  ChainInput,
  ChainMachines,
  ChainNode,
  NodeDepositGroup,
  NodeDeposits,
  ChainResult,
  ChainResultTarget,
  ChainTarget,
  ChainTreeNode,
  ChainVehicleRow,
  ExistingRow,
  ImportReason,
  ImportRow,
  ChainWarning,
  ChainWarningCode,
  AutoCandidate,
  AutoPick,
  ProducerMode,
  ResourcePerDay,
} from "./chain";
export { outputPerBuilding, selectedProducer } from "./output";
export { isRecycling, markRecycling } from "./recycling";
export {
  BUILDING_INI,
  MOD_BUILDING_ICON,
  MOD_PREVIEW_IMAGE,
  nameIndex,
  parseWorkshopMod,
  WORKSHOP_BUILDING_TYPE,
  WORKSHOP_VEHICLE_TYPE,
  VEHICLE_INI,
  WORKSHOP_CONFIG,
  WORKSHOP_PREFIX,
  workshopItemId,
} from "./workshop";
export type { ModBuilding, ModFiles, ModReport, ModSkip, ModSkipReason, ModVehicleReport, ParsedMod, WorkshopContext } from "./workshop";
export type { OutputOptions } from "./output";
export {
  emptyFlows,
  parseStatsRecords,
  spendTotal,
  statsDayToDate,
  statsHasWindow,
  statsRemainder,
  STATS_IGNORED_IDS,
  STATS_WINDOW_DAYS,
  STATS_YEAR_DAYS,
  summarizeStats,
} from "./stats";
export type { StatsDate, StatsFlows, StatsParse, StatsRecord, StatsSpend, StatsSummary } from "./stats";
export { parseBbox, roundMeters, sizeOfUnits } from "./bbox";
export type { Bbox, ModelSize } from "./bbox";
export {
  buildCatCatalog,
  buildSkillCatalog,
  buildVehicles,
  CAT_LINE,
  catsOf,
  groupOf,
  reasonsOf,
  skillsOf,
  unitOf,
  VEHICLE_CATS,
  REASON_CODES,
  SKILL_GROUPS,
  TRANSPORT_GROUPS,
} from "./vehicleBuild";
export { decodeDds, opaqueBox } from "./dds";
export type { Rgba } from "./dds";
export type {
  CatCatalogEntry,
  ExcludeReason,
  Locale,
  ReasonCode,
  SkillCatalogEntry,
  SkillConfig,
  UnitRole,
  VehicleBuildOptions,
  VehicleBuildReport,
  VehicleBuildResult,
  VehicleCat,
  VehicleIniFile,
  VehicleRecord,
  VehicleSrc,
  VehicleStatus,
  VehicleUnit,
} from "./vehicleBuild";
