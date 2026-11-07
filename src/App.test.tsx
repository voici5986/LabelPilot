// @vitest-environment jsdom

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import App from "./App";
import { deferred } from "./test/deferred";
import { AppError } from "./utils/appError";
import { TOUR_SEEN_KEY } from "./utils/guidedTour";
import { I18nProvider } from "./utils/i18n";
import type { PdfProgressUpdate } from "./utils/pdfProgress";

const generatePDF = vi.hoisted(() => vi.fn());
const controlPanel = vi.hoisted(() => vi.fn());

vi.mock("./utils/pdfGenerator", () => ({ generatePDF }));
vi.mock("./components/Header", () => ({ Header: () => null }));
vi.mock("./components/PreviewPanel", () => ({ PreviewPanel: () => null }));
vi.mock("./components/MobileActionBar", () => ({
  MobileActionBar: () => null,
}));
vi.mock("./components/EditSheet", () => ({ EditSheet: () => null }));
vi.mock("./components/CalibrationDialog", () => ({
  CalibrationDialog: () => null,
}));
vi.mock("./components/Toast", () => ({ Toast: () => null }));
vi.mock("./components/ReloadPrompt", () => ({ ReloadPrompt: () => null }));
vi.mock("./components/ControlPanel", () => ({
  ControlPanel: ({
    onGeneratePdf,
    genStatus,
    genProgress,
    genPhase,
    onCancelPdf,
    isGenerating,
  }: {
    onGeneratePdf: () => void;
    genStatus: string;
    genProgress: number;
    genPhase: string;
    onCancelPdf: () => void;
    isGenerating?: boolean;
  }) => {
    controlPanel({ onGeneratePdf });
    return (
      <>
        <output aria-label="generation progress">
          {genProgress}:{genPhase}
        </output>
        <button type="button" onClick={onCancelPdf}>
          cancel
        </button>
        <output aria-label="generation status">{genStatus}</output>
        <output aria-label="generation lock">{String(isGenerating)}</output>
        <button type="button" onClick={onGeneratePdf}>
          generate
        </button>
      </>
    );
  },
}));

describe("App PDF generation state", () => {
  beforeEach(() => {
    // These cases isolate PDF progress after the optional first-use setup.
    localStorage.setItem(TOUR_SEEN_KEY, "1");
    vi.useFakeTimers();
    generatePDF.mockReset();
    controlPanel.mockClear();
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("accepts one synchronous App callback request and allows a retry after completion", async () => {
    const first = deferred();
    const retry = deferred();
    generatePDF
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(retry.promise);
    render(
      <I18nProvider>
        <App />
      </I18nProvider>,
    );
    const generate = controlPanel.mock.lastCall![0].onGeneratePdf as () => void;

    // Reuse the same render's callback before React can commit either update.
    act(() => {
      generate();
      generate();
    });
    expect(generatePDF).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText("generation status").textContent).toBe(
      "generating",
    );
    expect(screen.getByLabelText("generation lock").textContent).toBe("true");

    await act(async () => first.resolve());
    expect(screen.getByLabelText("generation status").textContent).toBe(
      "success",
    );
    expect(screen.getByLabelText("generation lock").textContent).toBe("false");

    act(() => {
      generate();
    });
    expect(generatePDF).toHaveBeenCalledTimes(2);
    expect(screen.getByLabelText("generation status").textContent).toBe(
      "generating",
    );
    await act(async () => retry.resolve());
    expect(screen.getByLabelText("generation status").textContent).toBe(
      "success",
    );
  });

  it("does not let a previous success timer reset a new generation", async () => {
    const first = deferred();
    const second = deferred();
    generatePDF
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);

    render(
      <I18nProvider>
        <App />
      </I18nProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "generate" }));
    expect(screen.getByLabelText("generation status").textContent).toBe(
      "generating",
    );
    expect(screen.getByLabelText("generation lock").textContent).toBe("true");

    await act(async () => first.resolve());
    expect(screen.getByLabelText("generation status").textContent).toBe(
      "success",
    );

    fireEvent.click(screen.getByRole("button", { name: "generate" }));
    expect(screen.getByLabelText("generation status").textContent).toBe(
      "generating",
    );

    await act(async () => vi.advanceTimersByTimeAsync(2_500));
    expect(screen.getByLabelText("generation status").textContent).toBe(
      "generating",
    );

    await act(async () => second.resolve());
  });
  it("does not let a previous error timer unlock an unresolved retry", async () => {
    const first = deferred();
    const retry = deferred();
    generatePDF
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(retry.promise);
    render(
      <I18nProvider>
        <App />
      </I18nProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "generate" }));
    await act(async () => first.reject(new AppError("generation_timeout")));
    expect(screen.getByLabelText("generation status").textContent).toBe(
      "error",
    );
    expect(screen.getByLabelText("generation lock").textContent).toBe("false");
    await act(async () => vi.advanceTimersByTimeAsync(1000));

    // Request a new run at the App callback boundary before the old error reset.
    fireEvent.click(screen.getByRole("button", { name: "generate" }));
    await act(async () => vi.advanceTimersByTimeAsync(2500));
    expect(screen.getByLabelText("generation status").textContent).toBe(
      "generating",
    );
    expect(screen.getByLabelText("generation lock").textContent).toBe("true");
    expect(generatePDF).toHaveBeenCalledTimes(2);

    await act(async () => retry.resolve());
    expect(screen.getByLabelText("generation status").textContent).toBe(
      "success",
    );
    expect(screen.getByLabelText("generation lock").textContent).toBe("false");
  });
  it.each(["error", "cancel"])(
    "cancels pending progress on %s and rejects late callbacks",
    async (ending) => {
      const frames = new Map<number, FrameRequestCallback>();
      let nextFrame = 0;
      vi.stubGlobal(
        "requestAnimationFrame",
        vi.fn((callback: FrameRequestCallback) => {
          frames.set(++nextFrame, callback);
          return nextFrame;
        }),
      );
      const cancelFrame = vi.fn((id: number) => frames.delete(id));
      vi.stubGlobal("cancelAnimationFrame", cancelFrame);
      const first = deferred();
      const second = deferred();
      generatePDF
        .mockReturnValueOnce(first.promise)
        .mockReturnValueOnce(second.promise);
      render(
        <I18nProvider>
          <App />
        </I18nProvider>,
      );
      fireEvent.click(screen.getByRole("button", { name: "generate" }));
      const update = generatePDF.mock.calls[0][4] as (
        value: PdfProgressUpdate,
      ) => void;
      act(() => update({ percent: 75, phase: "rendering" }));
      const staleFrame = frames.get(1)!;
      if (ending === "cancel")
        fireEvent.click(screen.getByRole("button", { name: "cancel" }));
      await act(async () =>
        first.reject(
          ending === "cancel"
            ? new AppError("generation_cancelled")
            : new Error("failed"),
        ),
      );
      expect(cancelFrame).toHaveBeenCalledWith(1);
      fireEvent.click(screen.getByRole("button", { name: "generate" }));
      act(() => {
        staleFrame(0);
        update({ percent: 99, phase: "serializing" });
      });
      expect(screen.getByLabelText("generation progress").textContent).toMatch(
        /^0:/,
      );
      await act(async () => second.resolve());
      expect(screen.getByLabelText("generation progress").textContent).toBe(
        "100:serializing",
      );
      act(() => update({ percent: 25, phase: "reading" }));
      expect(screen.getByLabelText("generation progress").textContent).toBe(
        "100:serializing",
      );
      await act(async () => vi.advanceTimersByTimeAsync(2500));
      expect(screen.getByLabelText("generation status").textContent).toBe(
        "idle",
      );
    },
  );
});
