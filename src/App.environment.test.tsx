// @vitest-environment jsdom

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import App from "./App";
import { useStore } from "./store/useStore";
import { TOUR_SEEN_KEY } from "./utils/guidedTour";
import { I18nProvider } from "./utils/i18n";
import { DEFAULT_LAYOUT_CONFIG, DEFAULT_TEXT_CONFIG } from "./utils/layoutMath";

vi.mock("./utils/pdfGenerator", () => ({ generatePDF: vi.fn() }));
vi.mock("./components/Header", () => ({ Header: () => null }));
vi.mock("./components/ControlPanel", () => ({ ControlPanel: () => null }));
vi.mock("./components/MobileActionBar", () => ({
  MobileActionBar: () => null,
}));
vi.mock("./components/EditSheet", () => ({ EditSheet: () => null }));
vi.mock("./components/CalibrationDialog", () => ({
  CalibrationDialog: () => null,
}));
vi.mock("./components/UsageGuide", () => ({ UsageGuide: () => null }));
vi.mock("./components/GuidedTour", () => ({ GuidedTour: () => null }));
vi.mock("./components/ReloadPrompt", () => ({ ReloadPrompt: () => null }));
vi.mock("./components/PreviewPanel", () => ({
  PreviewPanel: ({
    zoomMode,
    onRequestActual,
  }: {
    zoomMode: string;
    onRequestActual: () => void;
  }) => (
    <section>
      <output data-testid="zoom-mode">{zoomMode}</output>
      <button type="button" onClick={onRequestActual}>
        1:1 Actual Size
      </button>
    </section>
  ),
}));
vi.mock("./components/Toast", () => ({
  Toast: ({ message }: { message: string }) => (
    <output data-testid="toast">{message}</output>
  ),
}));

type Registration = {
  listener: (event: Event) => void;
  once: boolean;
  signal?: AbortSignal;
};

let registrations: (Registration & { query: string })[] = [];
const resolution = "(resolution: 1dppx)";

function remove(registration: Registration & { query: string }) {
  registrations = registrations.filter((item) => item !== registration);
}

function fire(query: string) {
  const registration = registrations.find((item) => item.query === query);
  if (!registration) throw new Error(`No listener registered for ${query}`);
  if (registration.once) remove(registration);
  registration.listener(new Event("change"));
}

const originalDpr = Object.getOwnPropertyDescriptor(window, "devicePixelRatio");

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(TOUR_SEEN_KEY, "1");
  localStorage.setItem("label_printer_lang", "en");
  registrations = [];
  useStore.setState({
    ...useStore.getInitialState(),
    config: { ...DEFAULT_LAYOUT_CONFIG },
    gridPreferences: {
      rows: DEFAULT_LAYOUT_CONFIG.rows,
      cols: DEFAULT_LAYOUT_CONFIG.cols,
    },
    textConfig: { ...DEFAULT_TEXT_CONFIG },
    appMode: "image",
    theme: "system",
    paperSizeMode: "A4",
    imageItems: [],
    imageUrlMap: new Map(),
    screenCalibration: {
      k: 1,
      referenceMm: 100,
      measuredMm: 100,
      dpr: window.devicePixelRatio || 1,
      screenWidth: window.screen.width,
      screenHeight: window.screen.height,
      calibratedAt: new Date().toISOString(),
    },
  });
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === "(min-width: 1024px)",
    media: query,
    onchange: null,
    addEventListener: (
      _type: string,
      listener: (event: Event) => void,
      options?: { once?: boolean; signal?: AbortSignal },
    ) => {
      const registration = {
        query,
        listener,
        once: options?.once ?? false,
        signal: options?.signal,
      };
      registrations.push(registration);
      options?.signal?.addEventListener("abort", () => remove(registration));
    },
    removeEventListener: (_type: string, listener: (event: Event) => void) => {
      registrations = registrations.filter(
        (item) => item.listener !== listener,
      );
    },
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
  if (originalDpr)
    Object.defineProperty(window, "devicePixelRatio", originalDpr);
});

it("exits actual size and re-registers the DPR listener after a display change", () => {
  const { unmount } = render(
    <I18nProvider>
      <App />
    </I18nProvider>,
  );
  const initial = registrations.find((item) => item.query === resolution);
  expect(initial).toBeDefined();

  fireEvent.click(screen.getByRole("button", { name: "1:1 Actual Size" }));
  expect(screen.getByTestId("zoom-mode").textContent).toBe("actual");

  Object.defineProperty(window, "devicePixelRatio", {
    configurable: true,
    value: 2,
  });
  act(() => fire(resolution));

  expect(screen.getByTestId("zoom-mode").textContent).toBe("fit");
  expect(screen.getByTestId("toast").textContent).toBe(
    "Display or browser zoom changed; please re-calibrate.",
  );
  const next = registrations.find(
    (item) => item.query === "(resolution: 2dppx)",
  );
  expect(next).toBeDefined();

  unmount();
  expect(next?.signal?.aborted).toBe(true);
  expect(
    registrations.some((item) => item.query.startsWith("(resolution:")),
  ).toBe(false);
});
