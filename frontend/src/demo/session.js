// Modo demo: 15 minutos con datos inventados, solo en este navegador. Nada llega al servidor.
import { reactive } from "vue";

export const DEMO_MS = 15 * 60 * 1000;
export const DEMO_URL = "/?demo=1";
const CLAVE = "mj-demo"; // { fin } mientras dura, { caducada: true } después
export const CLAVE_DATOS = "mj-demo-datos";

/** fase: "off" | "activa" | "caducada". Solo vuelve a "off" con una carga completa de la página. */
export const demo = reactive({ fase: "off", restante: 0 });
export const esDemo = () => demo.fase !== "off";

let fin = 0;

// sessionStorage: el reloj sigue al recargar y desaparece al cerrar la pestaña
const memoria = new Map();
export function leer(clave) {
  try {
    return JSON.parse(sessionStorage.getItem(clave));
  } catch {
    return memoria.get(clave) ?? null;
  }
}
export function guardar(clave, valor) {
  try {
    sessionStorage.setItem(clave, JSON.stringify(valor));
  } catch {
    memoria.set(clave, valor);
  }
}
export function borrar(clave) {
  memoria.delete(clave);
  try {
    sessionStorage.removeItem(clave);
  } catch {
    // Sin almacenamiento no había nada que borrar
  }
}

/** Se llama antes de montar la app: continúa una demo en marcha o empieza una con /?demo=1 */
export function iniciarDemo() {
  const url = new URL(window.location.href);
  const pedida = url.searchParams.has("demo");
  if (pedida) {
    url.searchParams.delete("demo");
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
  }
  const guardada = leer(CLAVE);
  if (guardada?.caducada) {
    demo.fase = "caducada";
  } else if (guardada?.fin) {
    fin = guardada.fin;
    demo.fase = "activa";
    actualizarReloj();
  } else if (pedida) {
    borrar(CLAVE_DATOS);
    fin = Date.now() + DEMO_MS;
    guardar(CLAVE, { fin });
    demo.fase = "activa";
    actualizarReloj();
  }
}

/** Calcula lo que queda a partir de la hora de fin (una pestaña en segundo plano no se retrasa) */
export function actualizarReloj() {
  if (demo.fase !== "activa") return;
  demo.restante = Math.max(0, fin - Date.now());
  if (!demo.restante) {
    demo.fase = "caducada";
    guardar(CLAVE, { caducada: true });
    borrar(CLAVE_DATOS);
  }
}

/** Sale de la demo con una carga completa: los datos ficticios y los reales nunca comparten pantalla */
export function salirDemo(destino = "/") {
  borrar(CLAVE);
  borrar(CLAVE_DATOS);
  window.location.assign(destino);
}

/** Datos de ejemplo como al principio. El reloj no se reinicia. */
export function reiniciarDatosDemo() {
  borrar(CLAVE_DATOS);
  window.location.reload();
}

/** 899000 -> "14:59" */
export function formatoRestante(ms) {
  const s = Math.ceil(Math.max(0, ms) / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}
