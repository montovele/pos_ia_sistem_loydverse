export const applicationErrorSources = [
  "vue",
  "window",
  "promise",
  "native-webview",
  "android-native",
  "android-print"
] as const;

export type ApplicationErrorSource = typeof applicationErrorSources[number];
export type ApplicationErrorPlatform = "android" | "web";

export interface ApplicationErrorPayload {
  source: ApplicationErrorSource;
  platform: ApplicationErrorPlatform;
  message: string;
  stack: string | null;
}

export function redactSensitiveText(value: string): string {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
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
    .trim();
}

export function parseApplicationErrorPayload(
  input: unknown
): { ok: true; value: ApplicationErrorPayload } | { ok: false; error: string } {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, error: "El registro de error no es válido." };
  }

  const record = input as Record<string, unknown>;
  if (
    typeof record.source !== "string" ||
    !applicationErrorSources.includes(record.source as ApplicationErrorSource) ||
    (record.platform !== "android" && record.platform !== "web") ||
    typeof record.message !== "string" ||
    (record.stack !== undefined && record.stack !== null && typeof record.stack !== "string")
  ) {
    return { ok: false, error: "El registro de error no es válido." };
  }

  const message = redactSensitiveText(record.message).slice(0, 1200);
  if (!message) return { ok: false, error: "El mensaje del error está vacío." };

  const stack = typeof record.stack === "string"
    ? redactSensitiveText(record.stack).slice(0, 6000) || null
    : null;

  return {
    ok: true,
    value: {
      source: record.source as ApplicationErrorSource,
      platform: record.platform,
      message,
      stack
    }
  };
}
