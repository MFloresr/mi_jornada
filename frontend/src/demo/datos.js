// Datos inventados de la demo: unas 5 semanas de registros en torno a la fecha de hoy
import { calcularRegistro } from "../offline/cola.js";
import { isoFecha } from "../utils.js";

export const SUELDO_DEMO = 12.5;
const LUGARES = ["Obra Diagonal", "Taller Poblenou", "Oficina"];
const DESCRIPCIONES = ["Instalación", "Revisión", "Mantenimiento", "Montaje", ""];

/** Aleatorio con semilla: los mismos datos durante todo el día, distintos de un día a otro */
function azarCon(semilla) {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hh = (n) => `${String(n).padStart(2, "0")}:00`;

export function crearDatos(hoy = new Date()) {
  const azar = azarCon(Number(isoFecha(hoy).replaceAll("-", "")));
  const elegir = (lista) => lista[Math.floor(azar() * lista.length)];
  const registros = [];
  let id = 1;

  const registro = (fecha, entrada, salida, lugar, descripcion, comida = false) => {
    const r = {
      fecha,
      hora_entrada: hh(entrada),
      hora_salida: hh(salida),
      lugar,
      descripcion,
      descanso_comida: comida,
      sueldo_por_hora: SUELDO_DEMO,
    };
    registros.push({ id: id++, client_id: null, ...r, ...calcularRegistro(r) });
  };

  for (let atras = 35; atras >= 1; atras--) {
    const dia = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - atras);
    if (dia.getDay() === 0 || dia.getDay() === 6) continue;
    const fecha = isoFecha(dia);
    const suerte = azar();
    const lugar = suerte < 0.5 ? LUGARES[0] : suerte < 0.8 ? LUGARES[1] : LUGARES[2];
    if (azar() < 0.35) {
      // jornada partida
      registro(fecha, 8, 14, lugar, "Montaje");
      registro(fecha, 16, elegir([18, 19]), lugar, "Acabados");
    } else {
      registro(fecha, elegir([7, 8]), elegir([16, 17]), lugar, elegir(DESCRIPCIONES), true);
    }
  }

  return {
    usuario: {
      username: "demo",
      email: "demo@demo.invalid",
      nombre: "Demo",
      es_admin: false,
      sueldo_por_hora: SUELDO_DEMO,
      ia_disponible: true,
    },
    registros,
    jornada: null,
    siguienteId: id,
  };
}
