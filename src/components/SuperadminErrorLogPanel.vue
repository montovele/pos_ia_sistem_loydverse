<script setup lang="ts">
import { onMounted, ref } from "vue";

type HttpErrorLog = {
  id: number;
  method: string;
  path: string;
  statusCode: number;
  durationMs: number;
  message: string;
  stack: string | null;
  createdAt: string;
};

const logs = ref<HttpErrorLog[]>([]);
const loading = ref(false);
const error = ref("");
const retentionDays = ref(7);

async function loadLogs() {
  loading.value = true;
  error.value = "";
  try {
    const response = await fetch("/api/superadmin/http-error-logs", {
      credentials: "include",
      cache: "no-store"
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || `No se pudieron cargar los logs (HTTP ${response.status}).`);
    logs.value = Array.isArray(payload.logs) ? payload.logs : [];
    retentionDays.value = Number(payload.retentionDays) || 7;
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "No se pudieron cargar los logs.";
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
  <section class="http-error-log-panel" aria-labelledby="http-error-log-title">
    <header>
      <div>
        <p>OBSERVABILIDAD API</p>
        <h3 id="http-error-log-title">Errores y excepciones</h3>
        <span>Solo se guardan respuestas de error y excepciones. Retención: {{ retentionDays }} días.</span>
      </div>
      <button type="button" class="secondary-button" :disabled="loading" @click="loadLogs">
        {{ loading ? "Actualizando…" : "Actualizar logs" }}
      </button>
    </header>

    <p v-if="error" class="superadmin-alert" role="alert">{{ error }}</p>
    <p v-else-if="loading && logs.length === 0" class="superadmin-empty" role="status">Cargando logs…</p>
    <p v-else-if="logs.length === 0" class="superadmin-empty">No hay errores registrados durante el periodo de retención.</p>
    <div v-else class="http-error-log-list">
      <article v-for="log in logs" :key="log.id" class="http-error-log-entry">
        <div class="http-error-log-heading">
          <code>{{ log.method }} {{ log.path }}</code>
          <span :class="{ server: log.statusCode >= 500 }">HTTP {{ log.statusCode }}</span>
        </div>
        <p>{{ log.message }}</p>
        <small>{{ formatDate(log.createdAt) }} · {{ log.durationMs }} ms</small>
        <details v-if="log.stack">
          <summary>Ver excepción</summary>
          <pre>{{ log.stack }}</pre>
        </details>
      </article>
    </div>
  </section>
</template>

<style scoped>
.http-error-log-panel{display:grid;gap:14px}
.http-error-log-panel>header{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:16px;background:#fff;border:1px solid var(--line);border-radius:8px}
.http-error-log-panel>header p{margin:0 0 5px;color:#858b89;font-size:11px;letter-spacing:.08em}
.http-error-log-panel>header h3{margin:0 0 5px;font-size:17px}
.http-error-log-panel>header span,.http-error-log-entry small{color:var(--muted);font-size:12px}
.http-error-log-list{display:grid;gap:9px}
.http-error-log-entry{display:grid;gap:8px;padding:14px 16px;background:#fff;border:1px solid var(--line);border-radius:8px}
.http-error-log-heading{display:flex;align-items:center;justify-content:space-between;gap:10px}
.http-error-log-heading code{overflow-wrap:anywhere;color:#364039;font-size:12px}
.http-error-log-heading span{flex:none;padding:4px 8px;border-radius:12px;background:#fff3df;color:#986018;font-size:11px;font-weight:700}
.http-error-log-heading span.server{background:#fdebea;color:#a3322c}
.http-error-log-entry p{margin:0;font-size:13px;overflow-wrap:anywhere}
.http-error-log-entry details{border-top:1px solid var(--line);padding-top:8px}
.http-error-log-entry summary{cursor:pointer;color:var(--green-dark);font-size:12px;font-weight:600}
.http-error-log-entry pre{max-height:300px;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;color:#555;font-size:11px}
@media(max-width:540px){.http-error-log-panel>header{align-items:flex-start;flex-direction:column}.http-error-log-heading{align-items:flex-start;flex-direction:column}}
</style>
