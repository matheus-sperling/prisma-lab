<script setup lang="ts">
import { ROTULOS_STATUS } from '../utils/formatar'
defineProps<{ situacao: string }>()
</script>
<template><span class="selo-status" :class="{ positivo: ['ativo', 'concluido', 'FILLED', 'BUY'].includes(situacao), negativo: ['falhou', 'REJECTED', 'SELL', 'bloqueado'].includes(situacao), alerta: ['pausado', 'encerrando', 'na_fila', 'executando', 'INCERTA', 'PARTIALLY_FILLED'].includes(situacao) }"><span class="ponto-status" />{{ ROTULOS_STATUS[situacao] ?? situacao }}</span></template>
