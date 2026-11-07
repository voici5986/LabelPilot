/**
 * Internal image-queue implementation composed by useStore; UI consumers use that facade.
 * @internal
 */
import type { StoreApi } from "zustand";

import {
  createImagePixelBudget,
  normalizeImageItemCount,
  validateImageFileContents,
  validateImageFiles,
} from "../utils/imageLimits";
import type { AppState } from "./useStore";

type ImageQueueActions = Pick<
  AppState,
  "addImageFiles" | "setImageItems" | "updateItemCount"
>;

/**
 * Share the facade's live state, including changes made during decoding.
 * @internal
 */
export function createImageQueueActions(
  set: StoreApi<AppState>["setState"],
  get: StoreApi<AppState>["getState"],
): ImageQueueActions {
  return {
    addImageFiles: async (files) => {
      // Reject cheap metadata violations before decoding selected files.
      validateImageFiles([
        ...get().imageItems.map((item) => item.file),
        ...files,
      ]);
      const dimensions = await validateImageFileContents(files);
      while (true) {
        const latestState = get();
        const queuedFiles = latestState.imageItems.map((item) => item.file);
        const missingDimensions = queuedFiles.filter(
          (file) => !dimensions.has(file),
        );
        if (missingDimensions.length > 0) {
          const queuedDimensions =
            await validateImageFileContents(missingDimensions);
          for (const [file, size] of queuedDimensions)
            dimensions.set(file, size);
          // Another selection, removal or edit may have completed while decoding.
          continue;
        }

        // Recheck metadata against the current queue to guard concurrent selections.
        // Check and append this same queue without yielding in between.
        const combinedFiles = [...queuedFiles, ...files];
        validateImageFiles(combinedFiles);
        const pixelBudget = createImagePixelBudget();
        for (const file of combinedFiles) {
          pixelBudget.add(file.name, dimensions.get(file)!);
        }
        const defaultCount = latestState.config.rows * latestState.config.cols;
        const newItems = files.map((file) => ({
          id:
            typeof crypto !== "undefined" && "randomUUID" in crypto
              ? crypto.randomUUID()
              : Math.random().toString(36).slice(2, 11),
          file,
          count: defaultCount,
        }));
        latestState.setImageItems([...latestState.imageItems, ...newItems]);
        break;
      }
    },

    setImageItems: (items) =>
      set((state) => {
        const nextMap = new Map(state.imageUrlMap);
        const nextIds = new Set(items.map((item) => item.id));
        const prevFilesById = new Map(
          state.imageItems.map((item) => [item.id, item.file]),
        );

        for (const item of items) {
          const prevFile = prevFilesById.get(item.id);
          const existingUrl = nextMap.get(item.id);
          if (!existingUrl || (prevFile && prevFile !== item.file)) {
            if (existingUrl) {
              URL.revokeObjectURL(existingUrl);
            }
            nextMap.set(item.id, URL.createObjectURL(item.file));
          }
        }

        for (const [id, url] of state.imageUrlMap) {
          if (!nextIds.has(id)) {
            URL.revokeObjectURL(url);
            nextMap.delete(id);
          }
        }

        return { imageItems: items, imageUrlMap: nextMap };
      }),

    updateItemCount: (id, count) =>
      set((state) => ({
        imageItems: state.imageItems.map((item) =>
          item.id === id
            ? {
                ...item,
                count: normalizeImageItemCount(count),
              }
            : item,
        ),
      })),
  };
}
