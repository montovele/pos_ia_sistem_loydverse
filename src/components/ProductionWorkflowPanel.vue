<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";

type WorkflowMode = "background" | "visual";
type WorkflowPlan = {
  id: string;
  expiresAt: string;
  sourceStore: { id: number; name: string };
  destinationStore: { id: number; name: string };
  batchProduct: { name: string; unitCode: string };
  finishedProduct: { name: string; unitCode: string };
  recipe: { id: number; productName: string; ingredientQuantity: number; ingredientUnitCode: string };
  transferQuantity: number;
  sampleQuantity: number;
  pilotQuantity: number;
  sourceStock: number;
  destinationBatchStock: number;
  destinationFinishedStock: number;
  transferReference: string;
};
type WorkflowEvent = {
  sequence: number;
  stepId: string;
  status: "running" | "completed" | "failed" | "cancelled";
  title: string;
  view: string;
  message: string;
  details: {
    fields?: Record<string, string | number>;
    action?: string;
    verification?: string;
  };
  createdAt: string;
  hasScreenshot: boolean;
};
type WorkflowRun = {
  id: string;
  mode: WorkflowMode;
  status: "planned" | "running" | "completed" | "failed" | "needs_review" | "reviewed";
  plan: WorkflowPlan;
  result: {
    transferId: number;
    sampleOperationId: number;
    pilotOperationId: number;
    totalProduced: number;
    totalBatchConsumed: number;
    sourceBatchStock: number;
    destinationBatchStock: number;
    destinationFinishedStock: number;
    qualityInspection: string;
  } | null;
  error: string;
  events: WorkflowEvent[];
  latestScreenshot: { sequence: number; stepId: string; updatedAt: string } | null;
};
type CdpStatus = {
  connected: boolean;
  targetOrigin: string;
  error?: string;
};

const mode = ref<WorkflowMode>("background");
const cdpStatus = ref<CdpStatus | null>(null);
const cdpLoading = ref(false);
const plan = ref<WorkflowPlan | null>(null);
const run = ref<WorkflowRun | null>(null);
const history = ref<WorkflowRun[]>([]);
const error = ref("");
const planning = ref(false);
const executing = ref(false);
const screenshot = ref("");
const screenshotTitle = ref("");
const loadedScreenshotSequence = ref(0);
let pollTimer: number | null = null;
let pollInFlight = false;

const isRunning = computed(() => run.value?.status === "running");
const canCreatePlan = computed(() => Boolean(cdpStatus.value?.connected) && !planning.value && !isRunning.value);
const terminalStatus = computed(() =>
  run.value?.status === "completed" ||
  run.value?.status === "failed" ||
  run.value?.status === "needs_review" ||
  run.value?.status === "reviewed"
);

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    credentials: "include",
    cache: "no-store",
    headers: init?.body
      ? { "Content-Type": "application/json", ...init.headers }
      : init?.headers
  });
  const payload = await response.json().catch(() => ({})) as { error?: string };
  if (!response.ok) {
    throw new Error(payload.error || `La solicitud falló (HTTP ${response.status}).`);
  }
  return payload as T;
}

async function checkConnection() {
  cdpLoading.value = true;
  error.value = "";
  try {
    cdpStatus.value = await requestJson<CdpStatus>("/api/production-workflows/cdp");
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : "No se pudo consultar el navegador local.";
  } finally {
    cdpLoading.value = false;
  }
}

async function loadHistory() {
  try {
    const response = await requestJson<{ runs: WorkflowRun[] }>("/api/production-workflows/runs");
    history.value = response.runs;
    const latest = response.runs[0];
    if (!latest) return;
    run.value = latest;
    plan.value = latest.plan;
    if (latest.latestScreenshot) {
      await loadScreenshot(latest.latestScreenshot.sequence, latest.latestScreenshot.stepId);
    }
    if (latest.status === "running") startPolling();
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : "No se pudo cargar el historial del motor.";
  }
}

async function selectRun(runId: string) {
  error.value = "";
  try {
    const selected = await requestJson<WorkflowRun>(`/api/production-workflows/runs/${encodeURIComponent(runId)}`);
    run.value = selected;
    plan.value = selected.plan;
    screenshot.value = "";
    loadedScreenshotSequence.value = 0;
    if (selected.latestScreenshot) {
      await loadScreenshot(selected.latestScreenshot.sequence, selected.latestScreenshot.stepId);
    }
    if (selected.status === "running") startPolling();
    else stopPolling();
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : "No se pudo abrir esta ejecución.";
  }
}

async function createPlan() {
  planning.value = true;
  plan.value = null;
  run.value = null;
  error.value = "";
  screenshot.value = "";
  loadedScreenshotSequence.value = 0;
  stopPolling();
  try {
    const prepared = await requestJson<WorkflowRun>("/api/production-workflows/plan", {
      method: "POST",
      body: JSON.stringify({ mode: mode.value })
    });
    run.value = prepared;
    plan.value = prepared.plan;
    history.value = [prepared, ...history.value.filter((entry) => entry.id !== prepared.id)].slice(0, 10);
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : "No se pudo preparar el preflight.";
  } finally {
    planning.value = false;
  }
}

async function executePlan() {
  if (!run.value || run.value.status !== "planned") return;
  executing.value = true;
  error.value = "";
  try {
    const started = await requestJson<WorkflowRun>(`/api/production-workflows/runs/${encodeURIComponent(run.value.id)}/execute`, {
      method: "POST",
      body: JSON.stringify({ confirmed: true })
    });
    run.value = started;
    history.value = [started, ...history.value.filter((entry) => entry.id !== started.id)].slice(0, 10);
    startPolling();
    void refreshRun();
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : "No se pudo iniciar el flujo.";
  } finally {
    executing.value = false;
  }
}

async function refreshRun() {
  if (!run.value || pollInFlight) return;
  pollInFlight = true;
  try {
    const updated = await requestJson<WorkflowRun>(`/api/production-workflows/runs/${encodeURIComponent(run.value.id)}`);
    run.value = updated;
    history.value = history.value.map((entry) => entry.id === updated.id ? updated : entry);
    const latest = updated.latestScreenshot;
    if (latest && latest.sequence !== loadedScreenshotSequence.value) {
      await loadScreenshot(latest.sequence, latest.stepId);
    }
    if (terminalStatus.value) stopPolling();
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : "No se pudo actualizar el progreso.";
    stopPolling();
  } finally {
    pollInFlight = false;
  }
}

async function loadScreenshot(sequence: number, title: string) {
  if (!run.value) return;
  try {
    const captured = await requestJson<{ dataUrl: string }>(
      `/api/production-workflows/runs/${encodeURIComponent(run.value.id)}/screenshots/${sequence}`
    );
    screenshot.value = captured.dataUrl;
    screenshotTitle.value = title;
    loadedScreenshotSequence.value = sequence;
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : "La captura visual ya no está disponible.";
  }
}

function startPolling() {
  stopPolling();
  pollTimer = window.setInterval(() => void refreshRun(), 1200);
}

function stopPolling() {
  if (pollTimer !== null) window.clearInterval(pollTimer);
  pollTimer = null;
}

async function cancelRun() {
  if (!run.value || run.value.status !== "running") return;
  error.value = "";
  try {
    await requestJson(`/api/production-workflows/runs/${encodeURIComponent(run.value.id)}/cancel`, {
      method: "POST",
      body: JSON.stringify({})
    });
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : "No se pudo solicitar la cancelación.";
  }
}

async function acknowledgeReview() {
  if (!run.value || run.value.status !== "needs_review") return;
  error.value = "";
  try {
    const reviewed = await requestJson<WorkflowRun>(`/api/production-workflows/runs/${encodeURIComponent(run.value.id)}/review`, {
      method: "POST",
      body: JSON.stringify({ reviewed: true })
    });
    run.value = reviewed;
    history.value = history.value.map((entry) => entry.id === reviewed.id ? reviewed : entry);
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : "No se pudo cerrar la revisión.";
  }
}

function formatTime(value: string) {
  return new Date(value).toLocaleString("es-MX");
}

function statusLabel(status: WorkflowRun["status"]) {
  return ({
    planned: "Plan listo",
    running: "En ejecución",
    completed: "Completado",
    failed: "Detenido",
    needs_review: "Requiere revisión",
    reviewed: "Revisión cerrada"
  } as Record<WorkflowRun["status"], string>)[status];
}

onMounted(() => {
  void checkConnection();
  void loadHistory();
});
onBeforeUnmount(stopPolling);
</script>

<template>
  <div class="production-workflow">
    <header class="production-workflow-header">
      <div>
        <p class="production-workflow-eyebrow">PILOTO DOCUMENTADO · BOLILLO</p>
        <h2>Motor de producción</h2>
        <p>Flujo determinista del piloto documentado; no usa un LLM para elegir recetas o cantidades.</p>
      </div>
      <span class="workflow-connection" :class="{ connected: cdpStatus?.connected, checking: cdpLoading }">
        <i></i>{{ cdpLoading ? "Comprobando navegador" : cdpStatus?.connected ? "Pandemana conectada" : "Navegador desconectado" }}
      </span>
    </header>

    <section class="workflow-card workflow-bridge-card">
      <div class="workflow-card-heading">
        <div><h3>Puente local al navegador</h3><p>El navegador CDP debe estar en este equipo y tener una sesión iniciada manualmente.</p></div>
        <button type="button" class="workflow-secondary-button" :disabled="cdpLoading" @click="checkConnection">
          {{ cdpLoading ? "Comprobando…" : "Comprobar conexión" }}
        </button>
      </div>
      <p v-if="cdpStatus?.connected" class="workflow-success" role="status">
        Conectado a {{ cdpStatus.targetOrigin }}. El servidor no recibe ni guarda cookies ni contraseñas.
      </p>
      <div v-else class="workflow-setup">
        <p>{{ cdpStatus?.error || "No se encontró un navegador local conectado." }}</p>
        <ol>
          <li>Cierra únicamente la instancia de Chrome que dedicarás al motor y conserva abierta tu sesión normal.</li>
          <li>Abre PowerShell y ejecuta el comando; inicia sesión manualmente en la ventana nueva:</li>
        </ol>
        <code>$chrome = "$env:ProgramFiles\Google\Chrome\Application\chrome.exe"; if (!(Test-Path $chrome)) { $chrome = "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe" }; &amp; $chrome --remote-debugging-port=9222 --user-data-dir="$env:LOCALAPPDATA\LloydversePandemanaCDP" "https://pandemana.ssaxxon.com"</code>
        <small>Se usa un perfil separado. No se copian cookies; no expongas el puerto 9222 fuera de localhost.</small>
      </div>
    </section>

    <section class="workflow-card">
      <div class="workflow-card-heading">
        <div><h3>1 · Elige el modo</h3><p>Ambos modos actúan sobre la sesión CDP autenticada y el mismo POS remoto.</p></div>
      </div>
      <div class="workflow-mode-options">
        <label :class="{ selected: mode === 'background' }">
          <input v-model="mode" type="radio" value="background" :disabled="planning || isRunning">
          <span><b>Segundo plano</b><small>Ejecuta las API del POS desde el contexto autenticado y registra cada verificación.</small></span>
        </label>
        <label :class="{ selected: mode === 'visual' }">
          <input v-model="mode" type="radio" value="visual" :disabled="planning || isRunning">
          <span><b>Visual Playwright</b><small>Recorre y captura las vistas de traspasos y producciones; aplica cambios por las API autenticadas en esa misma sesión.</small></span>
        </label>
      </div>
      <button class="workflow-primary-button" type="button" :disabled="!canCreatePlan" @click="createPlan">
        {{ planning ? "Validando stock y receta…" : "Preparar preflight y plan" }}
      </button>
    </section>

    <section v-if="history.length" class="workflow-card">
      <div class="workflow-card-heading"><div><h3>Ejecuciones recientes</h3><p>El registro de progreso se conserva localmente.</p></div></div>
      <div class="workflow-history-list">
        <button v-for="entry in history" :key="entry.id" type="button" :class="{ selected: run?.id === entry.id }" @click="selectRun(entry.id)">
          <span><b>{{ formatTime(entry.createdAt) }}</b><small>{{ entry.mode === "visual" ? "Visual Playwright" : "Segundo plano" }} · {{ entry.id.slice(0, 8) }}</small></span>
          <span class="workflow-run-status" :class="`status-${entry.status}`">{{ statusLabel(entry.status) }}</span>
        </button>
      </div>
    </section>

    <section v-if="plan && run" class="workflow-card workflow-plan">
      <div class="workflow-card-heading">
        <div><h3>2 · Revisa el plan completo</h3><p>El preflight expira {{ formatTime(plan.expiresAt) }}. Todavía no se ha escrito nada en Pandemana.</p></div>
        <span class="workflow-run-status" :class="`status-${run.status}`">{{ statusLabel(run.status) }}</span>
      </div>
      <div class="workflow-plan-grid">
        <article><span>Traspaso</span><b>{{ plan.sourceStore.name }} → {{ plan.destinationStore.name }}</b><small>{{ plan.transferQuantity }} kg de {{ plan.batchProduct.name }} · stock origen: {{ plan.sourceStock }} kg</small></article>
        <article><span>Receta validada</span><b>{{ plan.finishedProduct.name }} · {{ plan.recipe.ingredientQuantity }} {{ plan.recipe.ingredientUnitCode }} por pieza</b><small>Receta #{{ plan.recipe.id }} · sin fabricar batch</small></article>
        <article><span>Muestra de calidad</span><b>{{ plan.sampleQuantity }} {{ plan.finishedProduct.name }}</b><small>Consumo esperado: {{ plan.sampleQuantity * plan.recipe.ingredientQuantity }} kg de batch</small></article>
        <article><span>Producción piloto</span><b>{{ plan.pilotQuantity }} {{ plan.finishedProduct.name }}</b><small>Consumo esperado: {{ plan.pilotQuantity * plan.recipe.ingredientQuantity }} kg de batch</small></article>
        <article><span>Balance destino</span><b>{{ plan.destinationBatchStock }} kg de batch → {{ plan.destinationBatchStock }} kg</b><small>{{ plan.destinationFinishedStock }} Bolillos → {{ plan.destinationFinishedStock + plan.sampleQuantity + plan.pilotQuantity }}</small></article>
        <article><span>Referencia idempotente</span><b>{{ plan.transferReference }}</b><small>El motor no reenvía automáticamente operaciones de resultado incierto.</small></article>
      </div>
      <p class="workflow-warning"><b>Inspección física pendiente.</b> El POS no certifica sabor, textura ni apariencia. El flujo no continuará si cambia la receta o falta stock.</p>
      <button
        v-if="run.status === 'planned'"
        class="workflow-primary-button workflow-confirm-button"
        type="button"
        :disabled="executing"
        @click="executePlan"
      >
        {{ executing ? "Iniciando…" : "Confirmar y ejecutar todo el flujo" }}
      </button>
    </section>

    <section v-if="run && run.events.length" class="workflow-card">
      <div class="workflow-card-heading">
        <div><h3>Bitácora de ejecución</h3><p>Flujo {{ run.id }} · {{ run.mode === "visual" ? "Visual Playwright" : "Segundo plano" }}</p></div>
        <span class="workflow-run-status" :class="`status-${run.status}`">{{ statusLabel(run.status) }}</span>
      </div>
      <ol class="workflow-timeline">
        <li v-for="event in run.events" :key="event.sequence" :class="`event-${event.status}`">
          <div class="workflow-event-marker"></div>
          <div class="workflow-event-content">
            <header><b>{{ event.title }}</b><time>{{ formatTime(event.createdAt) }}</time></header>
            <p>{{ event.message }}</p>
            <small>Vista: {{ event.view }}</small>
            <p v-if="event.details.action"><b>Acción:</b> {{ event.details.action }}</p>
            <dl v-if="event.details.fields && Object.keys(event.details.fields).length">
              <template v-for="([key, value]) in Object.entries(event.details.fields)" :key="key">
                <dt>{{ key }}</dt><dd>{{ value }}</dd>
              </template>
            </dl>
            <p v-if="event.details.verification"><b>Verificación:</b> {{ event.details.verification }}</p>
            <button
              v-if="event.hasScreenshot"
              type="button"
              class="workflow-secondary-button"
              @click="loadScreenshot(event.sequence, event.view)"
            >Ver captura de esta vista</button>
          </div>
        </li>
      </ol>
      <figure v-if="screenshot" class="workflow-screenshot">
        <figcaption>Captura temporal · {{ screenshotTitle }}</figcaption>
        <img :src="screenshot" alt="Vista de Pandemana capturada por Playwright">
      </figure>
      <p v-if="run.error" class="workflow-error" role="alert">{{ run.error }}</p>
      <div v-if="run.status === 'running'" class="workflow-running-actions">
        <p>Cancelación segura: el motor se detendrá entre operaciones y marcará revisión si ya hubo escrituras.</p>
        <button type="button" class="workflow-secondary-button" @click="cancelRun">Solicitar cancelación</button>
      </div>
      <div v-if="run.status === 'needs_review'" class="workflow-review">
        <p>Verifica en Pandemana el TR y las OP asociadas a este flujo. No se permite otro plan hasta cerrar esta revisión.</p>
        <button type="button" class="workflow-secondary-button" @click="acknowledgeReview">
          Ya revisé Pandemana; cerrar incidencia
        </button>
      </div>
      <p v-if="run.status === 'completed'" class="workflow-success" role="status">
        Flujo completado: TR{{ run.result?.transferId }}, OP{{ run.result?.sampleOperationId }} y OP{{ run.result?.pilotOperationId }}.
        Se produjeron {{ run.result?.totalProduced }} Bolillos y se consumieron {{ run.result?.totalBatchConsumed }} kg de batch.
        Stock final: Bodega {{ run.result?.sourceBatchStock }} kg de batch; destino {{ run.result?.destinationBatchStock }} kg de batch y {{ run.result?.destinationFinishedStock }} Bolillos.
        La inspección física de la muestra sigue pendiente.
      </p>
    </section>

    <p v-if="error" class="workflow-error" role="alert">{{ error }}</p>
  </div>
</template>

<style scoped>
.production-workflow{display:grid;gap:16px;padding:4px 0 24px;color:#17212b}
.production-workflow-header,.workflow-card-heading{display:flex;align-items:flex-start;justify-content:space-between;gap:16px}
.production-workflow-header h2{margin:4px 0;font-size:26px}
.production-workflow-header p,.workflow-card-heading p{margin:4px 0;color:#667482}
.production-workflow-eyebrow{font-size:11px;font-weight:800;letter-spacing:.12em;color:#11766f}
.workflow-connection,.workflow-run-status{display:inline-flex;align-items:center;gap:7px;border-radius:20px;padding:7px 11px;background:#fff0ee;color:#a33b30;font-size:12px;font-weight:700;white-space:nowrap}
.workflow-connection i{width:7px;height:7px;border-radius:50%;background:currentColor}
.workflow-connection.connected{background:#e8f6ef;color:#187449}
.workflow-connection.checking{background:#fff8df;color:#8a6710}
.workflow-card{padding:18px;border:1px solid #e1e8ed;border-radius:13px;background:#fff;box-shadow:0 2px 9px rgb(20 38 55 / 4%)}
.workflow-card-heading{margin-bottom:14px}
.workflow-card-heading h3{margin:0;font-size:16px}
.workflow-card-heading p{font-size:13px}
.workflow-secondary-button,.workflow-primary-button{border:1px solid #cad6dc;border-radius:8px;padding:9px 13px;background:#fff;color:#20303a;font:inherit;font-weight:700;cursor:pointer}
.workflow-primary-button{margin-top:14px;border-color:#11766f;background:#11766f;color:#fff}
.workflow-primary-button:hover:not(:disabled){background:#0e625d}
.workflow-secondary-button:disabled,.workflow-primary-button:disabled{opacity:.55;cursor:not-allowed}
.workflow-success,.workflow-warning,.workflow-error{padding:11px 13px;border-radius:8px;font-size:13px}
.workflow-success{background:#e8f6ef;color:#145d3b}
.workflow-warning{background:#fff7e2;color:#684e14}
.workflow-error{background:#fff0ee;color:#992f26}
.workflow-setup{padding:12px;border-radius:9px;background:#f6f8fa;font-size:13px}
.workflow-setup ol{padding-left:20px}
.workflow-setup code{display:block;overflow-wrap:anywhere;padding:10px;border-radius:7px;background:#15212b;color:#e8f1f3;font-size:12px}
.workflow-setup small{display:block;margin-top:8px;color:#667482}
.workflow-mode-options{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.workflow-mode-options label{display:flex;gap:10px;align-items:flex-start;padding:14px;border:1px solid #dfe7eb;border-radius:9px;cursor:pointer}
.workflow-mode-options label.selected{border-color:#11766f;background:#f0f9f8}
.workflow-mode-options input{margin-top:4px;accent-color:#11766f}
.workflow-mode-options span{display:grid;gap:5px}
.workflow-mode-options small{color:#667482;line-height:1.45}
.workflow-plan-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.workflow-plan-grid article{display:grid;gap:6px;padding:12px;border-radius:8px;background:#f6f8fa}
.workflow-plan-grid article span,.workflow-plan-grid article small{color:#667482;font-size:12px}
.workflow-plan-grid article b{font-size:14px}
.workflow-history-list{display:grid;gap:7px}
.workflow-history-list button{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;padding:10px;border:1px solid #e1e8ed;border-radius:8px;background:#fff;text-align:left;cursor:pointer}
.workflow-history-list button.selected{border-color:#11766f;background:#f0f9f8}
.workflow-history-list button>span:first-child{display:grid;gap:4px}
.workflow-history-list small{color:#667482}
.workflow-confirm-button{width:100%;padding:13px;font-size:15px}
.workflow-run-status{background:#edf1f4;color:#53616a}
.workflow-run-status.status-running{background:#fff8df;color:#8a6710}
.workflow-run-status.status-completed,.workflow-run-status.status-reviewed{background:#e8f6ef;color:#187449}
.workflow-run-status.status-needs_review,.workflow-run-status.status-failed{background:#fff0ee;color:#a33b30}
.workflow-timeline{display:grid;gap:0;margin:0;padding:0;list-style:none}
.workflow-timeline li{position:relative;display:grid;grid-template-columns:20px minmax(0,1fr);gap:10px;padding-bottom:18px}
.workflow-timeline li:not(:last-child)::before{position:absolute;top:15px;bottom:0;left:7px;width:2px;background:#dfe7eb;content:""}
.workflow-event-marker{z-index:1;width:14px;height:14px;border:3px solid #dfe7eb;border-radius:50%;background:#fff}
.event-completed .workflow-event-marker{border-color:#168553}
.event-running .workflow-event-marker{border-color:#d6a11b}
.event-failed .workflow-event-marker,.event-cancelled .workflow-event-marker{border-color:#bd473b}
.workflow-event-content{min-width:0}
.workflow-event-content header{display:flex;justify-content:space-between;gap:12px}
.workflow-event-content time,.workflow-event-content small{color:#667482;font-size:11px}
.workflow-event-content p{margin:5px 0;font-size:13px}
.workflow-event-content dl{display:grid;grid-template-columns:minmax(100px,160px) minmax(0,1fr);gap:4px 10px;margin:8px 0;font-size:12px}
.workflow-event-content dt{color:#667482}
.workflow-event-content dd{margin:0;overflow-wrap:anywhere}
.workflow-screenshot{margin:8px 0 0;padding:12px;border:1px solid #e1e8ed;border-radius:9px;background:#f6f8fa}
.workflow-screenshot figcaption{margin-bottom:8px;color:#667482;font-size:12px}
.workflow-screenshot img{display:block;width:100%;max-height:620px;object-fit:contain;object-position:top;border-radius:6px;background:#fff}
.workflow-running-actions,.workflow-review{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px;border-radius:8px;background:#f6f8fa}
.workflow-running-actions p,.workflow-review p{margin:0;color:#53616a;font-size:13px}
@media(max-width:760px){.workflow-mode-options,.workflow-plan-grid{grid-template-columns:1fr}.production-workflow-header,.workflow-card-heading,.workflow-running-actions,.workflow-review{flex-direction:column;align-items:stretch}}
</style>
