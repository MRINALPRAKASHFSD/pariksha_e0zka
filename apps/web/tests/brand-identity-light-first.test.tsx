import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../src/App";
import { ParikshaLogo } from "../src/components/ParikshaLogo";
import { ThemeProvider, UI_PREFERENCES_STORAGE_KEY } from "../src/components/ThemeProvider";

vi.mock("socket.io-client", () => ({
  io: () => ({
    on: vi.fn(),
    emit: vi.fn(),
    disconnect: vi.fn(),
  }),
}));

function mockMatchMedia(prefersDark: boolean) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: prefersDark && query.includes("prefers-color-scheme: dark"),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

function stubUnauthenticatedFetch() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      new Response(
        JSON.stringify({
          success: false,
          error: { code: "UNAUTHENTICATED", message: "Unauthenticated" },
        }),
        { status: 401, headers: { "Content-Type": "application/json" } },
      ),
    ),
  );
}

describe("Official Pariksha by EOZKA Branding & Light-First Experience", () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    window.localStorage.clear();
    window.sessionStorage.clear();
    document.documentElement.className = "";
    delete document.documentElement.dataset.density;
    delete document.documentElement.dataset.motion;
    mockMatchMedia(false);
  });

  afterEach(() => {
    window.history.pushState({}, "", "/");
    vi.restoreAllMocks();
  });

  it("defaults first-time visitors to Light Mode even when OS prefers-color-scheme is dark and performs zero passive localStorage writes", async () => {
    mockMatchMedia(true);
    stubUnauthenticatedFetch();
    window.history.pushState({}, "", "/");

    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
    });

    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(document.documentElement.style.colorScheme).toBe("light");
    expect(window.localStorage.length).toBe(0);

    const brandImages = Array.from(document.querySelectorAll("img"));
    expect(brandImages.some((img) => img.getAttribute("src") === "/brand/pariksha-logo-light.svg")).toBe(
      true,
    );
    expect(brandImages.some((img) => img.getAttribute("src") === "/brand/eozka-logo-light.svg")).toBe(
      true,
    );
    expect(screen.getAllByText(/Pariksha by EOZKA/i).length).toBeGreaterThanOrEqual(1);
  });

  it("switches cleanly between Light Mode and Dark Mode logo variants and respects saved Dark or System preferences", async () => {
    mockMatchMedia(true);
    stubUnauthenticatedFetch();
    window.localStorage.setItem(
      UI_PREFERENCES_STORAGE_KEY,
      JSON.stringify({ themeMode: "dark" }),
    );
    window.history.pushState({}, "", "/login");

    const view = render(<App />);
    await waitFor(() => {
      expect(screen.getByText(/Institutional Portal Access/i)).toBeInTheDocument();
    });

    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(
      Array.from(document.querySelectorAll("img")).some(
        (img) => img.getAttribute("src") === "/brand/pariksha-logo-dark.svg",
      ),
    ).toBe(true);

    // Toggle back to light theme via public header switch
    fireEvent.click(screen.getByRole("button", { name: /Switch to light theme/i }));
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(
      Array.from(document.querySelectorAll("img")).some(
        (img) => img.getAttribute("src") === "/brand/pariksha-logo-light.svg",
      ),
    ).toBe(true);
    view.unmount();

    // Explicit System mode follows OS dark mode
    window.localStorage.setItem(
      UI_PREFERENCES_STORAGE_KEY,
      JSON.stringify({ themeMode: "system" }),
    );
    render(<App />);
    await waitFor(() => {
      expect(document.documentElement.classList.contains("dark")).toBe(true);
    });
  });

  it("falls back cleanly to Light Mode when stored theme preference is invalid or corrupt JSON", async () => {
    mockMatchMedia(true);
    stubUnauthenticatedFetch();
    window.localStorage.setItem(UI_PREFERENCES_STORAGE_KEY, "{not-valid-json");
    window.history.pushState({}, "", "/");

    const first = render(<App />);
    await waitFor(() => {
      expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
    });
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    first.unmount();

    window.localStorage.setItem(
      UI_PREFERENCES_STORAGE_KEY,
      JSON.stringify({ themeMode: "neon-mode" }),
    );
    render(<App />);
    await waitFor(() => {
      expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
    });
    expect(document.documentElement.classList.contains("dark")).toBe(false);
  });

  it("displays expanded and collapsed sidebar branding cleanly when authenticated and switches monogram badge", async () => {
    window.history.pushState({}, "", "/admin");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const pathOnly = String(input).replace(/^https?:\/\/[^/]+/, "").split("?")[0]!;
        if (pathOnly === "/api/v1/auth/me") {
          return new Response(
            JSON.stringify({
              success: true,
              data: {
                user: {
                  id: "adm-brand-1",
                  email: "admin@pariksha.test",
                  fullName: "System Administrator",
                  role: "ADMIN",
                  status: "ACTIVE",
                  mustChangePassword: false,
                  lastLoginAt: null,
                  createdAt: new Date().toISOString(),
                },
                csrfToken: "csrf-brand",
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response(JSON.stringify({ success: true, data: {} }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }),
    );

    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Collapse sidebar" })).toBeInTheDocument();
    });

    expect(
      Array.from(document.querySelectorAll("aside img")).some(
        (img) => img.getAttribute("src") === "/brand/pariksha-logo-light.svg",
      ),
    ).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Collapse sidebar" }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Expand sidebar" })).toBeInTheDocument();
    });
    expect(
      Array.from(document.querySelectorAll("aside img")).some(
        (img) => img.getAttribute("src") === "/brand/pariksha-monogram-compact.svg",
      ),
    ).toBe(true);
  });

  it("renders all ParikshaLogo variants cleanly with local paths and accessible labels", () => {
    const { container } = render(
      <ThemeProvider>
        <div>
          <ParikshaLogo variant="full" />
          <ParikshaLogo variant="compact" />
          <ParikshaLogo variant="monogram" />
          <ParikshaLogo variant="icon" />
          <ParikshaLogo variant="monochrome" />
          <ParikshaLogo variant="eozka" />
        </div>
      </ThemeProvider>,
    );

    const srcs = Array.from(container.querySelectorAll("img")).map((img) => img.getAttribute("src"));
    expect(srcs).toEqual([
      "/brand/pariksha-logo-light.svg",
      "/brand/pariksha-logo-compact-light.svg",
      "/brand/pariksha-monogram-light.svg",
      "/brand/pariksha-monogram-compact.svg",
      "/brand/pariksha-logo-monochrome.svg",
      "/brand/eozka-logo-light.svg",
    ]);
  });
});
