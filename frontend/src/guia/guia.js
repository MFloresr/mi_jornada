// Guías paso a paso de Mi Jornada con Driver.js: una por pantalla, la lanza el botón «Guía».
// Driver.js se descarga solo al pulsar. Solo se enseñan los pasos cuyo elemento está en pantalla
// (p. ej. el cuadro de la IA solo existe en escritorio y si la IA está disponible).

const visible = (e) => !!e && e.getClientRects().length > 0;
/** Primer elemento visible de cualquiera de los selectores (el menú, el botón de añadir... cambian entre móvil y escritorio). */
const primero = (...selectores) => () => selectores.flatMap((s) => [...document.querySelectorAll(s)]).find(visible) ?? null;
const seccionDe = (selector) => () => document.querySelector(selector)?.closest("section") ?? null;
const botonCon = (texto) => () => [...document.querySelectorAll("main button")].find((b) => b.textContent.includes(texto) && visible(b)) ?? null;

const MENU = { el: primero('nav[aria-label="Navegación principal"]'), titulo: "Tus secciones", texto: "Hoy, Registros, Calendario, Estadísticas y Perfil: todo lo que tiene la app, a un toque.", lado: "top" };
const NUEVO = { el: primero('button[aria-label="Añadir registro"]', "aside button.btn-primary"), titulo: "Añadir un registro", texto: "Apunta una jornada a mano: día, hora de entrada y salida, lugar y si hubo descanso para comer.", lado: "left" };
const INSTALAR = { el: primero("[data-guia=instalar]"), titulo: "Instálala como app", texto: "Ábrela desde la pantalla de inicio, a pantalla completa y también sin conexión. Este paso solo aparece si tu dispositivo permite instalarla.", lado: "left" };

const GUIAS = {
  hoy: [
    { el: primero('section[aria-label="Jornada en curso"]', 'section[aria-label="Empezar jornada"]'), titulo: "Ficha tu jornada", texto: "Pulsa para empezar a trabajar y otra vez al acabar: Mi Jornada apunta la hora y el lugar por ti.", lado: "bottom" },
    { el: primero('form[aria-label="Escribir la jornada con IA"]'), titulo: "Escríbela con IA", texto: "Cuéntalo con tus palabras («hoy de 8 a 17 en Obra Sants con comida») y la IA rellena el registro. Siempre te pide confirmar antes de guardar.", lado: "bottom" },
    { el: () => document.querySelector("main .grid.grid-cols-2"), titulo: "Esta semana y este mes", texto: "Las horas y lo que llevas ganado, calculado con tu sueldo por hora.", lado: "bottom" },
    { el: seccionDe("#t-recientes"), titulo: "Últimos días", texto: "Toca un día para editarlo. «Repetir el último» copia la jornada anterior en un toque.", lado: "top" },
    NUEVO, INSTALAR, MENU,
  ],
  registros: [
    { el: botonCon("Exportar CSV"), titulo: "Exporta tus registros", texto: "Descarga una hoja de cálculo con todo lo que ves, lista para abrir en Excel.", lado: "bottom" },
    { el: () => document.querySelector("main section"), titulo: "Tus jornadas por mes", texto: "Toca cualquier día para corregir la hora, el lugar o borrarlo.", lado: "top" },
    NUEVO, INSTALAR, MENU,
  ],
  calendario: [
    { el: () => document.querySelector('button[aria-label="Mes anterior"]')?.parentElement ?? null, titulo: "Cambia de mes", texto: "Avanza o retrocede para revisar cualquier mes.", lado: "bottom" },
    { el: () => document.querySelector('section[aria-label="Días del mes"]'), titulo: "El mes de un vistazo", texto: "Los días con trabajo aparecen marcados, con sus horas. Toca uno para ver el detalle.", lado: "top" },
    { el: () => document.querySelector('section[aria-live="polite"]'), titulo: "El detalle del día", texto: "Lo que apuntaste ese día, con la opción de editarlo o añadir otro.", lado: "top" },
    NUEVO, INSTALAR, MENU,
  ],
  estadisticas: [
    { el: () => document.querySelector('button[aria-label="Mes anterior"]')?.parentElement ?? null, titulo: "Elige el mes", texto: "Compara las horas y el dinero de un mes con otro.", lado: "bottom" },
    { el: () => document.querySelectorAll("main section")[0] ?? null, titulo: "Horas por día", texto: "Cuánto trabajaste cada día del mes.", lado: "top" },
    { el: () => document.querySelectorAll("main section")[1] ?? null, titulo: "Por lugar", texto: "Cuántas horas y cuánto dinero te ha dado cada lugar de trabajo.", lado: "top" },
    INSTALAR, MENU,
  ],
  perfil: [
    { el: () => document.querySelector("main > section"), titulo: "Tu perfil", texto: "Tu nombre y tu cuenta.", lado: "bottom" },
    { el: () => document.querySelectorAll("main > section")[1] ?? null, titulo: "Tu sueldo por hora", texto: "Con él se calcula lo que ganas. Puedes cambiarlo cuando quieras; los registros nuevos usan el valor actual.", lado: "top" },
    { el: seccionDe("#t-sync"), titulo: "Conexión y datos", texto: "Si apuntas algo sin cobertura, se guarda en el móvil y se envía solo cuando vuelve la conexión.", lado: "top" },
    { el: seccionDe("#t-app"), titulo: "Instalar la app", texto: "Ábrela desde la pantalla de inicio, a pantalla completa y sin conexión.", lado: "top" },
    MENU,
  ],
};

export const hayGuia = (vista) => vista in GUIAS;
const COLORES = ["--color-base-100", "--color-base-content", "--color-primary", "--color-primary-content", "--color-base-300"];

export async function iniciarGuia(vista) {
  if (!hayGuia(vista)) return;
  const [{ driver }] = await Promise.all([import("driver.js"), import("driver.js/dist/driver.css")]);
  const pasos = GUIAS[vista]
    .map((p) => ({ p, elemento: typeof p.el === "string" ? document.querySelector(p.el) : p.el() }))
    .filter((x) => visible(x.elemento))
    .map(({ p, elemento }) => ({ element: elemento, popover: { title: p.titulo, description: p.texto, side: p.lado ?? "bottom", align: "center" } }));
  if (!pasos.length) return;

  // El globo cuelga de <body>: ahí no llegan las variables del tema de DaisyUI (viven en <html>), así que se copian
  const raiz = getComputedStyle(document.documentElement);
  for (const c of COLORES) document.body.style.setProperty(c, raiz.getPropertyValue(c));
  const sinMovimiento = matchMedia("(prefers-reduced-motion: reduce)").matches;
  driver({
    steps: pasos,
    showProgress: true,
    progressText: "{{current}} de {{total}}",
    nextBtnText: "Siguiente",
    prevBtnText: "Anterior",
    doneBtnText: "Entendido",
    closeBtnLabel: "Cerrar la guía",
    popoverClass: "guia-jornada",
    animate: !sinMovimiento,
    smoothScroll: !sinMovimiento,
    stagePadding: 6,
    stageRadius: 14,
    overlayOpacity: 0.62,
    onDestroyed: () => { for (const c of COLORES) document.body.style.removeProperty(c); },
  }).drive();
}
