/**
 * Internal settings implementation composed by useStore; UI consumers use that facade.
 * Storage compatibility exports are re-exported through useStore.
 * @internal
 */
import { createJSONStorage, type PersistOptions } from "zustand/middleware";

import type { HelperLayoutConfig, PaperSize } from "../utils/layoutMath";
import {
  A3_HEIGHT_MM,
  A3_WIDTH_MM,
  A4_HEIGHT_MM,
  A4_WIDTH_MM,
  A5_HEIGHT_MM,
  A5_WIDTH_MM,
  LETTER_HEIGHT_MM,
  LETTER_WIDTH_MM,
  LAYOUT_CONFIG_LIMITS,
  getPaperSizeInfo,
  normalizeLayoutConfig,
  normalizeTextConfig,
} from "../utils/layoutMath";
import { normalizeCalibration } from "../utils/screenCalibration";
import type { AppState } from "./useStore";

export const PERSIST_STORAGE_KEY = "label-pilot-storage";
export const PERSIST_STORAGE_VERSION = 4;

type PaperPreset = Exclude<PaperSize, "Custom">;

const PAPER_SIZE_MODES: readonly PaperSize[] = [
  "A4",
  "A3",
  "A5",
  "Letter",
  "Custom",
];

/** @internal Shared by persistence normalization and the store's paper-size action. */
export const PAPER_PRESETS: Record<
  PaperPreset,
  Pick<HelperLayoutConfig, "pageWidthMm" | "pageHeightMm">
> = {
  A4: { pageWidthMm: A4_WIDTH_MM, pageHeightMm: A4_HEIGHT_MM },
  A3: { pageWidthMm: A3_WIDTH_MM, pageHeightMm: A3_HEIGHT_MM },
  A5: { pageWidthMm: A5_WIDTH_MM, pageHeightMm: A5_HEIGHT_MM },
  Letter: {
    pageWidthMm: LETTER_WIDTH_MM,
    pageHeightMm: LETTER_HEIGHT_MM,
  },
};

export function resetPersistedSettings(): void {
  localStorage.removeItem(PERSIST_STORAGE_KEY);
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)
    : {};
}

function normalizePaperSizeMode(
  value: unknown,
  config: HelperLayoutConfig,
): PaperSize {
  if (PAPER_SIZE_MODES.includes(value as PaperSize)) {
    return value as PaperSize;
  }
  return getPaperSizeInfo(config).label;
}

function normalizePaperState(
  value: unknown,
  config: HelperLayoutConfig,
): { config: HelperLayoutConfig; paperSizeMode: PaperSize } {
  const paperSizeMode = normalizePaperSizeMode(value, config);
  if (paperSizeMode === "Custom") return { config, paperSizeMode };

  return {
    paperSizeMode,
    config: normalizeLayoutConfig(
      { ...config, ...PAPER_PRESETS[paperSizeMode] },
      config,
    ),
  };
}

/** @internal Shared by restored settings and the store's live grid updates. */
export function normalizeGridPreferences(
  value: unknown,
  fallback: Pick<HelperLayoutConfig, "rows" | "cols">,
): Pick<HelperLayoutConfig, "rows" | "cols"> {
  const source = asRecord(value);
  const normalize = (value: unknown, fallback: number, max: number): number =>
    typeof value === "number" && Number.isFinite(value)
      ? Math.min(max, Math.max(1, Math.trunc(value)))
      : fallback;
  return {
    rows: normalize(
      Object.prototype.hasOwnProperty.call(source, "rows")
        ? source.rows
        : undefined,
      fallback.rows,
      Math.max(...Object.values(LAYOUT_CONFIG_LIMITS.rows)),
    ),
    cols: normalize(
      Object.prototype.hasOwnProperty.call(source, "cols")
        ? source.cols
        : undefined,
      fallback.cols,
      Math.max(...Object.values(LAYOUT_CONFIG_LIMITS.cols)),
    ),
  };
}

type PersistedSettings = Pick<
  AppState,
  | "config"
  | "gridPreferences"
  | "textConfig"
  | "appMode"
  | "theme"
  | "paperSizeMode"
  | "screenCalibration"
>;

/**
 * Compose the facade's persistence policy; images and actions are excluded.
 * @internal
 */
export function createSettingsPersistence(): PersistOptions<
  AppState,
  PersistedSettings
> {
  return {
    name: PERSIST_STORAGE_KEY,
    version: PERSIST_STORAGE_VERSION,
    storage: createJSONStorage(() => localStorage),
    // Only persist configuration, not the actual image files (which can't be JSON serialized)
    partialize: (state) => ({
      config: state.config,
      gridPreferences: state.gridPreferences,
      textConfig: state.textConfig,
      appMode: state.appMode,
      theme: state.theme,
      paperSizeMode: state.paperSizeMode,
      screenCalibration: state.screenCalibration,
    }),
    migrate: (persistedState, version) => {
      const persisted = asRecord(persistedState);
      const paperState = normalizePaperState(
        persisted.paperSizeMode,
        normalizeLayoutConfig(persisted.config),
      );
      const gridPreferences = normalizeGridPreferences(
        version < 4 ? undefined : persisted.gridPreferences,
        paperState.config,
      );
      return {
        config: normalizeLayoutConfig({
          ...paperState.config,
          ...gridPreferences,
        }),
        gridPreferences,
        textConfig: normalizeTextConfig(persisted.textConfig),
        appMode:
          persisted.appMode === "image" || persisted.appMode === "text"
            ? persisted.appMode
            : "image",
        theme:
          persisted.theme === "system" ||
          persisted.theme === "light" ||
          persisted.theme === "dark"
            ? persisted.theme
            : "system",
        paperSizeMode: paperState.paperSizeMode,
        screenCalibration: normalizeCalibration(persisted.screenCalibration),
      };
    },
    merge: (persistedState, currentState) => {
      const persisted = asRecord(persistedState);
      const persistedConfig = asRecord(persisted.config);
      const persistedTextConfig = asRecord(persisted.textConfig);
      const paperState = normalizePaperState(
        persisted.paperSizeMode,
        normalizeLayoutConfig(
          { ...currentState.config, ...persistedConfig },
          currentState.config,
        ),
      );

      const gridPreferences = normalizeGridPreferences(
        persisted.gridPreferences,
        paperState.config,
      );
      return {
        ...currentState,
        config: normalizeLayoutConfig({
          ...paperState.config,
          ...gridPreferences,
        }),
        gridPreferences,
        textConfig: normalizeTextConfig(
          {
            ...currentState.textConfig,
            ...persistedTextConfig,
          },
          currentState.textConfig,
        ),
        appMode:
          persisted.appMode === "image" || persisted.appMode === "text"
            ? persisted.appMode
            : currentState.appMode,
        theme:
          persisted.theme === "system" ||
          persisted.theme === "light" ||
          persisted.theme === "dark"
            ? persisted.theme
            : currentState.theme,
        paperSizeMode: paperState.paperSizeMode,
        screenCalibration: normalizeCalibration(persisted.screenCalibration),
      };
    },
  };
}
