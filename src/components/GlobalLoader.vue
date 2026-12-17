<script setup lang="ts">
withDefaults(defineProps<{
  visible: boolean;
  label?: string;
}>(), {
  label: "Cargando Pandemana…"
});
</script>

<template>
  <Transition name="global-loader">
    <div v-if="visible" class="global-loader-overlay" role="status" aria-live="polite">
      <div class="global-loader-card">
        <span class="global-loader-spinner" aria-hidden="true"></span>
        <span>{{ label }}</span>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.global-loader-overlay {
  position: fixed;
  inset: 0;
  z-index: 10000;
  display: grid;
  place-items: center;
  background: rgb(248 249 248 / 88%);
  backdrop-filter: blur(2px);
}

.global-loader-card {
  display: grid;
  justify-items: center;
  gap: 14px;
  color: #3d742f;
  font-size: 14px;
  font-weight: 600;
}

.global-loader-spinner {
  width: 44px;
  height: 44px;
  border: 4px solid #dce8d7;
  border-top-color: #4e8f3d;
  border-radius: 50%;
  animation: global-loader-spin 0.8s linear infinite;
}

.global-loader-enter-active,
.global-loader-leave-active {
  transition: opacity 0.18s ease;
}

.global-loader-enter-from,
.global-loader-leave-to {
  opacity: 0;
}

@keyframes global-loader-spin {
  to { transform: rotate(360deg); }
}

@media (prefers-reduced-motion: reduce) {
  .global-loader-spinner {
    animation-duration: 2.4s;
  }
}
</style>
