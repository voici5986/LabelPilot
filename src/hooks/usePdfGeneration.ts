import { useCallback, useEffect, useRef, useState } from "react";

import { AppError } from "../utils/appError";
import type { GenerationStatus } from "../utils/generation";
import type {
  HelperLayoutConfig,
  ImageItem,
  TextConfig,
} from "../utils/layoutMath";
import { generatePDF } from "../utils/pdfGenerator";
import { useFrameProgress } from "./useFrameProgress";

interface PdfGenerationInput {
  config: HelperLayoutConfig;
  imageItems: ImageItem[];
  appMode: "image" | "text";
  textConfig: TextConfig;
}

interface PdfGenerationOptions {
  onError: (error: unknown) => void;
  onCancelled: () => void;
}

/** Own one PDF run, its progress, cancellation, and temporary result feedback. */
export function usePdfGeneration({
  onError,
  onCancelled,
}: PdfGenerationOptions) {
  const [status, setStatus] = useState<GenerationStatus>("idle");
  const {
    progress,
    start,
    update,
    finish,
    cancel: cancelProgress,
  } = useFrameProgress();
  const controllerRef = useRef<AbortController | null>(null);
  const resetTimerRef = useRef<number | null>(null);

  const clearResetTimer = useCallback(() => {
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }
  }, []);

  const isRunning = useCallback(() => controllerRef.current !== null, []);

  const generate = useCallback(
    async (input: PdfGenerationInput) => {
      // State updates are batched; the controller also gates same-tick requests.
      if (controllerRef.current) return;
      clearResetTimer();
      const controller = new AbortController();
      controllerRef.current = controller;
      const run = start({
        percent: 0,
        phase: input.appMode === "image" ? "reading" : "preparing",
      });
      const resetAfter = (delay: number) => {
        clearResetTimer();
        resetTimerRef.current = window.setTimeout(() => {
          resetTimerRef.current = null;
          cancelProgress();
          setStatus("idle");
        }, delay);
      };
      try {
        setStatus("generating");
        await generatePDF(
          input.config,
          input.imageItems,
          input.appMode,
          input.textConfig,
          (value) => update(run, value),
          { signal: controller.signal },
        );
        if (controllerRef.current !== controller) return;
        finish(run);
        setStatus("success");
        resetAfter(2500);
      } catch (error) {
        if (controllerRef.current !== controller) return;
        cancelProgress();
        if (
          error instanceof AppError &&
          error.code === "generation_cancelled"
        ) {
          setStatus("idle");
          start({ percent: 0, phase: "preparing" });
          onCancelled();
          return;
        }
        setStatus("error");
        onError(error);
        resetAfter(3000);
      } finally {
        if (controllerRef.current === controller) controllerRef.current = null;
      }
    },
    [
      clearResetTimer,
      start,
      update,
      finish,
      cancelProgress,
      onError,
      onCancelled,
    ],
  );

  const cancel = useCallback(() => {
    cancelProgress();
    controllerRef.current?.abort();
  }, [cancelProgress]);

  useEffect(
    () => () => {
      clearResetTimer();
      const controller = controllerRef.current;
      controllerRef.current = null;
      controller?.abort();
    },
    [clearResetTimer],
  );

  return { status, progress, generate, cancel, isRunning };
}
