<script setup>
// Barra fija del modo demo: aviso, tiempo que queda, reiniciar datos y salir
import { computed, onBeforeUnmount, onMounted } from "vue";
import Icono from "./Icono.vue";
import { actualizarReloj, demo, formatoRestante, reiniciarDatosDemo, salirDemo } from "../demo/session";

const tiempo = computed(() => formatoRestante(demo.restante));

let intervalo = null;
onMounted(() => {
  intervalo = setInterval(actualizarReloj, 1000);
  document.addEventListener("visibilitychange", actualizarReloj);
});
onBeforeUnmount(() => {
  clearInterval(intervalo);
  document.removeEventListener("visibilitychange", actualizarReloj);
});
</script>

<template>
  <div
    class="sticky top-0 z-40 flex h-12 items-center gap-2 bg-neutral px-3 text-sm text-neutral-content sm:gap-3 sm:px-5"
    role="region"
    aria-label="Modo demo"
  >
    <p class="flex min-w-0 items-center gap-1.5 font-semibold whitespace-nowrap">
      <span class="sm:hidden">Demo ·</span>
      <span class="sr-only sm:not-sr-only">MODO DEMO · Datos ficticios ·</span>
      <span class="cifra tabular-nums" role="timer" :aria-label="`Quedan ${tiempo}`">{{ tiempo }}</span>
    </p>
    <div class="ml-auto flex shrink-0 items-center gap-1.5">
      <button type="button" class="btn btn-sm btn-ghost h-9 min-w-9 px-2 text-neutral-content sm:px-3" @click="reiniciarDatosDemo">
        <Icono nombre="repetir" :tam="17" />
        <span class="sr-only sm:not-sr-only">Reiniciar datos</span>
      </button>
      <button type="button" class="btn btn-sm h-9 border-0 bg-base-100 px-3 text-base-content" @click="salirDemo()">
        <span class="sm:hidden">Salir</span>
        <span class="hidden sm:inline">Salir de la demo</span>
      </button>
    </div>
  </div>
</template>
