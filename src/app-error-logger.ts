import type { App } from "vue";

type ApplicationErrorSource = "vue" | "window" | "promise" | "native-webview" | "android-native" | "android-print";
type NativeErrorDetail = { message?: unknown };
type PrintResultDetail = { success?: unknown; message?: unknown };
type QueuedError = {
  source: ApplicationErrorSource;
  platform: "android" | "web";
  message: string;
  stack: string | null;
};

const recentReports = new Map<string, number>();
const pendingReports: QueuedError[] = [];
const pendingReportsKey = "pandemana.pending-app-errors";
let flushingReports = false;

function safeText(value: string, maximumLength: number): string {
  return value
    .replace(
      /(\bauthorization\s*[:=]\s*)(?:Bearer\s+)?(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi,
      "$1[redacted]"
    )
    .replace(/\b(Bearer\s+)[A-Za-z0-9._~+/-]+=*/gi, "$1[redacted]")
    .replace(
      /(\b(?:[\w-]*password|[\w-]*token|[\w-]*secret|[\w-]*api[_-]?key)\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi,
      "$1[redacted]"
    )
    .replace(/(https?:\/\/[^\s?#]+)\?[^\s#]*/gi, "$1?[redacted]")
    .slice(0, maximumLength);
}

function errorText(error: unknown): { message: string; stack: string | null } {
  if (error instanceof Error) {
    return {
      message: safeText(error.message || error.name || "Error sin mensaje", 1200),
      stack: error.stack ? safeText(error.stack, 6000) : null
    };
  }
  return {
    message: safeText(typeof error === "string" ? error : "Error no estándar", 1200),
    stack: null
  };
}

function isQueuedError(value: unknown): value is QueuedError {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.source === "string" &&
    ["vue", "window", "promise", "native-webview", "android-native", "android-print"].includes(record.source) &&
    (record.platform === "android" || record.platform === "web") &&
    typeof record.message === "string" &&
    (typeof record.stack === "string" || record.stack === null)
  );
}

function loadPendingReports() {
  try {
    const stored = localStorage.getItem(pendingReportsKey);
    if (!stored) return;
    const parsed: unknown = JSON.parse(stored);
    if (!Array.isArray(parsed)) throw new Error("La cola de errores guardada no es válida.");
    pendingReports.push(...parsed.filter(isQueuedError).slice(-50));
    if (pendingReports.length !== parsed.length) persistPendingReports();
  } catch (error) {
    console.error("No se pudo restaurar la cola local de errores.", error);
    try {
      localStorage.removeItem(pendingReportsKey);
    } catch (removeError) {
      console.error("No se pudo limpiar la cola local de errores.", removeError);
    }
  }
}

function persistPendingReports() {
  try {
    localStorage.setItem(pendingReportsKey, JSON.stringify(pendingReports.slice(-50)));
  } catch (error) {
    console.error("No se pudo guardar la cola local de errores.", error);
  }
}

async function flushPendingReports() {
  if (flushingReports || pendingReports.length === 0) return;
  flushingReports = true;
  try {
    while (pendingReports.length > 0) {
      const report = pendingReports[0];
      let response: Response;
      try {
        response = await fetch("/api/app-errors", {
          method: "POST",
          credentials: "include",
          keepalive: true,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(report)
        });
      } catch {
        return;
      }

      if (response.ok) {
        pendingReports.shift();
        persistPendingReports();
        continue;
      }

      if (response.status === 401 || response.status === 429 || response.status >= 500) return;
      console.error(`El servidor rechazó un reporte de error (HTTP ${response.status}).`);
      pendingReports.shift();
      persistPendingReports();
    }
  } finally {
    flushingReports = false;
  }
}

function reportApplicationError(source: ApplicationErrorSource, error: unknown) {
  const { message, stack } = errorText(error);
  if (!message) return;

  const now = Date.now();
  const fingerprint = `${source}\n${message}\n${stack ?? ""}`;
  const lastReportedAt = recentReports.get(fingerprint);
  if (lastReportedAt && now - lastReportedAt < 60_000) return;
  recentReports.set(fingerprint, now);
  if (recentReports.size > 100) {
    for (const [key, reportedAt] of recentReports) {
      if (now - reportedAt >= 60_000 || recentReports.size > 100) recentReports.delete(key);
      if (recentReports.size <= 100) break;
    }
  }

  const platform = /Android/i.test(navigator.userAgent) ? "android" : "web";
  pendingReports.push({ source, platform, message, stack });
  if (pendingReports.length > 50) pendingReports.shift();
  persistPendingReports();
  void flushPendingReports();
}

export function reportHandledApplicationError(
  source: "native-webview" | "android-native" | "android-print",
  error: unknown
) {
  reportApplicationError(source, error);
}

export function installApplicationErrorReporting(app: App) {
  loadPendingReports();
  void flushPendingReports();
  window.addEventListener("online", () => void flushPendingReports());
  window.setInterval(() => void flushPendingReports(), 30_000);

  app.config.errorHandler = (error, _instance, info) => {
    reportApplicationError("vue", error);
    console.error(`Unhandled Vue error (${info}).`, error);
  };

  window.addEventListener("error", (event) => {
    if (event.target !== window) return;
    reportApplicationError("window", event.error ?? event.message);
  });

  window.addEventListener("unhandledrejection", (event) => {
    reportApplicationError("promise", event.reason);
  });

  window.addEventListener("pandemana-native-error", (event) => {
    const detail = (event as CustomEvent<NativeErrorDetail>).detail;
    reportApplicationError("android-native", detail?.message ?? "Error nativo sin mensaje.");
  });

  window.addEventListener("android-pos-print-result", (event) => {
    const detail = (event as CustomEvent<PrintResultDetail>).detail;
    if (detail?.success === false) {
      reportApplicationError("android-print", detail.message ?? "Falló la impresión en Android.");
    }
  });
}
