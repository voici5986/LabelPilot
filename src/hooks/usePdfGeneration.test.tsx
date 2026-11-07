// @vitest-environment jsdom

import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { deferred } from "../test/deferred";
import { AppError } from "../utils/appError";
import {
  DEFAULT_LAYOUT_CONFIG,
  DEFAULT_TEXT_CONFIG,
} from "../utils/layoutMath";
import { usePdfGeneration } from "./usePdfGeneration";

const generatePDF = vi.hoisted(() => vi.fn());
vi.mock("../utils/pdfGenerator", () => ({ generatePDF }));

const input = {
  config: DEFAULT_LAYOUT_CONFIG,
  imageItems: [],
  appMode: "text" as const,
  textConfig: DEFAULT_TEXT_CONFIG,
};

beforeEach(() => {
  vi.useFakeTimers();
  generatePDF.mockReset();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it("accepts only one request before React commits and unlocks after completion", async () => {
  const first = deferred();
  const second = deferred();
  generatePDF
    .mockReturnValueOnce(first.promise)
    .mockReturnValueOnce(second.promise);
  const { result } = renderHook(() =>
    usePdfGeneration({
      onError: vi.fn(),
      onCancelled: vi.fn(),
    }),
  );
  act(() => {
    void result.current.generate(input);
    expect(result.current.isRunning()).toBe(true);
    void result.current.generate(input);
  });
  expect(generatePDF).toHaveBeenCalledTimes(1);
  await act(async () => first.resolve());
  expect(result.current.isRunning()).toBe(false);
  act(() => {
    void result.current.generate(input);
  });
  expect(generatePDF).toHaveBeenCalledTimes(2);
  await act(async () => second.resolve());
});

it.each(["success", "error", "cancel"])(
  "aborts on unmount and ignores a late %s completion without scheduling feedback",
  async (ending) => {
    const pending = deferred();
    generatePDF.mockReturnValueOnce(pending.promise);
    const onError = vi.fn();
    const onCancelled = vi.fn();
    const { result, unmount } = renderHook(() =>
      usePdfGeneration({ onError, onCancelled }),
    );
    act(() => {
      void result.current.generate(input);
    });
    const signal = generatePDF.mock.calls[0][5].signal as AbortSignal;
    expect(signal.aborted).toBe(false);
    unmount();
    expect(signal.aborted).toBe(true);
    expect(result.current.isRunning()).toBe(false);
    await act(async () => {
      if (ending === "success") pending.resolve();
      else
        pending.reject(
          ending === "cancel"
            ? new AppError("generation_cancelled")
            : new Error("late worker failure"),
        );
    });
    expect(onError).not.toHaveBeenCalled();
    expect(onCancelled).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  },
);

it.each(["success", "error"])(
  "clears pending %s feedback on unmount",
  async (ending) => {
    const pending = deferred();
    generatePDF.mockReturnValueOnce(pending.promise);
    const { result, unmount } = renderHook(() =>
      usePdfGeneration({
        onError: vi.fn(),
        onCancelled: vi.fn(),
      }),
    );
    act(() => {
      void result.current.generate(input);
    });
    await act(async () => {
      if (ending === "success") pending.resolve();
      else pending.reject(new Error("worker failed"));
    });
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  },
);
