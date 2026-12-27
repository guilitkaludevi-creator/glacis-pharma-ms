import type { ContainerLabel, ProductCategory, VolumeUnit } from "./types";

export interface CategoryMeta {
  id: ProductCategory;
  label: string;
  shortLabel: string;
  containerLabel: ContainerLabel;
  containerSingular: string;
  containerPlural: string;
  unitSingular: string;
  unitPlural: string;
  defaultUnit: VolumeUnit;
  supportsAfterOpeningLimit: boolean;
  exampleName: string;
  defaultCapacity: number;
  defaultDose: number;
  defaultFreq: number;
  defaultMaxOpenDays: string;
}

export const CATEGORY_META: Record<ProductCategory, CategoryMeta> = {
  liquide: {
    id: "liquide",
    label: "Solution / Flacon liquide (ml / cl)",
    shortLabel: "Flacon liquide",
    containerLabel: "flacon",
    containerSingular: "flacon",
    containerPlural: "flacons",
    unitSingular: "ml",
    unitPlural: "ml",
    defaultUnit: "ml",
    supportsAfterOpeningLimit: true,
    exampleName: "Dépakine 200 mg/ml, solution buvable",
    defaultCapacity: 40,
    defaultDose: 2.5,
    defaultFreq: 2,
    defaultMaxOpenDays: "30",
  },
  comprime: {
    id: "comprime",
    label: "Comprimés / Gélules / Pilules",
    shortLabel: "Comprimés",
    containerLabel: "boite",
    containerSingular: "boîte",
    containerPlural: "boîtes",
    unitSingular: "comp.",
    unitPlural: "comp.",
    defaultUnit: "unite",
    supportsAfterOpeningLimit: false,
    exampleName: "Kardégic / Traitement oral en boîte",
    defaultCapacity: 30,
    defaultDose: 1,
    defaultFreq: 2,
    defaultMaxOpenDays: "",
  },
  protection: {
    id: "protection",
    label: "Protections / Changes complets",
    shortLabel: "Protections",
    containerLabel: "paquet",
    containerSingular: "paquet",
    containerPlural: "paquets",
    unitSingular: "protection",
    unitPlural: "protections",
    defaultUnit: "unite",
    supportsAfterOpeningLimit: false,
    exampleName: "Changes complets adultes (Paquet de 24)",
    defaultCapacity: 24,
    defaultDose: 1,
    defaultFreq: 4,
    defaultMaxOpenDays: "",
  },
  pansement: {
    id: "pansement",
    label: "Compresses & Pansements",
    shortLabel: "Compresses",
    containerLabel: "boite",
    containerSingular: "boîte",
    containerPlural: "boîtes",
    unitSingular: "compresse",
    unitPlural: "compresses",
    defaultUnit: "unite",
    supportsAfterOpeningLimit: false,
    exampleName: "Compresses stériles non tissées (Boîte de 50)",
    defaultCapacity: 50,
    defaultDose: 2,
    defaultFreq: 1,
    defaultMaxOpenDays: "",
  },
  consommable: {
    id: "consommable",
    label: "Autre consommable médical MAS",
    shortLabel: "Consommable",
    containerLabel: "boite",
    containerSingular: "boîte",
    containerPlural: "boîtes",
    unitSingular: "unité",
    unitPlural: "unités",
    defaultUnit: "unite",
    supportsAfterOpeningLimit: false,
    exampleName: "Gants nitrile / Seringues / Poches (Boîte de 100)",
    defaultCapacity: 100,
    defaultDose: 10,
    defaultFreq: 1,
    defaultMaxOpenDays: "",
  },
};

export const CATEGORY_LIST: CategoryMeta[] = [
  CATEGORY_META.liquide,
  CATEGORY_META.comprime,
  CATEGORY_META.protection,
  CATEGORY_META.pansement,
  CATEGORY_META.consommable,
];

export function resolveCategory(
  category?: ProductCategory,
  unit?: VolumeUnit
): CategoryMeta {
  if (category && CATEGORY_META[category]) return CATEGORY_META[category];
  if (unit === "unite") return CATEGORY_META.comprime;
  return CATEGORY_META.liquide;
}

export function formatContainerPlural(
  count: number,
  category?: ProductCategory,
  containerLabel?: ContainerLabel
): string {
  const meta = resolveCategory(category);
  if (containerLabel === "paquet") return count > 1 ? "paquets" : "paquet";
  if (containerLabel === "carton") return count > 1 ? "cartons" : "carton";
  if (containerLabel === "boite") return count > 1 ? "boîtes" : "boîte";
  if (containerLabel === "flacon") return count > 1 ? "flacons" : "flacon";
  return count > 1 ? meta.containerPlural : meta.containerSingular;
}

export function formatUnitShort(
  value: number,
  unit: VolumeUnit,
  category?: ProductCategory
): string {
  const rounded = Number(value.toFixed(1));
  if (unit === "cl") return `${rounded} cl`;
  if (unit === "ml") return `${rounded} ml`;
  const meta = resolveCategory(category, unit);
  return `${rounded} ${Math.abs(rounded) > 1 ? meta.unitPlural : meta.unitSingular}`;
}
