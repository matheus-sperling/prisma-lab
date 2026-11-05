<script setup lang="ts">
import { STATUS_LABELS } from '../utils/format'
defineProps<{ status: string }>()
</script>
<template><span class="status-badge" :class="{ positive: ['active', 'completed', 'FILLED', 'BUY'].includes(status), negative: ['failed', 'REJECTED', 'SELL', 'blocked'].includes(status), warning: ['paused', 'closing', 'queued', 'running', 'UNKNOWN', 'PARTIALLY_FILLED'].includes(status) }"><span class="status-dot" />{{ STATUS_LABELS[status] ?? status }}</span></template>
