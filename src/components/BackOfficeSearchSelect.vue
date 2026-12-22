<script setup lang="ts">
import { computed, onMounted, ref, useAttrs, useSlots, type VNode } from "vue";

interface SelectOption {
  value: unknown;
  label: string;
  disabled: boolean;
}

const props = withDefaults(defineProps<{
  modelValue?: unknown;
  value?: unknown;
  modelModifiers?: { number?: boolean; trim?: boolean };
  searchable?: boolean;
}>(), { searchable: true });
const emit = defineEmits<{
  (event: "update:modelValue", value: unknown): void;
  (event: "change", value: Event): void;
}>();
defineOptions({ inheritAttrs: false });

const attrs = useAttrs();
const slots = useSlots();
const searchTerm = ref("");
const fieldLabel = ref("");
const rootElement = ref<HTMLElement | null>(null);
const selectedValue = computed(() => props.modelValue !== undefined ? props.modelValue : props.value);

onMounted(() => {
  const label = rootElement.value?.closest("label");
  const labelText = label && Array.from(label.children).find((child) => child.tagName === "SPAN")?.textContent;
  const directText = label && Array.from(label.childNodes)
    .filter((child) => child.nodeType === Node.TEXT_NODE)
    .map((child) => child.textContent || "")
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  fieldLabel.value = labelText?.trim() || directText || "";
});

function optionText(children: unknown): string {
  if (typeof children === "string" || typeof children === "number") return String(children);
  if (Array.isArray(children)) return children.map((child) =>
    typeof child === "object" && child !== null && "children" in child
      ? optionText((child as VNode).children)
      : typeof child === "string" || typeof child === "number" ? String(child) : ""
  ).join("");
  return "";
}

function collectOptions(nodes: readonly VNode[], result: SelectOption[]) {
  for (const node of nodes) {
    if (node.type === "option") {
      const label = optionText(node.children).trim();
      const hasValue = node.props !== null && Object.prototype.hasOwnProperty.call(node.props, "value");
      result.push({
        value: hasValue ? node.props?.value : label,
        label,
        disabled: Boolean(node.props?.disabled)
      });
    } else if (Array.isArray(node.children)) {
      collectOptions(node.children as VNode[], result);
    }
  }
}

const options = computed(() => {
  const result: SelectOption[] = [];
  collectOptions((slots.default?.() || []) as VNode[], result);
  return result;
});

function normalize(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es-MX");
}

const hasSearch = computed(() => props.searchable !== false);
const matchedOptions = computed(() => {
  const query = normalize(searchTerm.value.trim());
  return options.value.filter((option) =>
    !query || normalize(`${option.label} ${String(option.value ?? "")}`).includes(query)
  );
});
const visibleOptions = computed(() => {
  const selected = options.value.find((option) => Object.is(option.value, selectedValue.value));
  if (selected && !matchedOptions.value.includes(selected)) return [selected, ...matchedOptions.value];
  return matchedOptions.value;
});

function updateSelection(event: Event) {
  const select = event.target as HTMLSelectElement;
  const selectedOption = select.options[select.selectedIndex] as (HTMLOptionElement & { _value?: unknown }) | undefined;
  let value = selectedOption && "_value" in selectedOption ? selectedOption._value : select.value;
  if (typeof value === "string" && props.modelModifiers?.trim) value = value.trim();
  if (typeof value === "string" && props.modelModifiers?.number) {
    const numberValue = Number.parseFloat(value);
    if (!Number.isNaN(numberValue)) value = numberValue;
  }
  emit("update:modelValue", value);
  emit("change", event);
  searchTerm.value = "";
}
</script>

<template>
  <span ref="rootElement" class="back-office-search-select">
    <span v-if="hasSearch" class="back-office-search-select-control">
      <span class="back-office-search-select-icon" aria-hidden="true">⌕</span>
      <input
        v-model="searchTerm"
        class="back-office-search-select-input"
        type="search"
        placeholder="Buscar opción..."
        :aria-label="`Buscar ${fieldLabel || String(attrs['aria-label'] || 'opciones')}`"
        :disabled="Boolean(attrs.disabled)"
        autocomplete="off"
      >
      <small aria-live="polite">{{ matchedOptions.length }} {{ matchedOptions.length === 1 ? "opción" : "opciones" }}</small>
    </span>
    <select
      v-bind="attrs"
      :value="selectedValue"
      :aria-label="String(attrs['aria-label'] || fieldLabel || 'Seleccionar opción')"
      @change="updateSelection"
    >
      <option
        v-for="(option, index) in visibleOptions"
        :key="`${String(option.value)}-${index}`"
        :value="option.value"
        :disabled="option.disabled"
      >
        {{ option.label }}
      </option>
    </select>
    <span v-if="hasSearch && searchTerm.trim() && matchedOptions.length === 0" class="back-office-search-select-empty" role="status">
      No hay opciones que coincidan.
    </span>
  </span>
</template>

<style scoped>
.back-office-search-select {
  display: grid;
  min-width: 0;
  gap: 5px;
}

.back-office-search-select-control {
  position: relative;
  display: flex;
  min-width: 0;
  align-items: center;
}

.back-office-search-select-icon {
  position: absolute;
  left: 9px;
  color: #64748b;
  font-size: 15px;
  pointer-events: none;
}

.back-office-search-select-input {
  width: 100%;
  min-width: 0;
  min-height: 32px;
  padding: 6px 70px 6px 30px;
  border: 1px solid #d6dee7;
  border-radius: 7px;
  background: #fff;
  color: #17212b;
  font: inherit;
  font-size: 12px;
  transition: border-color 140ms ease, box-shadow 140ms ease;
}

.back-office-search-select-input:focus,
.back-office-search-select select:focus {
  border-color: #11766f;
  outline: 0;
  box-shadow: 0 0 0 3px rgb(17 118 111 / 12%);
}

.back-office-search-select-control small {
  position: absolute;
  right: 9px;
  color: #64748b;
  font-size: 10px;
  pointer-events: none;
}

.back-office-search-select select {
  width: 100%;
  min-width: 0;
  min-height: 36px;
  padding: 7px 30px 7px 9px;
  border: 1px solid #d6dee7;
  border-radius: 7px;
  background: #fff;
  color: #17212b;
  font: inherit;
  font-size: 12px;
}

.back-office-search-select-empty {
  color: #64748b;
  font-size: 10px;
}

@media (prefers-reduced-motion: reduce) {
  .back-office-search-select-input {
    transition: none;
  }
}
</style>
