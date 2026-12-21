<template>
  <div class="toast-stack no-print" aria-live="polite" aria-atomic="true">
    <TransitionGroup name="toast">
      <div
        v-for="toast in toasts"
        :key="toast.id"
        class="toast-item"
        :class="`is-${toast.type}`"
      >
        <span class="toast-dot"></span>
        <span class="toast-msg">{{ toast.message }}</span>
      </div>
    </TransitionGroup>
  </div>
</template>

<script setup>
defineProps({
  toasts: { type: Array, default: () => [] }
});
</script>

<style scoped>
.toast-stack {
  position: fixed;
  right: 20px;
  bottom: 20px;
  z-index: 60;
  display: flex;
  flex-direction: column;
  gap: 8px;
  pointer-events: none;
}

.toast-item {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 9px 14px;
  border-radius: 8px;
  background: #261f17;
  border: 1px solid #3c3125;
  box-shadow: 0 8px 24px rgba(30, 23, 15, 0.2);
  font-size: 12.5px;
  font-weight: 500;
  color: #faf6ec;
  pointer-events: auto;
}

.toast-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #c8ab6a;
  flex: 0 0 auto;
}

.toast-item.is-success .toast-dot {
  background: #67a879;
}

.toast-item.is-error .toast-dot {
  background: #e06d60;
}

.toast-enter-active,
.toast-leave-active {
  transition: all 220ms var(--ease-fluid);
}

.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translateY(10px) scale(0.97);
}
</style>
