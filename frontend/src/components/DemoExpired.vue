<script setup>
// Diálogo que cierra la demo al acabarse el tiempo. No se puede descartar: hay que elegir.
import { onBeforeUnmount, onMounted, ref } from "vue";
import { DEMO_URL, salirDemo } from "../demo/session";

const dialogo = ref(null);
let cerrando = false;

function abrir() {
  if (!cerrando && !dialogo.value?.open) dialogo.value?.showModal();
}
onMounted(abrir);
onBeforeUnmount(() => (cerrando = true));
</script>

<template>
  <dialog ref="dialogo" class="modal modal-bottom sm:modal-middle" aria-labelledby="demo-fin" @cancel.prevent @close="abrir">
    <div class="modal-box sm:max-w-xl">
      <h2 id="demo-fin" class="font-display text-2xl font-bold">Se acabaron los 15 minutos</h2>
      <p class="mt-2 text-base-content/70">
        Los datos de ejemplo se han borrado. Puedes empezar otra demo o usar la app con tu propia cuenta.
      </p>
      <div class="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" class="btn btn-outline h-12" @click="salirDemo()">Crear cuenta / Iniciar sesión real</button>
        <button type="button" class="btn btn-primary h-12" autofocus @click="salirDemo(DEMO_URL)">Volver a probar (15 min)</button>
      </div>
    </div>
  </dialog>
</template>
