<script setup lang="ts">
import { composeDisplacementMap, composeSpecularMap, type GlassShape } from '~/utils/liquid-glass'

/**
 * Filtro SVG de vidro líquido para `backdrop-filter: url(#id)`: desfoque leve, refração da borda
 * (feDisplacementMap com o mapa da lente), saturação e brilho especular. Os mapas só são refeitos
 * quando o tamanho muda; nada roda por quadro.
 */
const props = defineProps<{ id: string; width: number; height: number; radius: number }>()

function composeDataUrl(data: Uint8ClampedArray, { width, height }: GlassShape): string {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) return ''
  context.putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0)
  return canvas.toDataURL()
}

const maps = computed(() => {
  const shape = { width: Math.max(1, Math.round(props.width)), height: Math.max(1, Math.round(props.height)), radius: props.radius }
  const displacement = composeDisplacementMap(shape)
  return {
    ...shape,
    scale: displacement.scale.toFixed(2),
    displacementUrl: composeDataUrl(displacement.data, shape),
    specularUrl: composeDataUrl(composeSpecularMap(shape), shape),
  }
})
</script>

<template>
  <svg class="liquid-glass-filter" width="0" height="0" aria-hidden="true" focusable="false">
    <filter :id="id" x="0" y="0" :width="maps.width" :height="maps.height" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
      <feGaussianBlur in="SourceGraphic" stdDeviation="1.5" result="blurred" />
      <feImage :href="maps.displacementUrl" x="0" y="0" :width="maps.width" :height="maps.height" preserveAspectRatio="none" result="lens" />
      <feDisplacementMap in="blurred" in2="lens" :scale="maps.scale" xChannelSelector="R" yChannelSelector="G" result="refracted" />
      <feColorMatrix in="refracted" type="saturate" values="1.35" result="saturated" />
      <feImage :href="maps.specularUrl" x="0" y="0" :width="maps.width" :height="maps.height" preserveAspectRatio="none" result="specular" />
      <feBlend in="specular" in2="saturated" mode="screen" />
    </filter>
  </svg>
</template>

<style scoped>
/* display: none desligaria o filtro; fica fora do fluxo e sem tamanho. */
.liquid-glass-filter { position: absolute; width: 0; height: 0; overflow: hidden; pointer-events: none; }
</style>
