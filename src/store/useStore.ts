import { create, type StoreApi, type UseBoundStore } from "zustand";
import { persist } from "zustand/middleware";

import type {
  HelperLayoutConfig,
  ImageItem,
  PaperSize,
  TextConfig,
} from "../utils/layoutMath";
import {
  DEFAULT_LAYOUT_CONFIG,
  DEFAULT_TEXT_CONFIG,
  normalizeLayoutConfig,
  normalizeTextConfig,
} from "../utils/layoutMath";
import type { ScreenCalibration } from "../utils/screenCalibration";
import { createImageQueueActions } from "./imageQueue";
import {
  createSettingsPersistence,
  normalizeGridPreferences,
  PAPER_PRESETS,
} from "./settingsPersistence";

export {
  PERSIST_STORAGE_KEY,
  PERSIST_STORAGE_VERSION,
  resetPersistedSettings,
} from "./settingsPersistence";

export interface AppState {
  // Configs
  config: HelperLayoutConfig;
  // Logical grid choices survive temporary orientation limits.
  gridPreferences: Pick<HelperLayoutConfig, "rows" | "cols">;
  textConfig: TextConfig;
  appMode: "image" | "text";
  theme: "system" | "light" | "dark";
  paperSizeMode: PaperSize;

  // Screen 1:1 calibration (persisted)
  screenCalibration: ScreenCalibration | null;

  // Non-persistent state
  imageItems: ImageItem[];
  imageUrlMap: Map<string, string>;

  // Actions
  setConfig: (updates: Partial<HelperLayoutConfig>) => void;
  setTextConfig: (updates: Partial<TextConfig>) => void;
  setAppMode: (mode: "image" | "text") => void;
  setTheme: (theme: "system" | "light" | "dark") => void;
  setPaperSizeMode: (mode: PaperSize) => void;
  setImageItems: (items: ImageItem[]) => void;
  addImageFiles: (files: File[]) => Promise<void>;
  updateItemCount: (id: string, count: number) => void;
  setScreenCalibration: (value: ScreenCalibration | null) => void;
}

export const useStore = create<AppState>()(
  persist(
    (set, get) => ({
      config: DEFAULT_LAYOUT_CONFIG,
      gridPreferences: {
        rows: DEFAULT_LAYOUT_CONFIG.rows,
        cols: DEFAULT_LAYOUT_CONFIG.cols,
      },
      textConfig: DEFAULT_TEXT_CONFIG,
      appMode: "image",
      theme: "system",
      paperSizeMode: "A4",
      screenCalibration: null,
      imageItems: [],
      imageUrlMap: new Map(),

      setConfig: (updates) =>
        set((state) => {
          const changesPaperDimensions =
            Object.prototype.hasOwnProperty.call(updates, "pageWidthMm") ||
            Object.prototype.hasOwnProperty.call(updates, "pageHeightMm");

          const gridPreferences = normalizeGridPreferences(
            updates,
            state.gridPreferences,
          );
          return {
            gridPreferences,
            config: normalizeLayoutConfig(
              { ...state.config, ...updates, ...gridPreferences },
              state.config,
            ),
            ...(changesPaperDimensions
              ? { paperSizeMode: "Custom" as const }
              : {}),
          };
        }),

      setTextConfig: (updates) =>
        set((state) => {
          const next = normalizeTextConfig(
            { ...state.textConfig, ...updates },
            state.textConfig,
          );
          return { textConfig: next };
        }),

      setAppMode: (mode) => set({ appMode: mode }),

      setTheme: (theme) => set({ theme }),

      setPaperSizeMode: (mode) =>
        set((state) => {
          if (mode === "Custom") return { paperSizeMode: mode };

          return {
            paperSizeMode: mode,
            config: normalizeLayoutConfig(
              {
                ...state.config,
                ...PAPER_PRESETS[mode],
                ...state.gridPreferences,
              },
              state.config,
            ),
          };
        }),

      ...createImageQueueActions(set, get),

      setScreenCalibration: (value) => set({ screenCalibration: value }),
    }),
    createSettingsPersistence(),
  ),
) as UseBoundStore<StoreApi<AppState>>;
