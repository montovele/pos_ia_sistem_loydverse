<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import BackOfficeSearchSelect from "./BackOfficeSearchSelect.vue";

const props = defineProps<{ isAdmin: boolean }>();

type ProposalStatus = "pending" | "processing" | "approved" | "rejected" | "failed" | "expired";
type McpPermission =
  | "process_sales"
  | "save_open_tickets"
  | "refund_sales"
  | "view_reports"
  | "manage_catalog"
  | "manage_inventory"
  | "manage_customers"
  | "import_customers"
  | "delete_customers"
  | "manage_discounts"
  | "manage_employees"
  | "manage_recipes"
  | "manage_order_types"
  | "manage_printers"
  | "manage_system_settings";

interface McpProposal {
  id: string;
  clientId: string;
  createdByName: string | null;
  storeId: number;
  action: string;
  payload: unknown;
  status: ProposalStatus;
  createdAt: string;
  expiresAt: string;
  reviewedAt: string | null;
  result: unknown;
  error: string | null;
  canApprove: boolean;
}

interface McpUser {
  id: number;
  name: string;
  username: string;
  role: string;
  stores: Array<{ id: number; name: string }>;
  permissions: McpPermission[];
}

interface McpClient {
  id: string;
  name: string;
  source: "environment" | "dashboard";
  userId: number;
  userName: string;
  storeIds: number[];
  storeNames: string[];
  permissions: McpPermission[];
  active: boolean;
  createdAt: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

interface McpConfig {
  endpointPath: string;
  transport: string;
  authentication: string;
  permissions: Array<{ id: McpPermission; label: string }>;
  users: McpUser[];
  clients: McpClient[];
}

const proposals = ref<McpProposal[]>([]);
const loading = ref(false);
const activeProposalId = ref<string | null>(null);
const error = ref("");
const config = ref<McpConfig | null>(null);
const configLoading = ref(false);
const configError = ref("");
const copyNotice = ref("");
const createLoading = ref(false);
const revokeClientId = ref<string | null>(null);
const clientName = ref("");
const clientUserId = ref<number | null>(null);
const clientStoreIds = ref<number[]>([]);
const clientPermissions = ref<McpPermission[]>([]);
const issuedCredential = ref<{ clientId: string; clientName: string; token: string } | null>(null);
const endpointUrl = computed(() => config.value
  ? new URL(config.value.endpointPath, window.location.origin).toString()
  : "");
const selectedUser = computed(() =>
  config.value?.users.find((user) => user.id === clientUserId.value) || null
);
const canCreateClient = computed(() =>
  clientName.value.trim().length > 0 &&
  Boolean(selectedUser.value) &&
  clientStoreIds.value.length > 0 &&
  clientPermissions.value.length > 0 &&
  !createLoading.value
);

async function copyValue(label: string, value: string) {
  try {
    await navigator.clipboard.writeText(value);
    copyNotice.value = `${label} copiado.`;
  } catch {
    copyNotice.value = `No se pudo copiar ${label.toLowerCase()}; selecciónalo y cópialo manualmente.`;
  }
}

function messageFrom(response: Response, body: unknown) {
  if (typeof body === "object" && body !== null && "error" in body) {
    return String((body as { error: unknown }).error);
  }
  return `La solicitud falló (HTTP ${response.status}).`;
}

async function loadProposals() {
  loading.value = true;
  error.value = "";
  try {
    const response = await fetch("/api/mcp/proposals", { credentials: "same-origin" });
    const body = await response.json() as { proposals?: McpProposal[] } | unknown;
    if (!response.ok) throw new Error(messageFrom(response, body));
    if (!body || typeof body !== "object" || !Array.isArray((body as { proposals?: unknown }).proposals)) {
      throw new Error("El servidor devolvió una lista de propuestas no válida.");
    }
    proposals.value = (body as { proposals: McpProposal[] }).proposals;
  } catch (requestError) {
    error.value = requestError instanceof Error ? requestError.message : "No se pudieron cargar las propuestas MCP.";
  } finally {
    loading.value = false;
  }
}

async function loadConfig() {
  configLoading.value = true;
  configError.value = "";
  try {
    const response = await fetch("/api/mcp/config", { credentials: "same-origin" });
    const body = await response.json() as unknown;
    if (!response.ok) throw new Error(messageFrom(response, body));
    if (!body || typeof body !== "object" ||
      !Array.isArray((body as { users?: unknown }).users) ||
      !Array.isArray((body as { clients?: unknown }).clients) ||
      !Array.isArray((body as { permissions?: unknown }).permissions) ||
      typeof (body as { endpointPath?: unknown }).endpointPath !== "string") {
      throw new Error("El servidor devolvió una configuración MCP no válida.");
    }
    config.value = body as McpConfig;
  } catch (requestError) {
    configError.value = requestError instanceof Error
      ? requestError.message
      : "No se pudo cargar la configuración MCP.";
  } finally {
    configLoading.value = false;
  }
}

function resetClientGrants() {
  clientStoreIds.value = [];
  clientPermissions.value = [];
}

async function createClient() {
  if (!canCreateClient.value) return;
  if (!window.confirm("Se generará una credencial MCP. El token solo se mostrará una vez y deberá guardarse en el cliente que se conectará.")) return;
  createLoading.value = true;
  configError.value = "";
  try {
    const response = await fetch("/api/mcp/clients", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: clientName.value.trim(),
        userId: clientUserId.value,
        storeIds: clientStoreIds.value,
        permissions: clientPermissions.value
      })
    });
    const body = await response.json() as unknown;
    if (!response.ok) throw new Error(messageFrom(response, body));
    if (!body || typeof body !== "object") {
      throw new Error("El servidor no devolvió los datos de conexión esperados.");
    }
    const responseData = body as Record<string, unknown>;
    const clientData = responseData.client;
    if (typeof responseData.token !== "string" ||
      !clientData || typeof clientData !== "object" ||
      !("id" in clientData) || typeof clientData.id !== "string" ||
      !("name" in clientData) || typeof clientData.name !== "string") {
      throw new Error("El servidor no devolvió los datos de conexión esperados.");
    }
    issuedCredential.value = {
      clientId: clientData.id,
      clientName: clientData.name,
      token: responseData.token
    };
    clientName.value = "";
    resetClientGrants();
    await loadConfig();
  } catch (requestError) {
    configError.value = requestError instanceof Error
      ? requestError.message
      : "No se pudo crear el cliente MCP.";
  } finally {
    createLoading.value = false;
  }
}

async function revokeClient(client: McpClient) {
  if (client.source !== "dashboard" || !client.active) return;
  if (!window.confirm(`¿Revocar el acceso MCP de “${client.name}”? Los clientes que usan esta credencial dejarán de conectarse.`)) return;
  revokeClientId.value = client.id;
  configError.value = "";
  try {
    const response = await fetch(`/api/mcp/clients/${encodeURIComponent(client.id)}`, {
      method: "DELETE",
      credentials: "same-origin"
    });
    const body = await response.json() as unknown;
    if (!response.ok) throw new Error(messageFrom(response, body));
    if (issuedCredential.value?.clientId === client.id) issuedCredential.value = null;
    await loadConfig();
  } catch (requestError) {
    configError.value = requestError instanceof Error
      ? requestError.message
      : "No se pudo revocar el cliente MCP.";
  } finally {
    revokeClientId.value = null;
  }
}

async function reviewProposal(proposal: McpProposal, decision: "approve" | "reject") {
  const prompt = decision === "approve"
    ? `¿Aprobar y ejecutar ${actionLabel(proposal.action)}? Revisa el contenido antes de continuar.`
    : `¿Rechazar ${actionLabel(proposal.action)}?`;
  if (!window.confirm(prompt)) return;
  activeProposalId.value = proposal.id;
  error.value = "";
  try {
    const response = await fetch(`/api/mcp/proposals/${encodeURIComponent(proposal.id)}/${decision}`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: "{}"
    });
    const body = await response.json() as unknown;
    if (!response.ok) throw new Error(messageFrom(response, body));
    await loadProposals();
  } catch (requestError) {
    error.value = requestError instanceof Error ? requestError.message : "No se pudo completar la revisión.";
  } finally {
    activeProposalId.value = null;
  }
}

function actionLabel(action: string) {
  const labels: Record<string, string> = {
    "sale.create": "registrar venta",
    "sale.refund": "reembolsar venta",
    "shift.open": "abrir turno",
    "shift.close": "cerrar turno",
    "shift.cash_movement": "registrar movimiento de caja",
    "inventory.adjust": "ajustar inventario",
    "catalog.product.create": "crear artículo",
    "catalog.product.update": "editar artículo"
  };
  return labels[action] || action;
}

function statusLabel(status: ProposalStatus) {
  return {
    pending: "Pendiente",
    processing: "En ejecución",
    approved: "Aprobada",
    rejected: "Rechazada",
    failed: "Falló",
    expired: "Vencida"
  }[status];
}

function formatDate(value: string) {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? new Date(timestamp).toLocaleString() : value;
}

onMounted(() => void loadProposals());
onMounted(() => {
  if (props.isAdmin) void loadConfig();
});
</script>

<template>
  <section class="back-office-data-card mcp-approvals">
    <h3>Aprobaciones de acciones MCP</h3>
    <p class="back-office-data-note">
      Las solicitudes externas solo quedan como propuestas. Revisa cada sucursal y cada campo; aprobar ejecuta la acción en el POS con tus permisos.
    </p>
    <p v-if="error" class="back-office-data-error" role="alert">{{ error }}</p>
    <div class="back-office-actions">
      <button type="button" class="back-office-action-secondary" :disabled="loading" @click="loadProposals">
        {{ loading ? "Actualizando…" : "Actualizar propuestas" }}
      </button>
    </div>
    <p v-if="loading && proposals.length === 0" class="back-office-data-note">Cargando propuestas…</p>

    <section v-if="isAdmin" class="mcp-connection">
      <div class="mcp-section-heading">
        <div>
          <h4>Conexión y credenciales MCP</h4>
          <p>Configura el cliente externo, el endpoint, las sucursales y los permisos autorizados.</p>
        </div>
        <button type="button" class="back-office-action-secondary" :disabled="configLoading" @click="loadConfig">
          {{ configLoading ? "Actualizando…" : "Actualizar configuración" }}
        </button>
      </div>
      <p v-if="configError" class="back-office-data-error" role="alert">{{ configError }}</p>
      <p v-if="configLoading && !config" class="back-office-data-note" role="status">Cargando configuración de conexión…</p>
      <template v-if="config">
        <div class="mcp-connection-grid">
          <div><span>Transporte</span><strong>{{ config.transport }}</strong></div>
          <div><span>Autenticación</span><strong>{{ config.authentication }}</strong></div>
          <div class="mcp-endpoint">
            <span>Endpoint</span>
            <code>{{ endpointUrl }}</code>
            <button type="button" class="back-office-action-secondary" @click="copyValue('Endpoint', endpointUrl)">Copiar endpoint</button>
          </div>
        </div>
        <p v-if="copyNotice" class="back-office-data-note" role="status" aria-live="polite">{{ copyNotice }}</p>
        <div class="mcp-connection-instructions">
          <strong>Datos para configurar el cliente</strong>
          <p>Usa esta URL, el transporte Streamable HTTP y envía el token como encabezado de autorización:</p>
          <pre>Authorization: Bearer &lt;token generado aquí&gt;</pre>
          <small>Herramientas disponibles: get_sales_summary, get_inventory_status, list_products y propose_action. Las acciones de escritura siempre esperan aprobación en Back Office.</small>
        </div>
        <p class="mcp-security-note">Para clientes externos, publica esta ruta mediante un proxy HTTPS que reenvíe únicamente <code>/mcp</code> a este servidor. No expongas directamente el puerto Express ni el resto de la API.</p>

        <div v-if="issuedCredential" class="mcp-issued-credential" role="status">
          <h5>Token de “{{ issuedCredential.clientName }}” — se muestra una sola vez</h5>
          <p>Guárdalo ahora en el cliente MCP. No se conserva en texto legible ni se puede volver a consultar.</p>
          <label>
            <span>Token bearer</span>
            <input :value="issuedCredential.token" type="text" readonly autocomplete="off" spellcheck="false">
          </label>
          <pre>Authorization: Bearer {{ issuedCredential.token }}</pre>
          <div class="back-office-actions">
            <button type="button" class="back-office-action-secondary" @click="copyValue('Token', issuedCredential.token)">Copiar token</button>
            <button type="button" class="back-office-action-secondary" @click="copyValue('Encabezado', `Authorization: Bearer ${issuedCredential.token}`)">Copiar encabezado</button>
          </div>
          <button type="button" class="back-office-action-secondary" @click="issuedCredential = null">Ya guardé el token</button>
        </div>

        <details class="mcp-create-form">
          <summary>Crear credencial para un cliente MCP</summary>
          <p class="back-office-data-note">El cliente hereda el acceso del usuario seleccionado y además queda limitado a las sucursales y permisos elegidos. Empieza con el mínimo acceso necesario.</p>
          <label>
            <span>Nombre de la conexión</span>
            <input v-model="clientName" type="text" maxlength="80" autocomplete="off" placeholder="Ej. Agente de reportes">
          </label>
          <label>
            <span>Usuario de servicio</span>
            <BackOfficeSearchSelect v-model.number="clientUserId" @change="resetClientGrants">
              <option :value="null" disabled>Selecciona un usuario activo</option>
              <option v-for="user in config.users" :key="user.id" :value="user.id">{{ user.name }} · {{ user.username }} ({{ user.role }})</option>
            </BackOfficeSearchSelect>
          </label>
          <fieldset v-if="selectedUser" class="mcp-grant-fieldset">
            <legend>Sucursales autorizadas</legend>
            <label v-for="store in selectedUser.stores" :key="store.id" class="mcp-checkbox">
              <input v-model="clientStoreIds" type="checkbox" :value="store.id">
              <span>{{ store.name }}</span>
            </label>
            <p v-if="!selectedUser.stores.length" class="back-office-data-note">Este usuario no tiene sucursales activas asignadas.</p>
          </fieldset>
          <fieldset v-if="selectedUser" class="mcp-grant-fieldset">
            <legend>Permisos del cliente MCP</legend>
            <label v-for="permission in config.permissions" :key="permission.id" class="mcp-checkbox">
              <input
                v-model="clientPermissions"
                type="checkbox"
                :value="permission.id"
                :disabled="!selectedUser.permissions.includes(permission.id)"
              >
              <span>{{ permission.label }}<small v-if="!selectedUser.permissions.includes(permission.id)"> · el usuario no tiene este permiso</small></span>
            </label>
          </fieldset>
          <button type="button" class="back-office-action-primary" :disabled="!canCreateClient" @click="createClient">
            {{ createLoading ? "Creando credencial…" : "Crear credencial y mostrar token" }}
          </button>
        </details>

        <div class="mcp-client-list">
          <h5>Clientes configurados</h5>
          <article v-for="client in config.clients" :key="`${client.source}:${client.id}`" class="mcp-client">
            <div class="mcp-client-heading">
              <div>
                <strong>{{ client.name }}</strong>
                <span>{{ client.source === "environment" ? "Configuración del servidor" : "Administrado desde Back Office" }} · {{ client.active ? "Activo" : "Inactivo / revocado" }}</span>
              </div>
              <button
                v-if="client.source === 'dashboard' && client.active"
                type="button"
                class="back-office-row-action danger"
                :disabled="revokeClientId !== null"
                @click="revokeClient(client)"
              >
                {{ revokeClientId === client.id ? "Revocando…" : "Revocar acceso" }}
              </button>
            </div>
            <p><b>ID:</b> {{ client.id }} · <b>Usuario:</b> {{ client.userName }}</p>
            <p><b>Sucursales:</b> {{ client.storeNames.join(", ") || "Ninguna" }}</p>
            <p><b>Permisos:</b> {{ client.permissions.map(permission => config.permissions.find(item => item.id === permission)?.label || permission).join(", ") }}</p>
            <p v-if="client.createdAt"><b>Creado:</b> {{ formatDate(client.createdAt) }}<span v-if="client.lastUsedAt"> · <b>Último uso:</b> {{ formatDate(client.lastUsedAt) }}</span></p>
            <p v-if="client.source === 'environment'" class="back-office-data-note">El token se administra en POS_MCP_CLIENTS del servidor y no se muestra en el navegador.</p>
            <p v-else-if="client.revokedAt" class="back-office-data-note">Revocado: {{ formatDate(client.revokedAt) }}</p>
          </article>
          <p v-if="!config.clients.length" class="back-office-data-empty">No hay clientes MCP configurados. Crea una credencial para habilitar una conexión externa.</p>
        </div>
      </template>
    </section>

    <article v-for="proposal in proposals" :key="proposal.id" class="mcp-proposal">
      <header>
        <div>
          <strong>{{ actionLabel(proposal.action) }}</strong>
          <span>{{ statusLabel(proposal.status) }} · Sucursal {{ proposal.storeId }}</span>
        </div>
        <small>{{ formatDate(proposal.createdAt) }}</small>
      </header>
      <p class="back-office-data-note">
        Solicitó {{ proposal.createdByName || "usuario inactivo" }} mediante cliente {{ proposal.clientId }}.
        Vence: {{ formatDate(proposal.expiresAt) }}
      </p>
      <details>
        <summary>Revisar contenido de la propuesta</summary>
        <pre>{{ JSON.stringify(proposal.payload, null, 2) }}</pre>
      </details>
      <p v-if="proposal.error" class="back-office-data-error" role="alert">{{ proposal.error }}</p>
      <p v-if="proposal.status === 'processing'" class="back-office-data-error" role="alert">
        El estado de ejecución aún no está confirmado. Verifica los registros operativos antes de crear otra propuesta equivalente.
      </p>
      <p v-if="proposal.result" class="back-office-data-note">Resultado: {{ JSON.stringify(proposal.result) }}</p>
      <div v-if="proposal.status === 'pending'" class="back-office-actions">
        <button
          v-if="proposal.canApprove"
          type="button"
          class="back-office-action-primary"
          :disabled="activeProposalId !== null"
          @click="reviewProposal(proposal, 'approve')"
        >
          {{ activeProposalId === proposal.id ? "Procesando…" : "Aprobar y ejecutar" }}
        </button>
        <span v-else class="back-office-data-note">No tienes permiso para aprobar esta acción.</span>
        <button
          type="button"
          class="back-office-action-secondary"
          :disabled="activeProposalId !== null"
          @click="reviewProposal(proposal, 'reject')"
        >
          Rechazar
        </button>
      </div>
    </article>
    <p v-if="!loading && proposals.length === 0" class="back-office-data-empty">No hay propuestas MCP para esta sucursal.</p>
  </section>
</template>

<style scoped>
.mcp-connection {
  display: grid;
  gap: 16px;
  margin: 20px 0 24px;
  padding-top: 18px;
  border-top: 1px solid var(--line);
}

.mcp-section-heading,
.mcp-client-heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.mcp-section-heading h4,
.mcp-client-list h5,
.mcp-issued-credential h5 {
  margin: 0;
}

.mcp-section-heading p,
.mcp-connection-instructions p,
.mcp-client p,
.mcp-issued-credential p {
  margin: 6px 0 0;
}

.mcp-connection-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.mcp-connection-grid > div,
.mcp-connection-instructions,
.mcp-create-form,
.mcp-issued-credential,
.mcp-client {
  min-width: 0;
  padding: 14px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: #fff;
}

.mcp-connection-grid > div {
  display: grid;
  gap: 6px;
}

.mcp-connection-grid span,
.mcp-client-heading span {
  color: var(--muted);
  font-size: 12px;
}

.mcp-endpoint {
  grid-column: 1 / -1;
}

.mcp-endpoint code {
  overflow-wrap: anywhere;
}

.mcp-connection-instructions pre,
.mcp-issued-credential pre {
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

.mcp-security-note {
  margin: 0;
  padding: 10px 12px;
  border-left: 3px solid #b98519;
  background: #fffaf0;
  font-size: 13px;
}

.mcp-create-form > summary {
  cursor: pointer;
  font-weight: 600;
}

.mcp-create-form > label,
.mcp-issued-credential > label {
  display: grid;
  gap: 6px;
  margin-top: 12px;
}

.mcp-create-form input[type="text"],
.mcp-create-form select,
.mcp-issued-credential input {
  width: 100%;
  min-width: 0;
  padding: 9px;
  border: 1px solid var(--line);
  border-radius: 6px;
}

.mcp-grant-fieldset {
  display: grid;
  gap: 8px;
  margin: 14px 0;
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: 6px;
}

.mcp-checkbox {
  display: flex;
  align-items: flex-start;
  gap: 8px;
}

.mcp-checkbox input {
  margin-top: 3px;
}

.mcp-checkbox small {
  color: var(--muted);
}

.mcp-issued-credential {
  border-color: #b98519;
  background: #fffaf0;
}

.mcp-client-list {
  display: grid;
  gap: 10px;
}

.mcp-client-heading > div {
  display: grid;
  gap: 4px;
}

.mcp-client p {
  overflow-wrap: anywhere;
  font-size: 13px;
}

.mcp-proposal {
  display: grid;
  gap: 12px;
  margin-top: 14px;
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: 8px;
}

.mcp-proposal > header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.mcp-proposal > header div {
  display: grid;
  gap: 4px;
}

.mcp-proposal > header span,
.mcp-proposal > header small {
  color: var(--muted);
}

.mcp-proposal pre {
  max-height: 360px;
  overflow: auto;
  padding: 12px;
  border-radius: 6px;
  background: #f5f6f5;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.mcp-proposal summary {
  cursor: pointer;
  font-weight: 600;
}

@media (max-width: 640px) {
  .mcp-connection-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .mcp-endpoint {
    grid-column: auto;
  }

  .mcp-section-heading,
  .mcp-client-heading {
    flex-direction: column;
  }
}
</style>
