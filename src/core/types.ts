// Интерфейсы выходного JSON — дословно по SPEC.md, раздел «Схема выходного JSON».

export interface GameData {
  schemaVersion: 1;
  generatedAt: string;          // ISO-дата сборки
  gameBuild?: string;           // если удастся вытащить версию
  resources: Record<string, Resource>;   // ключ = игровой id: "plastics", "eletric"
  buildings: Record<string, Building>;   // ключ = "vanilla:...", "dlc3:...", "workshop:..."
}

export interface Resource {
  id: string;
  names: { en?: string; ru?: string };
  unit: "t" | "m3" | "MWh" | "other";
  icon?: string;
}

export interface Building {
  id: string;
  source: { kind: "vanilla" | "dlc" | "workshop"; path: string; dlc?: "dlc3"; workshopId?: string };
  kind: "factory" | "mine" | "storage" | "station" | "other";
  typeToken: string;            // "TYPE_FACTORY", "TYPE_MINE_COAL", ...
  obsolete: boolean;
  nameId?: number;              // $NAME, только vanilla/DLC
  nameRaw?: string;             // $NAME_STR или $ITEM_NAME
  names: { en?: string; ru?: string };
  icon?: string;
  workers: number;
  production: Flow[];
  consumption: Flow[];
  yearFactors?: {
    production?: { p1: number; p2: number; min: number };
    consumption?: { p1: number; p2: number; cap: number };
  };
  electricity: {
    processMW: number;          // $CONSUMPTION_PER_SECOND eletric, 0 если нет
    workerFactors: { living: number; lighting?: number; heating?: number; withoutWorking?: number; withoutLighting?: number };
    loading?: { loadingFixedMW?: number; unloadingFixedMW?: number; loadingFactor?: number; unloadingFactor?: number; maxWagons?: number };
    totalAccuracy: "exact" | "estimate";   // estimate, если есть loading
  };
  vehicles?: { workingNeeded?: number };
  storage?: { kind: string; capacity: number; resource?: string }[];
  raw?: Record<string, (string | number)[][]>;   // неизвестные токены, для отладки
}

export interface Flow { resource: string; perWorkerDay: number }
