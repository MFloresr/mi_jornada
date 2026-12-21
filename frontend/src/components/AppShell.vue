<script setup>
import { computed, ref, watch } from "vue";
import { hayGuia, iniciarGuia } from "../guia/guia";
import { instalarOExplicar, puedeOfrecerInstalacion, pwa } from "../pwa";
import BannerConexion from "./BannerConexion.vue";
import Icono from "./Icono.vue";
import Logo from "./Logo.vue";
import { estado } from "../store";

defineProps({ vista: { type: String, required: true } });
const emit = defineEmits(["nuevo"]);

const SECCIONES = [
  { id: "hoy", texto: "Hoy", icono: "reloj" },
  { id: "registros", texto: "Registros", icono: "lista" },
  { id: "calendario", texto: "Calendario", icono: "calendario" },
  { id: "estadisticas", texto: "Estadísticas", icono: "grafico" },
  { id: "perfil", texto: "Perfil", icono: "usuario" },
];

const ayudaIOS = ref(null);
watch(() => pwa.ayudaIOS, (abrir) => {
  if (abrir && !ayudaIOS.value?.open) ayudaIOS.value?.showModal();
});
const cerrarAyudaIOS = () => { pwa.ayudaIOS = false; };

const inicial = computed(() => (estado.usuario?.nombre || "?").charAt(0).toUpperCase());
</script>

<template>
  <div class="min-h-dvh md:flex">
    <!-- Barra lateral (escritorio) -->
    <aside class="sticky top-[var(--demo-alto,0px)] hidden h-[calc(100dvh-var(--demo-alto,0px))] w-60 shrink-0 flex-col gap-7 border-r border-base-300 bg-base-100 px-4 py-7 md:flex">
      <div class="px-2"><Logo /></div>
      <nav aria-label="Navegación principal" class="flex flex-col gap-1">
        <a
          v-for="s in SECCIONES"
          :key="s.id"
          :href="`#/${s.id}`"
          :aria-current="vista === s.id ? 'page' : undefined"
          class="flex h-11 items-center gap-3 rounded-xl px-3 text-[15px] transition-colors"
          :class="vista === s.id ? 'bg-secondary font-bold text-secondary-content' : 'font-medium text-base-content/80 hover:bg-base-200'"
        >
          <Icono :nombre="s.icono" :tam="20" />{{ s.texto }}
        </a>
      </nav>
      <button class="btn btn-primary h-12 rounded-xl text-[15px]" @click="emit('nuevo')">
        <Icono nombre="mas" :tam="20" grosor="2.2" />Añadir registro
      </button>
      <div class="mt-auto flex flex-col gap-1">
        <button v-if="hayGuia(vista)" class="flex h-11 items-center gap-3 rounded-xl px-3 text-[15px] font-medium text-base-content/80 hover:bg-base-200" @click="iniciarGuia(vista)">
          <Icono nombre="ayuda" :tam="20" />Guía de esta pantalla
        </button>
        <button v-if="puedeOfrecerInstalacion()" data-guia="instalar" class="flex h-11 items-center gap-3 rounded-xl px-3 text-[15px] font-medium text-base-content/80 hover:bg-base-200" @click="instalarOExplicar">
          <Icono nombre="descargar" :tam="20" />Instalar la app
        </button>
      </div>
      <a href="#/perfil" class="flex items-center gap-2.5 rounded-2xl bg-base-200 p-3.5">
        <span class="flex size-9 items-center justify-center rounded-full bg-neutral font-bold text-neutral-content">{{ inicial }}</span>
        <span class="flex min-w-0 flex-col">
          <span class="truncate text-sm font-semibold">{{ estado.usuario?.nombre }}</span>
          <span class="cifra text-xs text-base-content/70">{{ estado.usuario?.sueldo_por_hora?.toFixed(2).replace(".", ",") }} €/h</span>
        </span>
      </a>
    </aside>

    <div class="min-w-0 flex-1 pb-28 md:pb-0">
      <BannerConexion />
      <slot />
    </div>

    <!-- Ayuda (móvil): guía de la pantalla e instalación, encima del botón de añadir -->
    <div class="fixed right-[5.5rem] bottom-[calc(6.5rem+env(safe-area-inset-bottom))] z-30 flex gap-2 md:hidden">
      <button
        v-if="puedeOfrecerInstalacion()"
        data-guia="instalar"
        class="btn btn-circle size-11 border-base-300 bg-base-100 shadow"
        aria-label="Instalar la app"
        @click="instalarOExplicar"
      >
        <Icono nombre="descargar" :tam="20" />
      </button>
      <button v-if="hayGuia(vista)" class="btn btn-circle size-11 border-base-300 bg-base-100 shadow" aria-label="Guía paso a paso de esta pantalla" @click="iniciarGuia(vista)">
        <Icono nombre="ayuda" :tam="20" />
      </button>
    </div>

    <!-- Botón flotante (móvil) -->
    <button
      class="btn btn-circle fixed right-5 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-30 size-15 border-0 bg-neutral text-neutral-content shadow-lg md:hidden"
      aria-label="Añadir registro"
      @click="emit('nuevo')"
    >
      <Icono nombre="mas" :tam="26" grosor="2.2" />
    </button>

    <!-- Cómo instalar a mano (iPhone/iPad, Android o PC) cuando el navegador no ofrece el aviso -->
    <dialog ref="ayudaIOS" class="modal" aria-labelledby="ios-titulo" @close="cerrarAyudaIOS">
      <div class="modal-box rounded-[20px]">
        <h2 id="ios-titulo" class="font-display text-xl font-bold">Instala Mi Jornada como app</h2>
        <ol v-if="pwa.esIOS" class="mt-3 list-decimal space-y-2 pl-5">
          <li>Abre esta página en <strong>Safari</strong>.</li>
          <li>Pulsa <strong>Compartir</strong> (el cuadrado con la flecha hacia arriba).</li>
          <li>Elige <strong>«Añadir a pantalla de inicio»</strong> y confirma.</li>
        </ol>
        <ol v-else-if="pwa.esAndroid" class="mt-3 list-decimal space-y-2 pl-5">
          <li>Abre esta página en <strong>Chrome</strong> (no desde dentro de WhatsApp, Instagram u otra app).</li>
          <li>Pulsa el menú <strong>⋮</strong> de arriba a la derecha.</li>
          <li>Elige <strong>«Instalar aplicación»</strong> o <strong>«Añadir a la pantalla de inicio»</strong>.</li>
        </ol>
        <ol v-else class="mt-3 list-decimal space-y-2 pl-5">
          <li>Usa <strong>Chrome</strong> o <strong>Edge</strong>.</li>
          <li>Pulsa el icono de instalar que sale a la derecha de la barra de direcciones, o el menú <strong>⋮</strong> y <strong>«Instalar…»</strong>.</li>
        </ol>
        <p class="mt-3 text-sm text-base-content/70">Se abrirá como una app, a pantalla completa y también sin conexión.</p>
        <form method="dialog" class="modal-action"><button class="btn btn-primary h-12 rounded-xl">Entendido</button></form>
      </div>
      <form method="dialog" class="modal-backdrop"><button aria-label="Cerrar">cerrar</button></form>
    </dialog>

    <!-- Barra inferior (móvil) -->
    <nav
      aria-label="Navegación principal"
      class="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-base-300 bg-base-100 px-1 pt-1.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:hidden"
    >
      <a
        v-for="s in SECCIONES"
        :key="s.id"
        :href="`#/${s.id}`"
        :aria-current="vista === s.id ? 'page' : undefined"
        class="flex h-14 flex-col items-center justify-center gap-1 text-[11px]"
        :class="vista === s.id ? 'font-bold text-enlace' : 'font-medium text-base-content/70'"
      >
        <Icono :nombre="s.icono" :grosor="vista === s.id ? 2 : 1.8" />{{ s.texto }}
      </a>
    </nav>
  </div>
</template>
