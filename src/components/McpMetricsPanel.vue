<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import BackOfficeSearchSelect from "./BackOfficeSearchSelect.vue";

type ClientSource = "environment" | "dashboard";
type ProposalStatus = "pending" | "processing" | "approved" | "rejected" | "failed" | "expired";
type ActivityStatus = "transport_ok" | "transport_error" | "success" | "rejected" | "failed";

interface McpMetricsClient {
  id: string;
  source: ClientSource;
  name: string;
  userId: number;
  userName: string;
  active: boolean;
  requestCount: number;
  toolCallCount: number;
  errorCount: number;
  proposalCount: number;
  lastActivityAt: string | null;
  recentlyActive: boolean;
}

interface McpActivityEvent {
  id: number;
  clientId: string;
  clientSource: ClientSource;
  clientName: string;
  userName: string | null;
  eventType: "request" | "tool_call";
  protocolMethod: string;
  toolName: string | null;
  action: string | null;
  storeId: number | null;
  storeName: string | null;
  status: ActivityStatus;
  durationMs: number;
  createdAt: string;
}

interface McpMetricsResponse {
  filters: { from: string; until: string; clientId: string; clientSource: string };
  summary: {
    eventCount: number;
    requestCount: number;
    toolCallCount: number;
    errorCount: number;
    clientCount: number;
    recentlyActiveClientCount: number;
    proposals: Record<ProposalStatus, number>;
  };
  daily: Array<{ date: string; requests: number; toolCalls: number; errors: number }>;
  topTools: Array<{ name: string; calls: number }>;
  clients: McpMetricsClient[];
  events: McpActivityEvent[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
}

const today = new Date().toISOString().slice(0, 10);
const initialFrom = new Date(Date.parse(`${today}T00:00:00.000Z`) - 29 * 86_400_000)
  .toISOString()
  .slice(0, 10);
const dateFrom = ref(initialFrom);
const dateUntil = ref(today);
const clientFilter = ref("");
const page = ref(1);
const loading = ref(false);
const error = ref("");
const metrics = ref<McpMetricsResponse | null>(null);
const clientOptions = ref<McpMetricsClient[]>([]);
let requestSequence = 0;

const maxDailyCount = computed(() =>
  Math.max(1, ...((metrics.value?.daily || []).map((day) => Math.max(day.requests, day.toolCalls))))
);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isMcpMetricsResponse(value: unknown): value is McpMetricsResponse {
  if (!isRecord(value) || !isRecord(value.summary) || !isRecord(value.pagination) ||
    !Array.isArray(value.daily) || !Array.isArray(value.topTools) ||
    !Array.isArray(value.clients) || !Array.isArray(value.events)) return false;
  const summary = value.summary;
  return Number.isSafeInteger(summary.eventCount) &&
    Number.isSafeInteger(summary.requestCount) &&
    Number.isSafeInteger(summary.toolCallCount) &&
    Number.isSafeInteger(summary.errorCount) &&
    Number.isSafeInteger(summary.clientCount) &&
    Number.isSafeInteger(summary.recentlyActiveClientCount) &&
    isRecord(summary.proposals) &&
    ["pending", "processing", "approved", "rejected", "failed", "expired"]
      .every((status) => Number.isSafeInteger(summary.proposals[status])) &&
    Number.isSafeInteger(value.pagination.page) &&
    Number.isSafeInteger(value.pagination.pageSize) &&
    Number.isSafeInteger(value.pagination.total) &&
    Number.isSafeInteger(value.pagination.totalPages) &&
    value.daily.every((row) => isRecord(row) && typeof row.date === "string" &&
      Number.isSafeInteger(row.requests) && Number.isSafeInteger(row.toolCalls) && Number.isSafeInteger(row.errors)) &&
    value.topTools.every((row) => isRecord(row) && typeof row.name === "string" && Number.isSafeInteger(row.calls)) &&
    value.clients.every((row) => isRecord(row) && typeof row.id === "string" &&
      (row.source === "environment" || row.source === "dashboard") && typeof row.name === "string" &&
      typeof row.userName === "string" && typeof row.active === "boolean" &&
      Number.isSafeInteger(row.requestCount) && Number.isSafeInteger(row.toolCallCount) &&
      Number.isSafeInteger(row.errorCount) && Number.isSafeInteger(row.proposalCount) &&
      (row.lastActivityAt === null || typeof row.lastActivityAt === "string") &&
      typeof row.recentlyActive === "boolean") &&
    value.events.every((row) => isRecord(row) && Number.isSafeInteger(row.id) &&
      typeof row.clientId === "string" &&
      (row.clientSource === "environment" || row.clientSource === "dashboard") &&
      typeof row.clientName === "string" &&
      (row.userName === null || typeof row.userName === "string") &&
      (row.eventType === "request" || row.eventType === "tool_call") &&
      typeof row.protocolMethod === "string" &&
      (row.toolName === null || typeof row.toolName === "string") &&
      (row.action === null || typeof row.action === "string") &&
      (row.storeId === null || Number.isSafeInteger(row.storeId)) &&
      (row.storeName === null || typeof row.storeName === "string") &&
      ["transport_ok", "transport_error", "success", "rejected", "failed"].includes(String(row.status)) &&
      Number.isSafeInteger(row.durationMs) && typeof row.createdAt === "string");
}

function selectedClient() {
  if (clientFilter.value.startsWith("environment:")) {
    return { clientId: clientFilter.value.slice("environment:".length), clientSource: "environment" };
  }
  if (clientFilter.value.startsWith("dashboard:")) {
    return { clientId: clientFilter.value.slice("dashboard:".length), clientSource: "dashboard" };
  }
  return null;
}

async function loadMetrics() {
  const currentRequest = ++requestSequence;
  loading.value = true;
  error.value = "";
  const params = new URLSearchParams({ from: dateFrom.value, until: dateUntil.value, page: String(page.value) });
  const selected = selectedClient();
  if (selected) {
    params.set("clientId", selected.clientId);
    params.set("clientSource", selected.clientSource);
  }
  try {
    const response = await fetch(`/api/mcp/metrics?${params}`, {
      credentials: "same-origin",
      cache: "no-store"
    });
    const body: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const message = isRecord(body) && typeof body.error === "string"
        ? body.error
        : `No se pudieron cargar las métricas MCP (HTTP ${response.status}).`;
      throw new Error(message);
    }
    if (!isMcpMetricsResponse(body)) {
      throw new Error("El servidor devolvió métricas MCP no válidas.");
    }
    if (currentRequest !== requestSequence) return;
    metrics.value = body;
    if (!selected) clientOptions.value = body.clients;
  } catch (requestError) {
    if (currentRequest !== requestSequence) return;
    error.value = requestError instanceof Error
      ? requestError.message
      : "No se pudieron cargar las métricas MCP.";
  } finally {
    if (currentRequest === requestSequence) loading.value = false;
  }
}

function applyFilters() {
  page.value = 1;
  void loadMetrics();
}

function changePage(nextPage: number) {
  if (!metrics.value || nextPage < 1 || nextPage > metrics.value.pagination.totalPages) return;
  page.value = nextPage;
  void loadMetrics();
}

function formatDate(value: string | null) {
  if (!value) return "Sin actividad";
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? new Date(timestamp).toLocaleString() : value;
}

function statusLabel(status: ActivityStatus) {
  return {
    transport_ok: "Transporte correcto",
    transport_error: "Error de transporte",
    success: "Correcto",
    rejected: "Rechazado",
    failed: "Falló"
  }[status];
}

function barHeight(value: number) {
  return `${value === 0 ? 2 : Math.max(6, Math.round((value / maxDailyCount.value) * 100))}%`;
}

onMounted(() => void loadMetrics());
</script>

<template>
  <section class="back-office-data-card mcp-metrics">
    <header class="mcp-metrics-heading">
      <div>
        <h3>Métricas MCP</h3>
        <p>Actividad autenticada, uso de herramientas y estado de las propuestas externas.</p>
      </div>
      <button type="button" class="back-office-action-secondary" :disabled="loading" @click="loadMetrics">
        {{ loading ? "Actualizando…" : "Actualizar" }}
      </button>
    </header>

    <form class="mcp-metrics-filters" @submit.prevent="applyFilters">
      <label>
        <span>Desde</span>
        <input v-model="dateFrom" type="date" required>
      </label>
      <label>
        <span>Hasta</span>
        <input v-model="dateUntil" type="date" required>
      </label>
      <label>
        <span>Cliente</span>
        <BackOfficeSearchSelect v-model="clientFilter">
          <option value="">Todos los clientes</option>
          <option
            v-for="client in clientOptions"
            :key="`${client.source}:${client.id}`"
            :value="`${client.source}:${client.id}`"
          >
            {{ client.name }} · {{ client.source === "environment" ? "Servidor" : "Back Office" }}
          </option>
        </BackOfficeSearchSelect>
      </label>
      <button type="submit" class="back-office-action-primary" :disabled="loading">Aplicar filtros</button>
    </form>

    <p v-if="error" class="back-office-data-error" role="alert">{{ error }}</p>
    <p v-if="loading && !metrics" class="back-office-data-note" role="status">Cargando métricas MCP…</p>

    <template v-if="metrics">
      <div class="mcp-metrics-summary">
        <article><span>Solicitudes autenticadas</span><strong>{{ metrics.summary.requestCount }}</strong></article>
        <article><span>Llamadas a herramientas</span><strong>{{ metrics.summary.toolCallCount }}</strong></article>
        <article><span>Clientes activos · últimos 5 min</span><strong>{{ metrics.summary.recentlyActiveClientCount }}</strong></article>
        <article><span>Errores o rechazos registrados</span><strong>{{ metrics.summary.errorCount }}</strong></article>
        <article><span>Clientes con actividad en el periodo</span><strong>{{ metrics.summary.clientCount }}</strong></article>
      </div>

      <section class="mcp-metrics-section">
        <div class="mcp-metrics-section-heading">
          <h4>Actividad diaria</h4>
          <span>Solicitudes y herramientas</span>
        </div>
        <div v-if="metrics.daily.length" class="mcp-metrics-chart" role="img" aria-label="Actividad MCP por día">
          <div v-for="day in metrics.daily" :key="day.date" class="mcp-metrics-chart-day">
            <div class="mcp-metrics-chart-bars">
              <i class="request-bar" :style="{ height: barHeight(day.requests) }" :title="`${day.requests} solicitudes`"></i>
              <i class="tool-bar" :style="{ height: barHeight(day.toolCalls) }" :title="`${day.toolCalls} llamadas a herramientas`"></i>
            </div>
            <small>{{ day.date.slice(5) }}</small>
          </div>
        </div>
        <p v-else class="back-office-data-empty">No hay actividad en el periodo seleccionado.</p>
        <div class="mcp-metrics-legend"><span><i class="request-key"></i>Solicitudes</span><span><i class="tool-key"></i>Herramientas</span></div>
      </section>

      <div class="mcp-metrics-grid">
        <section class="mcp-metrics-section">
          <div class="mcp-metrics-section-heading"><h4>Clientes MCP</h4><span>{{ metrics.clients.length }} configurados o con actividad</span></div>
          <div class="mcp-metrics-table-wrap">
            <table class="mcp-metrics-table">
              <thead><tr><th>Cliente</th><th>Estado</th><th>Solicitudes</th><th>Herramientas</th><th>Propuestas</th><th>Última actividad</th></tr></thead>
              <tbody>
                <tr v-for="client in metrics.clients" :key="`${client.source}:${client.id}`">
                  <td><strong>{{ client.name }}</strong><small>{{ client.userName }} · {{ client.source === "environment" ? "Servidor" : "Back Office" }}</small></td>
                  <td><span class="mcp-metrics-state" :class="{ active: client.recentlyActive, inactive: !client.active }">{{ !client.active ? "Inactivo" : client.recentlyActive ? "Activo reciente" : "Sin actividad reciente" }}</span></td>
                  <td>{{ client.requestCount }}</td>
                  <td>{{ client.toolCallCount }}<small v-if="client.errorCount"> · {{ client.errorCount }} errores/rechazos</small></td>
                  <td>{{ client.proposalCount }}</td>
                  <td>{{ formatDate(client.lastActivityAt) }}</td>
                </tr>
                <tr v-if="metrics.clients.length === 0"><td colspan="6" class="back-office-data-empty">No hay clientes MCP configurados.</td></tr>
              </tbody>
            </table>
          </div>
          <p class="back-office-data-note">El transporte MCP es HTTP sin sesión persistente. “Activo reciente” indica actividad autenticada en los últimos cinco minutos; no representa una conexión abierta.</p>
        </section>

        <section class="mcp-metrics-section">
          <div class="mcp-metrics-section-heading"><h4>Herramientas más usadas</h4><span>Periodo filtrado</span></div>
          <ol v-if="metrics.topTools.length" class="mcp-metrics-top-tools">
            <li v-for="tool in metrics.topTools" :key="tool.name"><code>{{ tool.name }}</code><strong>{{ tool.calls }}</strong></li>
          </ol>
          <p v-else class="back-office-data-empty">No se han llamado herramientas en el periodo.</p>
          <div class="mcp-metrics-proposals">
            <h4>Estado de propuestas</h4>
            <div><span>Pendientes</span><strong>{{ metrics.summary.proposals.pending }}</strong></div>
            <div><span>En ejecución</span><strong>{{ metrics.summary.proposals.processing }}</strong></div>
            <div><span>Aprobadas</span><strong>{{ metrics.summary.proposals.approved }}</strong></div>
            <div><span>Rechazadas / fallidas / vencidas</span><strong>{{ metrics.summary.proposals.rejected + metrics.summary.proposals.failed + metrics.summary.proposals.expired }}</strong></div>
          </div>
        </section>
      </div>

      <section class="mcp-metrics-section">
        <div class="mcp-metrics-section-heading">
          <div><h4>Historial de actividad</h4><span>{{ metrics.pagination.total }} eventos</span></div>
          <span v-if="loading" role="status">Actualizando…</span>
        </div>
        <div class="mcp-metrics-table-wrap">
          <table class="mcp-metrics-table">
            <thead><tr><th>Fecha</th><th>Cliente / usuario</th><th>Evento</th><th>Sucursal / acción</th><th>Estado</th><th>Duración</th></tr></thead>
            <tbody>
              <tr v-for="event in metrics.events" :key="event.id">
                <td>{{ formatDate(event.createdAt) }}</td>
                <td><strong>{{ event.clientName }}</strong><small>{{ event.userName || "Usuario no disponible" }}</small></td>
                <td>{{ event.eventType === "tool_call" ? event.toolName : event.protocolMethod }}</td>
                <td>{{ event.storeName || (event.storeId ? `Sucursal ${event.storeId}` : "—") }}<small v-if="event.action">{{ event.action }}</small></td>
                <td><span class="mcp-metrics-state" :class="{ failed: event.status === 'failed' || event.status === 'transport_error', rejected: event.status === 'rejected' }">{{ statusLabel(event.status) }}</span></td>
                <td>{{ event.durationMs }} ms</td>
              </tr>
              <tr v-if="metrics.events.length === 0"><td colspan="6" class="back-office-data-empty">No hay eventos para estos filtros.</td></tr>
            </tbody>
          </table>
        </div>
        <div class="mcp-metrics-pagination">
          <button type="button" class="back-office-action-secondary" :disabled="loading || metrics.pagination.page <= 1" @click="changePage(metrics.pagination.page - 1)">Anterior</button>
          <span>Página {{ metrics.pagination.page }} de {{ Math.max(metrics.pagination.totalPages, 1) }}</span>
          <button type="button" class="back-office-action-secondary" :disabled="loading || metrics.pagination.page >= metrics.pagination.totalPages" @click="changePage(metrics.pagination.page + 1)">Siguiente</button>
        </div>
      </section>

      <p class="back-office-data-note">El historial guarda únicamente identificadores de cliente, herramienta, sucursal, acción propuesta, resultado técnico y duración. No registra tokens ni argumentos/payloads de las solicitudes.</p>
    </template>
  </section>
</template>

<style scoped>
.mcp-metrics {
  display: grid;
  gap: 18px;
}

.mcp-metrics-heading,
.mcp-metrics-section-heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.mcp-metrics-heading h3,
.mcp-metrics-section-heading h4,
.mcp-metrics-proposals h4 {
  margin: 0;
}

.mcp-metrics-heading p {
  margin: 6px 0 0;
  color: var(--muted);
}

.mcp-metrics-filters {
  display: grid;
  grid-template-columns: repeat(3, minmax(150px, 1fr)) auto;
  align-items: end;
  gap: 12px;
  padding: 14px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: #fff;
}

.mcp-metrics-filters label {
  display: grid;
  gap: 5px;
  min-width: 0;
}

.mcp-metrics-filters input,
.mcp-metrics-filters select {
  min-width: 0;
  padding: 8px;
  border: 1px solid var(--line);
  border-radius: 6px;
}

.mcp-metrics-summary {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 10px;
}

.mcp-metrics-summary article {
  display: grid;
  gap: 8px;
  min-width: 0;
  padding: 14px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: #fff;
}

.mcp-metrics-summary span,
.mcp-metrics-section-heading span,
.mcp-metrics-table small {
  color: var(--muted);
  font-size: 12px;
}

.mcp-metrics-summary strong {
  font-size: 24px;
}

.mcp-metrics-section {
  min-width: 0;
  padding: 14px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: #fff;
}

.mcp-metrics-section-heading {
  align-items: center;
  margin-bottom: 12px;
}

.mcp-metrics-section-heading > div {
  display: grid;
  gap: 4px;
}

.mcp-metrics-chart {
  display: flex;
  align-items: stretch;
  gap: 6px;
  min-height: 180px;
  overflow-x: auto;
  padding: 10px 4px 0;
  border-bottom: 1px solid var(--line);
}

.mcp-metrics-chart-day {
  display: grid;
  flex: 1 0 22px;
  grid-template-rows: 1fr auto;
  gap: 5px;
  text-align: center;
}

.mcp-metrics-chart-bars {
  display: flex;
  align-items: end;
  justify-content: center;
  gap: 2px;
  height: 150px;
}

.mcp-metrics-chart-bars i {
  display: block;
  width: 7px;
  min-height: 2px;
  border-radius: 3px 3px 0 0;
}

.request-bar,
.request-key {
  background: #3974c6;
}

.tool-bar,
.tool-key {
  background: #34a17b;
}

.mcp-metrics-chart-day small {
  color: var(--muted);
  font-size: 10px;
}

.mcp-metrics-legend {
  display: flex;
  gap: 16px;
  margin-top: 10px;
  color: var(--muted);
  font-size: 12px;
}

.mcp-metrics-legend span {
  display: flex;
  align-items: center;
  gap: 6px;
}

.mcp-metrics-legend i {
  width: 10px;
  height: 10px;
  border-radius: 2px;
}

.mcp-metrics-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.5fr) minmax(250px, 1fr);
  gap: 12px;
}

.mcp-metrics-table-wrap {
  width: 100%;
  overflow-x: auto;
}

.mcp-metrics-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
  text-align: left;
}

.mcp-metrics-table th,
.mcp-metrics-table td {
  padding: 9px 8px;
  border-bottom: 1px solid var(--line);
  vertical-align: top;
}

.mcp-metrics-table th {
  color: var(--muted);
  font-size: 11px;
  font-weight: 600;
  white-space: nowrap;
}

.mcp-metrics-table td small {
  display: block;
  margin-top: 3px;
}

.mcp-metrics-state {
  display: inline-flex;
  padding: 3px 7px;
  border-radius: 999px;
  background: #e8f1fb;
  color: #285d98;
  font-size: 11px;
  white-space: nowrap;
}

.mcp-metrics-state.active,
.mcp-metrics-state.success {
  background: #e5f4ed;
  color: #246746;
}

.mcp-metrics-state.inactive,
.mcp-metrics-state.failed {
  background: #fce9e7;
  color: #a23d32;
}

.mcp-metrics-state.rejected {
  background: #fff2d6;
  color: #815e15;
}

.mcp-metrics-top-tools {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.mcp-metrics-top-tools li,
.mcp-metrics-proposals > div {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 0;
  border-bottom: 1px solid var(--line);
}

.mcp-metrics-top-tools code {
  overflow-wrap: anywhere;
}

.mcp-metrics-proposals {
  display: grid;
  gap: 2px;
  margin-top: 20px;
}

.mcp-metrics-pagination {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 12px;
}

.mcp-metrics-pagination span {
  color: var(--muted);
  font-size: 12px;
}

@media (max-width: 760px) {
  .mcp-metrics-filters,
  .mcp-metrics-grid {
    grid-template-columns: 1fr;
  }

  .mcp-metrics-heading {
    align-items: flex-start;
  }
}
</style>
