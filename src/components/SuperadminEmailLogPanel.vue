<script setup lang="ts">
import { onMounted, ref } from "vue";

type EmailDeliveryLog = {
  id: number;
  kind: "registration" | "email-verification" | "password-recovery";
  outcome: "accepted" | "failed";
  stage: string;
  referenceId: number | null;
  errorType: string | null;
  errorCode: string | null;
  responseCode: number | null;
  command: string | null;
  causeCode: string | null;
  tlsError: string | null;
  createdAt: string;
};

const logs = ref<EmailDeliveryLog[]>([]);
const loading = ref(false);
const error = ref("");
const retentionDays = ref(30);

const kindLabels: Record<EmailDeliveryLog["kind"], string> = {
  registration: "Alta de cuenta",
  "email-verification": "Verificación de correo",
  "password-recovery": "Recuperación de acceso"
};

async function loadLogs() {
  loading.value = true;
  error.value = "";
  try {
    const response = await fetch("/api/superadmin/email-delivery-logs", {
      credentials: "include",
      cache: "no-store"
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || `No se pudieron cargar los logs de correo (HTTP ${response.status}).`);
    logs.value = Array.isArray(payload.logs) ? payload.logs : [];
    retentionDays.value = Number(payload.retentionDays) || 30;
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "No se pudieron cargar los logs de correo.";
  } finally {
    loading.value = false;
  }
}

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleString("es-MX") : value;
}

onMounted(() => {
  void loadLogs();
});
</script>

<template>
  <section class="email-delivery-log-panel" aria-labelledby="email-delivery-log-title">
    <header>
      <div>
        <p>OPERACIÓN DE CORREO</p>
        <h3 id="email-delivery-log-title">Envíos de correo</h3>
        <span>
          Muestra el resultado SMTP y diagnósticos; no almacena destinatarios, códigos ni contenido.
          Retención: {{ retentionDays }} días.
        </span>
      </div>
      <button type="button" class="secondary-button" :disabled="loading" @click="loadLogs">
        {{ loading ? "Actualizando…" : "Actualizar logs" }}
      </button>
    </header>

    <p v-if="error" class="superadmin-alert" role="alert">{{ error }}</p>
    <p v-else-if="loading && logs.length === 0" class="superadmin-empty" role="status">Cargando logs…</p>
    <p v-else-if="logs.length === 0" class="superadmin-empty">No hay intentos de correo registrados.</p>
    <div v-else class="email-delivery-log-list">
      <article v-for="log in logs" :key="log.id" class="email-delivery-log-entry">
        <div class="email-delivery-log-heading">
          <strong>{{ kindLabels[log.kind] }}</strong>
          <span :class="{ failed: log.outcome === 'failed' }">
            {{ log.outcome === "accepted" ? "Aceptado por SMTP" : "Falló el envío" }}
          </span>
        </div>
        <small>
          {{ formatDate(log.createdAt) }} · {{ log.stage }}
          <template v-if="log.referenceId !== null"> · Referencia #{{ log.referenceId }}</template>
        </small>
        <p v-if="log.outcome === 'accepted'">El servidor SMTP aceptó el mensaje; esto no confirma su llegada al buzón.</p>
        <p v-else class="email-delivery-log-error">
          {{ [log.errorType, log.errorCode && `código ${log.errorCode}`, log.responseCode && `SMTP ${log.responseCode}`, log.command && `comando ${log.command}`, log.causeCode && `causa ${log.causeCode}`, log.tlsError].filter(Boolean).join(" · ") || "El proveedor no devolvió detalles técnicos." }}
        </p>
      </article>
    </div>
  </section>
</template>

<style scoped>
.email-delivery-log-panel{display:grid;gap:14px}
.email-delivery-log-panel>header{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:16px;background:#fff;border:1px solid var(--line);border-radius:8px}
.email-delivery-log-panel>header p{margin:0 0 5px;color:#858b89;font-size:11px;letter-spacing:.08em}
.email-delivery-log-panel>header h3{margin:0 0 5px;font-size:17px}
.email-delivery-log-panel>header span,.email-delivery-log-entry small{color:var(--muted);font-size:12px}
.email-delivery-log-list{display:grid;gap:9px}
.email-delivery-log-entry{display:grid;gap:8px;padding:14px 16px;background:#fff;border:1px solid var(--line);border-radius:8px}
.email-delivery-log-heading{display:flex;align-items:center;justify-content:space-between;gap:10px}
.email-delivery-log-heading strong{font-size:13px}
.email-delivery-log-heading span{flex:none;padding:4px 8px;border-radius:12px;background:#e8f4eb;color:#276640;font-size:11px;font-weight:700}
.email-delivery-log-heading span.failed{background:#fdebea;color:#a3322c}
.email-delivery-log-entry p{margin:0;font-size:13px;overflow-wrap:anywhere}
.email-delivery-log-error{color:#a3322c}
@media(max-width:540px){.email-delivery-log-panel>header{align-items:flex-start;flex-direction:column}.email-delivery-log-heading{align-items:flex-start;flex-direction:column}}
</style>
