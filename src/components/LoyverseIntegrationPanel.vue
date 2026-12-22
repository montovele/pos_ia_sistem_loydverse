<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";

type SyncError = { resource: string; error: string };
type SyncRun = {
  id: string;
  status: "running" | "completed" | "partial" | "failed" | "interrupted";
  startedAt: string;
  finishedAt: string | null;
  counts: Record<string, number>;
  errors: SyncError[];
};
type IntegrationStatus = {
  configured: boolean;
  missingConfiguration: string[];
  connected: boolean;
  expiresAt: string | null;
  scopes: string[];
  syncRunning: boolean;
  lastRun: SyncRun | null;
  records: Array<{ id: string; label: string; count: number; retained: number; syncedAt: string | null }>;
};

defineProps<{ isAdmin: boolean }>();
const status = ref<IntegrationStatus | null>(null);
const loading = ref(false);
const actionLoading = ref(false);
const error = ref("");
const notice = ref("");
let pollTimer: number | null = null;

function responseError(payload: unknown, fallback: string) {
  if (typeof payload === "object" && payload !== null && "error" in payload &&
    typeof payload.error === "string") return payload.error;
  return fallback;
}

async function loadStatus() {
  loading.value = true;
  error.value = "";
  try {
    const response = await fetch("/api/loyverse/status", { credentials: "include", cache: "no-store" });
    const payload: unknown = await response.json();
    if (!response.ok) throw new Error(responseError(payload, `No se pudo consultar la integración (HTTP ${response.status}).`));
    status.value = payload as IntegrationStatus;
    if (status.value.lastRun?.status === "running") startPolling(status.value.lastRun.id);
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : "No se pudo consultar la integración con Loyverse.";
  } finally {
    loading.value = false;
  }
}

function stopPolling() {
  if (pollTimer !== null) window.clearInterval(pollTimer);
  pollTimer = null;
}

function startPolling(runId: string) {
  if (pollTimer !== null) return;
  pollTimer = window.setInterval(() => { void pollRun(runId); }, 2000);
}

async function pollRun(runId: string) {
  try {
    const response = await fetch(`/api/loyverse/sync/${encodeURIComponent(runId)}`, {
      credentials: "include",
      cache: "no-store"
    });
    const payload: unknown = await response.json();
    if (!response.ok) throw new Error(responseError(payload, `No se pudo consultar la sincronización (HTTP ${response.status}).`));
    const run = payload as SyncRun;
    if (status.value) {
      status.value.lastRun = run;
      status.value.syncRunning = run.status === "running";
    }
    if (run.status !== "running") {
      stopPolling();
      await loadStatus();
      notice.value = run.status === "completed"
        ? "Sincronización completada."
        : run.status === "partial"
          ? "Sincronización parcial: revisa los recursos con errores."
          : `La sincronización terminó con estado: ${run.status}.`;
    }
  } catch (caught) {
    stopPolling();
    error.value = caught instanceof Error ? caught.message : "No se pudo consultar el progreso de sincronización.";
  }
}

async function startSync() {
  actionLoading.value = true;
  error.value = "";
  notice.value = "";
  try {
    const response = await fetch("/api/loyverse/sync", { method: "POST", credentials: "include" });
    const payload: unknown = await response.json();
    if (!response.ok) throw new Error(responseError(payload, `No se pudo iniciar la sincronización (HTTP ${response.status}).`));
    if (typeof payload !== "object" || payload === null || !("runId" in payload) ||
      typeof payload.runId !== "string") throw new Error("El servidor devolvió un identificador de sincronización no válido.");
    status.value && (status.value.syncRunning = true);
    startPolling(payload.runId);
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : "No se pudo iniciar la sincronización.";
  } finally {
    actionLoading.value = false;
  }
}

function connect() {
  window.location.assign("/api/loyverse/oauth/start");
}

async function disconnect() {
  if (!window.confirm("¿Desconectar Loyverse? La copia local sincronizada se conservará.")) return;
  actionLoading.value = true;
  error.value = "";
  notice.value = "";
  try {
    const response = await fetch("/api/loyverse/disconnect", { method: "POST", credentials: "include" });
    const payload: unknown = await response.json();
    if (!response.ok) throw new Error(responseError(payload, `No se pudo desconectar Loyverse (HTTP ${response.status}).`));
    notice.value = "Cuenta desconectada. La copia local se conservó.";
    await loadStatus();
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : "No se pudo desconectar Loyverse.";
  } finally {
    actionLoading.value = false;
  }
}

function formatDate(value: string | null) {
  if (!value) return "Nunca";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? "Fecha no válida" : parsed.toLocaleString();
}

function resourceLabel(id: string) {
  return status.value?.records.find((resource) => resource.id === id)?.label || id;
}

onMounted(() => {
  const result = new URLSearchParams(window.location.search).get("integration");
  if (result === "loyverse-connected") notice.value = "Cuenta Loyverse conectada.";
  if (result === "loyverse-error") error.value = "No se pudo completar la conexión con Loyverse. Revisa la configuración y vuelve a intentarlo.";
  if (result) {
    const url = new URL(window.location.href);
    url.searchParams.delete("integration");
    window.history.replaceState({}, "", url);
  }
  void loadStatus();
});

onBeforeUnmount(stopPolling);
</script>

<template>
  <section class="loyverse-panel">
    <header class="loyverse-panel-heading">
      <div>
        <p>Integración externa</p>
        <h3>Loyverse</h3>
      </div>
      <span class="loyverse-connection" :class="{ connected: status?.connected }">
        <i aria-hidden="true"></i>{{ status?.connected ? "Conectado" : "Desconectado" }}
      </span>
    </header>

    <p v-if="!isAdmin" class="loyverse-message error">Solo un administrador puede ver o administrar la conexión de Loyverse.</p>
    <template v-else>
      <p class="loyverse-description">
        Sincroniza una copia local de lectura de todos los recursos disponibles en la API de Loyverse. Categorías, tiendas,
        artículos (incluidas sus variantes) y existencias se aplican al POS operativo; recibos, clientes y recursos sin modelo
        compatible permanecen en el espejo. Los cambios locales no se envían a Loyverse, y las producciones y desmontajes siguen
        siendo locales.
      </p>
      <p v-if="error" class="loyverse-message error" role="alert">{{ error }}</p>
      <p v-if="notice" class="loyverse-message success" role="status">{{ notice }}</p>

      <section v-if="status && !status.configured" class="loyverse-setup">
        <h4>Falta configurar OAuth en el servidor</h4>
        <p>Registra en el portal de desarrolladores de Loyverse la URL de retorno y agrega estas variables a `.env`:</p>
        <ul><li v-for="name in status.missingConfiguration" :key="name"><code>{{ name }}</code></li></ul>
        <p>Los secretos no se solicitan ni se guardan en el navegador.</p>
      </section>

      <div class="loyverse-actions">
        <button type="button" class="back-office-action-secondary" :disabled="loading || actionLoading" @click="loadStatus">
          Actualizar estado
        </button>
        <button
          v-if="!status?.connected"
          type="button"
          class="back-office-action-primary"
          :disabled="!status?.configured || loading || actionLoading"
          @click="connect"
        >Conectar cuenta Loyverse</button>
        <button
          v-else
          type="button"
          class="back-office-action-primary"
          :disabled="!status?.configured || status.syncRunning || loading || actionLoading"
          @click="startSync"
        >{{ status.syncRunning ? "Sincronizando…" : "Sincronizar todos los recursos" }}</button>
        <button
          v-if="status?.connected"
          type="button"
          class="loyverse-disconnect"
          :disabled="actionLoading || status.syncRunning"
          @click="disconnect"
        >Desconectar</button>
      </div>

      <p v-if="loading" class="loyverse-loading">Cargando estado…</p>
      <template v-if="status?.connected">
        <div class="loyverse-summary">
          <div><span>Última sincronización</span><strong>{{ formatDate(status.lastRun?.finishedAt || null) }}</strong></div>
          <div><span>Permisos concedidos</span><strong>{{ status.scopes.length }} de lectura</strong></div>
          <div v-if="status.lastRun"><span>Estado</span><strong>{{ status.lastRun.status }}</strong></div>
        </div>

        <section class="loyverse-resources">
          <h4>Recursos en la copia local</h4>
          <div class="loyverse-resource-grid">
            <div v-for="resource in status.records" :key="resource.id" class="loyverse-resource">
              <span>{{ resource.label }}</span>
              <strong>{{ resource.count.toLocaleString() }}</strong>
              <small>Registros · {{ formatDate(resource.syncedAt) }}</small>
            </div>
          </div>
        </section>

        <section v-if="status.lastRun" class="loyverse-resources">
          <h4>Aplicado al POS operativo</h4>
          <div class="loyverse-summary">
            <div><span>Artículos creados</span><strong>{{ status.lastRun.counts.pos_products_created || 0 }}</strong></div>
            <div><span>Artículos actualizados</span><strong>{{ status.lastRun.counts.pos_products_updated || 0 }}</strong></div>
            <div><span>Conflictos / omitidos</span><strong>{{ (status.lastRun.counts.pos_products_conflicts || 0) + (status.lastRun.counts.pos_products_skipped || 0) }}</strong></div>
            <div><span>Existencias aplicadas</span><strong>{{ status.lastRun.counts.pos_stock_updated || 0 }}</strong></div>
          </div>
        </section>

        <section v-if="status.lastRun?.errors.length" class="loyverse-errors">
          <h4>Recursos pendientes o con error</h4>
          <ul>
            <li v-for="entry in status.lastRun.errors" :key="entry.resource">
              <strong>{{ resourceLabel(entry.resource) }}:</strong> {{ entry.error }}
            </li>
          </ul>
        </section>
      </template>
      <p v-else-if="status?.configured && !loading" class="loyverse-loading">
        Conecta tu cuenta para importar una copia de lectura de los recursos disponibles.
      </p>
    </template>
  </section>
</template>

<style scoped>
.loyverse-panel {
  display: grid;
  gap: 14px;
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: #fff;
  box-shadow: 0 1px 3px rgb(25 40 30 / 4%);
}

.loyverse-panel-heading,
.loyverse-actions,
.loyverse-summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.loyverse-panel-heading p,
.loyverse-panel-heading h3,
.loyverse-description,
.loyverse-setup p,
.loyverse-loading,
.loyverse-panel h4 {
  margin: 0;
}

.loyverse-panel-heading p {
  color: var(--muted);
  font-size: 12px;
}

.loyverse-panel-heading h3 {
  margin-top: 3px;
  font-size: 16px;
}

.loyverse-connection {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  color: #7b3934;
  font-size: 12px;
  font-weight: 700;
}

.loyverse-connection.connected {
  color: #34704d;
}

.loyverse-connection i {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: currentColor;
}

.loyverse-description,
.loyverse-setup,
.loyverse-loading {
  color: var(--muted);
  font-size: 13px;
  line-height: 1.5;
}

.loyverse-message {
  margin: 0;
  padding: 10px 12px;
  border-radius: 6px;
  font-size: 13px;
}

.loyverse-message.error {
  color: #8d2922;
  background: #fff0ee;
}

.loyverse-message.success {
  color: #25643a;
  background: #eaf6ed;
}

.loyverse-setup {
  padding: 14px;
  border: 1px solid #e8dfc7;
  border-radius: 7px;
  background: #fffaf0;
}

.loyverse-setup h4,
.loyverse-resources h4,
.loyverse-errors h4 {
  margin: 0 0 10px;
  color: var(--text);
  font-size: 14px;
}

.loyverse-setup ul,
.loyverse-errors ul {
  margin: 8px 0;
  padding-left: 20px;
}

.loyverse-setup code {
  color: #4b5360;
}

.loyverse-actions {
  justify-content: flex-start;
  flex-wrap: wrap;
}

.loyverse-disconnect {
  min-height: 34px;
  padding: 6px 11px;
  border: 1px solid #ddc3c0;
  border-radius: 4px;
  color: #873a34;
  background: #fff;
  cursor: pointer;
  font: inherit;
  font-size: 12px;
}

.loyverse-disconnect:hover {
  background: #fff5f4;
}

.loyverse-disconnect:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

.loyverse-summary {
  flex-wrap: wrap;
  justify-content: flex-start;
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: 7px;
}

.loyverse-summary div {
  display: grid;
  gap: 5px;
  min-width: 150px;
}

.loyverse-summary span,
.loyverse-resource small {
  color: var(--muted);
  font-size: 11px;
}

.loyverse-summary strong {
  font-size: 13px;
}

.loyverse-resource-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
  gap: 8px;
}

.loyverse-resource {
  display: grid;
  gap: 5px;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: 6px;
}

.loyverse-resource span {
  font-size: 12px;
}

.loyverse-resource strong {
  font-size: 18px;
}

.loyverse-errors {
  padding: 12px;
  border: 1px solid #ead2cd;
  border-radius: 7px;
  color: #813b32;
  background: #fff7f5;
  font-size: 12px;
}

.loyverse-errors li + li {
  margin-top: 5px;
}

@media (max-width: 620px) {
  .loyverse-panel-heading,
  .loyverse-summary {
    align-items: flex-start;
  }

  .loyverse-actions {
    align-items: stretch;
    flex-direction: column;
  }

  .loyverse-disconnect {
    min-height: 40px;
  }
}
</style>
