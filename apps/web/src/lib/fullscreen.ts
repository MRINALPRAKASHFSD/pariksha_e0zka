export interface VendorFullscreenDocument extends Document {
  webkitFullscreenElement?: Element | null;
  webkitCurrentFullScreenElement?: Element | null;
  webkitIsFullScreen?: boolean;
  webkitFullscreenEnabled?: boolean;
  webkitExitFullscreen?: () => Promise<void> | void;
  webkitCancelFullScreen?: () => Promise<void> | void;
}

export interface VendorFullscreenElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
  webkitRequestFullScreen?: () => Promise<void> | void;
}

/**
 * Returns the active DOM Fullscreen element across standard and WebKit/Safari implementations.
 * Note: macOS green-button OS window fullscreen does NOT set a DOM fullscreen element and does
 * not satisfy browser Fullscreen API lockdown.
 */
export function getDocumentFullscreenElement(
  doc: Document | undefined = typeof document !== "undefined" ? document : undefined,
): Element | null {
  if (!doc) return null;
  const vDoc = doc as VendorFullscreenDocument;
  return (
    vDoc.fullscreenElement ??
    vDoc.webkitFullscreenElement ??
    vDoc.webkitCurrentFullScreenElement ??
    null
  );
}

export function isDomFullscreenActive(
  doc: Document | undefined = typeof document !== "undefined" ? document : undefined,
): boolean {
  return Boolean(getDocumentFullscreenElement(doc));
}

export function isFullscreenApiSupported(
  doc: Document | undefined = typeof document !== "undefined" ? document : undefined,
): boolean {
  if (!doc || !doc.documentElement) return false;
  const vDoc = doc as VendorFullscreenDocument;
  const vEl = doc.documentElement as VendorFullscreenElement;
  const hasMethod =
    typeof vEl.requestFullscreen === "function" ||
    typeof vEl.webkitRequestFullscreen === "function" ||
    typeof vEl.webkitRequestFullScreen === "function";
  if (!hasMethod) return false;
  if (vDoc.fullscreenEnabled === false || vDoc.webkitFullscreenEnabled === false) {
    return false;
  }
  return true;
}

/**
 * Detects when the browser window fills the screen via OS window zoom (e.g., macOS green
 * traffic-light button) without entering the DOM Fullscreen API.
 */
export function isWindowFullscreenWithoutDomApi(
  win: Window | undefined = typeof window !== "undefined" ? window : undefined,
  doc: Document | undefined = typeof document !== "undefined" ? document : undefined,
): boolean {
  if (!win || !doc) return false;
  if (isDomFullscreenActive(doc)) return false;
  const screenW = win.screen?.width ?? 0;
  const screenH = win.screen?.height ?? 0;
  if (screenW <= 0 || screenH <= 0) return false;
  return (
    Math.abs(win.innerWidth - screenW) <= 4 &&
    Math.abs(win.innerHeight - screenH) <= 4
  );
}

export async function requestDocumentFullscreen(
  doc: Document | undefined = typeof document !== "undefined" ? document : undefined,
): Promise<{ ok: boolean; error?: string }> {
  if (!doc || !doc.documentElement) {
    return { ok: false, error: "Document context unavailable." };
  }
  if (isDomFullscreenActive(doc)) {
    return { ok: true };
  }

  const el = doc.documentElement as VendorFullscreenElement;
  const fn =
    typeof el.requestFullscreen === "function"
      ? el.requestFullscreen.bind(el)
      : typeof el.webkitRequestFullscreen === "function"
        ? el.webkitRequestFullscreen.bind(el)
        : typeof el.webkitRequestFullScreen === "function"
          ? el.webkitRequestFullScreen.bind(el)
          : null;

  if (!fn) {
    return { ok: false, error: "Fullscreen API is not supported in this browser." };
  }

  try {
    await Promise.resolve(fn());

    // Safari/WebKit may populate fullscreenElement asynchronously during the macOS Space animation
    if (!isDomFullscreenActive(doc)) {
      const deadline = Date.now() + 350;
      while (!isDomFullscreenActive(doc) && Date.now() < deadline) {
        await new Promise<void>((resolve) => setTimeout(resolve, 25));
      }
    }

    if (!isDomFullscreenActive(doc)) {
      return {
        ok: false,
        error:
          "Browser did not confirm document fullscreen mode. Click Enter Fullscreen directly inside the page.",
      };
    }

    return { ok: true };
  } catch (err) {
    const msg =
      err instanceof Error
        ? err.message
        : "Fullscreen request was blocked by the browser. Click Enter Fullscreen directly.";
    return { ok: false, error: msg };
  }
}

export async function exitDocumentFullscreen(
  doc: Document | undefined = typeof document !== "undefined" ? document : undefined,
): Promise<void> {
  if (!doc || !isDomFullscreenActive(doc)) return;
  const vDoc = doc as VendorFullscreenDocument;
  const fn =
    typeof vDoc.exitFullscreen === "function"
      ? vDoc.exitFullscreen.bind(vDoc)
      : typeof vDoc.webkitExitFullscreen === "function"
        ? vDoc.webkitExitFullscreen.bind(vDoc)
        : typeof vDoc.webkitCancelFullScreen === "function"
          ? vDoc.webkitCancelFullScreen.bind(vDoc)
          : null;
  if (!fn) return;
  try {
    await Promise.resolve(fn());
  } catch {
    // Best-effort exit during post-submission cleanup
  }
}

/**
 * Subscribes to both standard `fullscreenchange` and Safari/WebKit `webkitfullscreenchange`
 * events while coalescing duplicate dispatches for the same boolean state transition.
 */
export function subscribeFullscreenChange(
  doc: Document | undefined,
  onChange: (active: boolean) => void,
): () => void {
  if (!doc) return () => {};

  let lastKnown = isDomFullscreenActive(doc);

  const handler = () => {
    const next = isDomFullscreenActive(doc);
    if (next === lastKnown) {
      return;
    }
    lastKnown = next;
    onChange(next);
  };

  doc.addEventListener("fullscreenchange", handler);
  doc.addEventListener("webkitfullscreenchange", handler);

  return () => {
    doc.removeEventListener("fullscreenchange", handler);
    doc.removeEventListener("webkitfullscreenchange", handler);
  };
}
