<script setup lang="ts">
import { computed, nextTick, ref } from "vue";
import BackOfficeDataPanel from "./BackOfficeDataPanel.vue";
import { canShowBackOfficePage } from "../ai-availability";
import { backOfficeSections, findBackOfficePage } from "../backoffice-catalog";
import type { BackOfficeViewData, BackOfficeViewEvents } from "../backoffice-types";

const props = defineProps<BackOfficeViewData & { localAiAvailable: boolean }>();
const emit = defineEmits<BackOfficeViewEvents>();
const selectedPageId = ref<string>(backOfficeSections[0].pages[0].id);
const navigationCollapsed = ref(window.matchMedia("(max-width: 760px)").matches);
const visibleSections = computed(() =>
  backOfficeSections
    .filter((section) => section.id !== "logs" || props.isAdmin)
    .map((section) => ({
      ...section,
      pages: section.pages.filter((page) =>
        (page.id !== "mcp-metrics" || props.isAdmin) &&
        (page.id !== "demo-products" || props.canManageDemoProducts) &&
        canShowBackOfficePage(page.id, props.localAiAvailable ? "connected" : "unavailable")
      )
    }))
    .filter((section) => section.pages.length > 0)
);
const selectedPage = computed(() => {
  const page = findBackOfficePage(selectedPageId.value);
  if (page && visibleSections.value.some((section) => section.pages.some((entry) => entry.id === page.page.id))) return page;
  const section = visibleSections.value[0];
  return { section, page: section.pages[0] };
});

function selectPage(pageId: string) {
  const page = findBackOfficePage(pageId);
  if (!page || !visibleSections.value.some((section) => section.pages.some((entry) => entry.id === pageId))) return;
  selectedPageId.value = pageId;
  void nextTick(() => {
    const pageContent = document.querySelector<HTMLElement>(".back-office-page");
    if (pageContent) pageContent.scrollTop = 0;
  });
  if (window.matchMedia("(max-width: 760px)").matches) {
    navigationCollapsed.value = true;
  }
}
</script>

<template>
  <div class="back-office-view" :class="{ 'is-navigation-collapsed': navigationCollapsed }">
    <aside class="back-office-navigation" :class="{ 'is-collapsed': navigationCollapsed }" aria-label="Secciones de Back Office local">
      <header class="back-office-navigation-heading">
        <div class="back-office-navigation-heading-copy">
          <p>Back Office</p>
          <span>Navegación local</span>
        </div>
        <button
          class="back-office-navigation-toggle"
          type="button"
          :aria-expanded="!navigationCollapsed"
          aria-controls="back-office-module-navigation"
          :aria-label="navigationCollapsed ? 'Expandir navegación de Back Office' : 'Contraer navegación de Back Office'"
          :title="navigationCollapsed ? 'Expandir navegación' : 'Contraer navegación'"
          @click="navigationCollapsed = !navigationCollapsed"
        >
          <span aria-hidden="true">‹</span>
        </button>
      </header>
      <nav id="back-office-module-navigation" aria-label="Módulos de Back Office">
        <section
          v-for="section in visibleSections"
          :key="section.id"
          class="back-office-navigation-section"
        >
          <h2>{{ section.label }}</h2>
          <TransitionGroup name="backoffice-nav" tag="div" class="back-office-navigation-links" appear>
            <button
              v-for="page in section.pages"
              :key="page.id"
              type="button"
              class="back-office-navigation-link"
              :class="{ active: selectedPageId === page.id }"
              :aria-current="selectedPageId === page.id ? 'page' : undefined"
              @click="selectPage(page.id)"
            >
              {{ page.label }}
            </button>
          </TransitionGroup>
        </section>
      </nav>
    </aside>

    <button
      type="button"
      class="back-office-navigation-scrim"
      :class="{ open: !navigationCollapsed }"
      aria-label="Cerrar navegación de Back Office"
      :aria-hidden="navigationCollapsed"
      :tabindex="navigationCollapsed ? -1 : 0"
      @click="navigationCollapsed = true"
    ></button>

    <main class="back-office-page" aria-live="polite">
      <header class="back-office-page-heading">
        <div class="back-office-page-heading-main">
          <button
            type="button"
            class="back-office-mobile-navigation-toggle"
            :class="{ 'is-open': !navigationCollapsed }"
            aria-controls="back-office-module-navigation"
            :aria-expanded="!navigationCollapsed"
            :aria-label="navigationCollapsed ? 'Abrir módulos de Back Office' : 'Cerrar módulos de Back Office'"
            @click="navigationCollapsed = !navigationCollapsed"
          >
            <span aria-hidden="true">{{ navigationCollapsed ? "☰" : "×" }}</span>
            Módulos
          </button>
          <Transition name="back-office-heading" mode="out-in">
            <div :key="selectedPage.page.id" class="back-office-page-heading-copy">
              <p>{{ selectedPage.section.label }}</p>
              <h2>{{ selectedPage.page.label }}</h2>
            </div>
          </Transition>
        </div>
        <span class="back-office-local-badge">
          <i aria-hidden="true"></i>{{ selectedPage.page.id === "loyverse-sync" ? "OAuth · solo lectura" : "Área local" }}
        </span>
      </header>

      <BackOfficeDataPanel
        :page-id="selectedPage.page.id"
        v-bind="props"
        @create-product="emit('createProduct')"
        @edit-product="emit('editProduct', $event)"
        @adjust-stock="emit('adjustStock', $event)"
        @receive-inventory="emit('receiveInventory', $event)"
        @manage-categories="emit('manageCategories')"
        @manage-modifiers="emit('manageModifiers')"
        @create-supplier="emit('createSupplier')"
        @edit-supplier="emit('editSupplier', $event)"
        @archive-supplier="emit('archiveSupplier', $event)"
        @create-purchase-order="emit('createPurchaseOrder')"
        @send-purchase-order="emit('sendPurchaseOrder', $event)"
        @receive-purchase-order="emit('receivePurchaseOrder', $event)"
        @cancel-purchase-order="emit('cancelPurchaseOrder', $event)"
        @create-transfer="emit('createTransfer')"
        @dispatch-transfer="emit('dispatchTransfer', $event)"
        @receive-transfer="(transfer, lines) => emit('receiveTransfer', transfer, lines)"
        @cancel-transfer="emit('cancelTransfer', $event)"
        @create-customer="emit('createCustomer')"
        @import-customers="emit('importCustomers', $event)"
        @export-customers="emit('exportCustomers')"
        @edit-customer="emit('editCustomer', $event)"
        @archive-customer="emit('archiveCustomer', $event)"
        @create-employee="emit('createEmployee')"
        @edit-employee="emit('editEmployee', $event)"
        @toggle-employee-status="emit('toggleEmployeeStatus', $event)"
        @configure-loyalty="emit('configureLoyalty')"
        @view-customer-loyalty="emit('viewCustomerLoyalty', $event)"
        @clear-customer-loyalty="emit('clearCustomerLoyalty')"
        @clear-demo-products="emit('clearDemoProducts')"
        @create-store="emit('createStore')"
        @edit-store="emit('editStore', $event)"
        @archive-store="emit('archiveStore', $event)"
        @create-discount="emit('createDiscount')"
        @edit-discount="emit('editDiscount', $event)"
        @toggle-discount-status="emit('toggleDiscountStatus', $event)"
        @clock-in="emit('clockIn')"
        @clock-out="emit('clockOut')"
        @refresh-time-clock="emit('refreshTimeClock')"
        @create-time-clock-entry="emit('createTimeClockEntry', $event)"
        @refresh-inventory-count="emit('refreshInventoryCount')"
        @start-inventory-count="emit('startInventoryCount', $event)"
        @view-inventory-count="emit('viewInventoryCount', $event)"
        @cancel-inventory-count="emit('cancelInventoryCount')"
        @save-inventory-count="emit('saveInventoryCount', $event)"
        @complete-inventory-count="emit('completeInventoryCount')"
        @save-payment-methods="emit('savePaymentMethods', $event)"
        @save-custom-payment-method="emit('saveCustomPaymentMethod', $event)"
        @save-tax-rate="emit('saveTaxRate', $event)"
        @save-tax="emit('saveTax', $event)"
        @archive-tax="emit('archiveTax', $event)"
        @load-receipt-settings="emit('loadReceiptSettings', $event)"
        @save-receipt-settings="emit('saveReceiptSettings', $event)"
        @save-open-tickets-feature="emit('saveOpenTicketsFeature', $event)"
        @load-pos-sessions="emit('loadPosSessions')"
        @revoke-pos-session="emit('revokePosSession', $event)"
        @revoke-other-pos-sessions="emit('revokeOtherPosSessions')"
        @save-role-permissions="(role, permissions, workspaceAccess) => emit('saveRolePermissions', role, permissions, workspaceAccess)"
        @save-access-role="emit('saveAccessRole', $event)"
        @delete-access-role="emit('deleteAccessRole', $event)"
        @save-order-types="emit('saveOrderTypes', $event)"
        @save-kitchen-printers="emit('saveKitchenPrinters', $event)"
        @test-kitchen-printer="emit('testKitchenPrinter', $event)"
        @refresh-printer-status="emit('refreshPrinterStatus')"
        @configure-printer="emit('configurePrinter')"
        @print-test-receipt="emit('printTestReceipt')"
        @load-printer-app-releases="emit('loadPrinterAppReleases')"
        @load-app-error-logs="emit('loadAppErrorLogs')"
        @save-recipe="emit('saveRecipe', $event)"
        @archive-recipe="emit('archiveRecipe', $event)"
        @complete-production="emit('completeProduction', $event)"
        @load-productions="emit('loadProductions', $event)"
        @view-production="emit('viewProduction', $event)"
        @reverse-production="emit('reverseProduction', $event)"
      />

      <p v-if="selectedPage.page.id === 'loyverse-sync'" class="back-office-safety-note">
        Esta integración solo lee datos de Loyverse y conserva una copia local separada. No modifica el catálogo operativo ni sincroniza producciones o desmontajes.
      </p>
      <p v-else-if="selectedPage.page.id === 'production-engine'" class="back-office-safety-note">
        Este motor ejecuta un piloto en Pandemana a través de un navegador local CDP. Requiere una sesión iniciada manualmente y confirmación explícita; no usa la base local de Lloydverse ni fabrica Bolillo Batch.
      </p>
      <p v-else class="back-office-safety-note">
        Las vistas y acciones usan únicamente las API locales del POS. Los cambios afectan el sistema actual y no se envían a Loyverse.
      </p>
    </main>
  </div>
</template>

<style scoped>
.back-office-view {
  --green: #11766f;
  --green-dark: #0e5e59;
  --green-light: #e6f4f2;
  --line: #e2e8ee;
  --surface: #fff;
  --ink: #17212b;
  --muted: #667482;
  --text: var(--ink);
  grid-column: 1 / -1;
  display: grid;
  grid-template-columns: minmax(218px, 260px) minmax(0, 1fr);
  gap: 16px;
  height: calc(100vh - 68px);
  min-height: 0;
  overflow: hidden;
  padding: 18px;
  background: #f4f7fa;
}

.back-office-navigation,
.back-office-page {
  min-width: 0;
  min-height: 0;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 2px 10px rgb(20 38 55 / 5%);
}

.back-office-navigation {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border-color: #dce8e5;
  border-radius: 15px;
  background: linear-gradient(180deg, #fff 0%, #fbfdfc 100%);
  box-shadow: 0 12px 32px rgb(14 60 58 / 8%);
  transition: transform 240ms cubic-bezier(.2,.7,.2,1), opacity 180ms ease, box-shadow 220ms ease;
}

.back-office-navigation-heading {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 17px 15px 14px;
  border-bottom: 1px solid #e5efed;
  background: linear-gradient(125deg, #f0f8f6 0%, #fff 82%);
}

.back-office-navigation-heading-copy {
  min-width: 0;
  transition: opacity 180ms ease, transform 200ms ease, visibility 0s;
}

.back-office-navigation-toggle {
  display: grid;
  flex: 0 0 38px;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  place-items: center;
  border: 1px solid #dce9e5;
  border-radius: 11px;
  background: linear-gradient(145deg, #fff, #f4f9f7);
  color: var(--green-dark);
  box-shadow: 0 3px 10px rgb(14 94 89 / 8%);
  font-size: 22px;
  line-height: 1;
  animation: back-office-toggle-pulse 3.2s ease-in-out infinite;
  transition: transform 200ms ease, border-color 180ms ease, background 180ms ease, box-shadow 180ms ease;
}

.back-office-navigation-toggle span {
  display: block;
  transition: transform 240ms cubic-bezier(.2,.7,.2,1);
}

.back-office-navigation-toggle:hover {
  transform: translateY(-1px);
  border-color: #9bcac2;
  background: #f0f8f6;
  box-shadow: 0 5px 13px rgb(14 94 89 / 13%);
}

.back-office-navigation-toggle:focus-visible,
.back-office-mobile-navigation-toggle:focus-visible {
  outline: 3px solid rgb(17 118 111 / 24%);
  outline-offset: 2px;
}

.back-office-navigation-heading p,
.back-office-navigation-heading span,
.back-office-page-heading p,
.back-office-page-heading span {
  margin: 0;
}

.back-office-navigation-heading p {
  color: var(--green-dark);
  font-weight: 700;
}

.back-office-navigation-heading span,
.back-office-page-heading p,
.back-office-page-heading span {
  color: var(--muted);
  font-size: 12px;
}

.back-office-navigation nav {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 7px;
  transition: opacity 160ms ease, transform 180ms ease, visibility 0s;
}

.back-office-navigation.is-collapsed .back-office-navigation-heading {
  justify-content: center;
  padding: 8px;
  border-bottom: 0;
}

.back-office-navigation.is-collapsed .back-office-navigation-heading-copy {
  position: absolute;
  opacity: 0;
  transform: translateX(-5px);
  visibility: hidden;
  transition: opacity 140ms ease, transform 160ms ease, visibility 0s linear 160ms;
}

.back-office-navigation.is-collapsed nav {
  opacity: 0;
  transform: translateX(-8px);
  visibility: hidden;
  pointer-events: none;
  transition: opacity 140ms ease, transform 180ms ease, visibility 0s linear 180ms;
}

.back-office-navigation.is-collapsed .back-office-navigation-toggle {
  transform: rotate(180deg);
}

.back-office-navigation.is-collapsed .back-office-navigation-toggle:hover {
  transform: rotate(180deg) translateY(-1px);
}

.back-office-navigation nav::-webkit-scrollbar {
  width: 6px;
}

.back-office-navigation nav::-webkit-scrollbar-thumb {
  border-radius: 999px;
  background: #c7dcd7;
}

.back-office-navigation-section {
  padding: 7px 0;
}

.back-office-navigation-section h2 {
  margin: 0;
  padding: 5px 8px;
  color: #788d89;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.09em;
  text-transform: uppercase;
}

.back-office-navigation-link {
  display: block;
  width: 100%;
  min-height: 38px;
  padding: 8px 10px;
  border: 0;
  border-left: 3px solid transparent;
  border-radius: 9px;
  background: transparent;
  color: var(--ink);
  text-align: left;
  font-size: 12px;
  transition: background-color 180ms ease, color 180ms ease, border-color 180ms ease, transform 180ms ease, box-shadow 180ms ease;
}

.back-office-navigation-links {
  display: grid;
  gap: 3px;
}

.backoffice-nav-enter-active,
.backoffice-nav-appear-active {
  transition: opacity 180ms ease, transform 180ms ease;
}

.backoffice-nav-enter-from,
.backoffice-nav-appear-from {
  opacity: 0;
  transform: translateX(-7px);
}

.back-office-navigation-link:hover,
.back-office-navigation-link.active {
  background: var(--green-light);
  color: var(--green-dark);
}

.back-office-navigation-link:hover:not(.active) {
  transform: translateX(3px);
  background: #f4f9f7;
}

.back-office-navigation-link.active {
  border-left: 3px solid var(--green);
  background: linear-gradient(100deg, #e5f3f0 0%, #f2f8f6 100%);
  box-shadow: inset 3px 0 var(--green), 0 2px 8px rgb(14 94 89 / 7%);
  font-weight: 700;
}

.back-office-navigation-link:focus-visible {
  outline: 2px solid rgb(17 118 111 / 35%);
  outline-offset: 1px;
}

.back-office-page {
  overflow-y: auto;
  padding: clamp(14px, 2.4vw, 26px);
}

@keyframes back-office-toggle-pulse {
  0%, 100% {
    box-shadow: 0 3px 10px rgb(14 94 89 / 8%);
  }

  50% {
    box-shadow: 0 0 0 4px rgb(17 118 111 / 7%), 0 6px 16px rgb(14 94 89 / 14%);
  }
}

.back-office-page-heading {
  position: sticky;
  top: 0;
  z-index: 5;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 10px;
  padding: 9px 14px;
  border: 1px solid var(--line);
  border-left: 3px solid var(--green);
  border-radius: 12px;
  background: linear-gradient(105deg, #fff 0%, #f5faf8 100%);
  color: var(--ink);
  box-shadow: 0 4px 14px rgb(20 70 65 / 6%);
  transition: border-color 180ms ease, box-shadow 180ms ease, background 180ms ease;
}

.back-office-page-heading:hover {
  border-color: #c7ded9;
  box-shadow: 0 7px 18px rgb(20 70 65 / 9%);
}

.back-office-page-heading-main {
  display: grid;
  min-width: 0;
  align-items: center;
}

.back-office-page-heading-copy {
  display: grid;
  min-width: 0;
  gap: 1px;
}

.back-office-page-heading p {
  color: var(--green-dark);
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.back-office-page-heading h2 {
  overflow: hidden;
  margin: 0;
  font-family: "Manrope", sans-serif;
  font-size: clamp(16px, 1.8vw, 19px);
  color: var(--ink);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.back-office-heading-enter-active,
.back-office-heading-leave-active {
  transition: opacity 150ms ease, transform 180ms ease;
}

.back-office-heading-enter-from {
  opacity: 0;
  transform: translateY(5px);
}

.back-office-heading-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}

.back-office-page-heading span {
  color: var(--muted);
}

.back-office-local-badge {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 6px;
  padding: 5px 8px;
  border: 1px solid #cce5e1;
  border-radius: 999px;
  background: var(--green-light);
  color: var(--green-dark);
  font-size: 10px;
}

.back-office-local-badge i {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--green);
  animation: back-office-local-status-pulse 2.8s ease-in-out infinite;
}

@keyframes back-office-local-status-pulse {
  0%, 100% {
    box-shadow: 0 0 0 0 rgb(17 118 111 / 0%);
  }

  50% {
    box-shadow: 0 0 0 4px rgb(17 118 111 / 12%);
  }
}

.back-office-mobile-navigation-toggle {
  display: none;
  transition: transform 180ms ease, background-color 180ms ease, border-color 180ms ease;
}

.back-office-navigation-scrim {
  display: none;
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  transition: opacity 200ms ease, visibility 0s linear 200ms;
}

.back-office-navigation-scrim.open {
  opacity: 1;
  visibility: visible;
  pointer-events: auto;
  transition: opacity 200ms ease;
}

.back-office-safety-note {
  max-width: 760px;
  margin: 12px 0;
  padding: 8px 10px;
  border-left: 3px solid var(--green);
  border-radius: 0 7px 7px 0;
  background: #edf5f5;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.5;
}

@media (max-width: 1024px) {
  .back-office-view {
    grid-template-columns: minmax(185px, 230px) minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr);
    gap: 10px;
    height: calc(100vh - 68px);
    height: calc(100dvh - 68px);
    padding: 12px;
  }

  .back-office-navigation {
    display: flex;
  }

  .back-office-navigation-heading {
    padding: 11px 12px 9px;
  }

  .back-office-navigation nav {
    overflow-y: auto;
    padding: 5px;
  }

  .back-office-navigation-link {
    min-height: 40px;
    padding: 8px;
  }

  .back-office-page {
    height: 100%;
    min-height: 0;
    padding: clamp(12px, 2.4vw, 22px);
    overscroll-behavior: contain;
    -webkit-overflow-scrolling: touch;
  }

  .back-office-local-badge {
    font-size: 0;
  }
}

@media (max-width: 760px) {
  .back-office-view {
    position: relative;
    display: block;
    height: calc(100vh - 58px);
    height: calc(100dvh - 58px);
    padding: 8px;
  }

  .back-office-navigation {
    position: absolute;
    z-index: 20;
    top: 8px;
    bottom: 8px;
    left: 8px;
    width: min(320px, calc(100vw - 48px));
    min-width: 0;
    box-shadow: 0 18px 48px rgb(20 38 55 / 18%);
    transform: translateX(0);
    opacity: 1;
    visibility: visible;
    transition: transform 240ms cubic-bezier(.2,.7,.2,1), opacity 180ms ease, visibility 0s;
  }

  .back-office-navigation.is-collapsed {
    transform: translateX(calc(-100% - 16px));
    opacity: 0;
    visibility: hidden;
    pointer-events: none;
    transition: transform 240ms cubic-bezier(.2,.7,.2,1), opacity 180ms ease, visibility 0s linear 240ms;
  }

  .back-office-navigation-scrim {
    position: absolute;
    z-index: 19;
    display: block;
    inset: 0;
    width: 100%;
    height: 100%;
    border: 0;
    background: rgb(18 29 24 / 34%);
  }

  .back-office-navigation-heading {
    padding: 9px 10px 8px;
  }

  .back-office-navigation-link {
    min-height: 40px;
    padding: 8px 7px;
    font-size: 11px;
  }

  .back-office-page-heading {
    align-items: center;
    gap: 8px;
    margin-bottom: 8px;
    padding: 8px 10px;
  }

  .back-office-page-heading-main {
    grid-template-columns: auto minmax(0, 1fr);
    gap: 9px;
    min-width: 0;
  }

  .back-office-page-heading h2 {
    font-size: clamp(15px, 4vw, 18px);
  }

  .back-office-mobile-navigation-toggle {
    display: inline-flex;
    min-height: 36px;
    align-items: center;
    gap: 8px;
    padding: 0 10px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: #f7faf8;
    color: var(--green-dark);
    font-size: 12px;
    font-weight: 700;
    animation: back-office-toggle-pulse 3.2s ease-in-out infinite;
  }

  .back-office-mobile-navigation-toggle:hover {
    transform: translateY(-1px);
    border-color: #b8d5cf;
    background: #eef7f5;
  }

  .back-office-mobile-navigation-toggle span {
    color: var(--green);
    font-size: 15px;
    transition: transform 180ms ease;
  }

  .back-office-local-badge {
    margin-top: 2px;
  }

  .back-office-safety-note {
    margin: 10px 0 0;
    font-size: 11px;
  }
}

@media (max-width: 480px) {
  .back-office-navigation-heading {
    padding-right: 7px;
    padding-left: 7px;
  }

  .back-office-navigation-heading p {
    font-size: 12px;
  }

  .back-office-navigation nav {
    padding: 4px;
  }

  .back-office-navigation-section h2 {
    padding: 5px 4px;
    font-size: 9px;
  }

  .back-office-navigation-link {
    padding: 7px 5px;
    font-size: 10px;
    overflow-wrap: anywhere;
  }

  .back-office-page {
    padding: 8px;
  }

  .back-office-local-badge {
    display: none;
  }
}



.back-office-view.is-navigation-collapsed {
  grid-template-columns: 56px minmax(0, 1fr);
}

.back-office-view {
  transition: grid-template-columns 220ms ease;
}

@media (prefers-reduced-motion: reduce) {
  .back-office-view,
  .back-office-navigation-heading-copy,
  .back-office-navigation nav,
  .back-office-navigation-link,
  .backoffice-nav-enter-active,
  .backoffice-nav-appear-active,
  .back-office-heading-enter-active,
  .back-office-heading-leave-active,
  .back-office-page-heading {
    transition: none;
  }

  .back-office-navigation-toggle,
  .back-office-navigation-toggle span,
  .back-office-mobile-navigation-toggle,
  .back-office-mobile-navigation-toggle span,
  .back-office-navigation,
  .back-office-navigation-scrim {
    transition: none;
  }

  .back-office-navigation-toggle,
  .back-office-mobile-navigation-toggle {
    animation: none;
  }

  .back-office-local-badge i {
    animation: none;
  }
}
</style>
