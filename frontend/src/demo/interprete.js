// Imitación del asistente de IA para la demo: entiende frases sencillas sin salir del navegador.
// La app real usa un modelo de IA; aquí no se llama a nadie.
import { isoFecha } from "../utils.js";

const DIAS = ["domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado"];
const AVISO = "Demo: interpretación simplificada en tu navegador. La app real usa IA.";
const EJEMPLO = "En la demo entiendo frases sencillas, como «ayer de 8 a 14 y de 16 a 19 en la obra».";

// Quitar acentos letra a letra no cambia la longitud: las posiciones sirven en el texto original
const sinAcentos = (t) => t.normalize("NFD").replace(/\p{M}/gu, "");

function fechasMencionadas(texto, hoy) {
  const hace = (n) => isoFecha(new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - n));
  const re = /\b(anteayer|antes de ayer|ayer|hoy|domingo|lunes|martes|miercoles|jueves|viernes|sabado)\b/g;
  return [...texto.matchAll(re)].map((m) => {
    const palabra = m[1];
    let atras;
    if (palabra === "hoy") atras = 0;
    else if (palabra === "ayer") atras = 1;
    else if (palabra === "anteayer" || palabra === "antes de ayer") atras = 2;
    else atras = (hoy.getDay() - DIAS.indexOf(palabra) + 7) % 7;
    return { en: m.index, fecha: hace(atras) };
  });
}

const HORA = String.raw`(\d{1,2})(?:[:.h](\d{2}))?(?:\s*h(?:oras)?\b)?(\s+y\s+media|\s+y\s+cuarto)?`;
const TRAMO = new RegExp(
  String.raw`\b${HORA}\s*(?:\ba\b|\bhasta\b|-)\s*(?:las\s+)?${HORA}(\s+de\s+la\s+(?:tarde|noche))?`,
  "g",
);

const minutos = (hora, min, extra) => Number(hora) * 60 + (min ? Number(min) : /media/.test(extra || "") ? 30 : extra ? 15 : 0);
const aHHMM = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

function tramos(texto) {
  const lista = [];
  for (const m of texto.matchAll(TRAMO)) {
    let entrada = minutos(m[1], m[2], m[3]);
    let salida = minutos(m[4], m[5], m[6]);
    if (m[7]) {
      if (entrada < 720 && entrada + 720 < salida + 720) entrada += 720;
      if (salida < 720) salida += 720;
    } else if (salida <= entrada && salida <= 720) {
      salida += 720; // "de 9 a 5" es de 9:00 a 17:00
    }
    if (entrada >= 24 * 60 || salida >= 24 * 60 || salida <= entrada) continue;
    lista.push({ en: m.index, entrada, salida });
  }
  return lista;
}

/** "en la obra de Sants" -> "Obra de Sants" (o el lugar habitual que coincida) */
function lugarDe(original, plano, habituales) {
  const conocido = habituales.find((l) => plano.includes(sinAcentos(l.toLowerCase())));
  if (conocido) return conocido;
  const re =
    /\ben\s+(?:el\s+|la\s+|los\s+|las\s+)?(?!la tarde|la manana|la noche)(.+?)(?=\s+(?:de\s+(?:las\s+)?\d|desde\b|con\b|sin\b|ayer\b|hoy\b|anteayer\b|y\s+(?:de\b|en\b|ayer\b|hoy\b))|\s*[,.;]|\s*$)/;
  const m = re.exec(plano);
  if (!m) return "";
  const inicio = m.index + m[0].length - m[1].length;
  const lugar = original.slice(inicio, inicio + m[1].length).trim();
  return (lugar.charAt(0).toUpperCase() + lugar.slice(1)).slice(0, 200);
}

export function interpretar(texto, hoy = new Date(), habituales = []) {
  const original = texto.normalize("NFC");
  const plano = sinAcentos(original.toLowerCase());
  const encontrados = tramos(plano);
  if (!encontrados.length) return { registros: [], aviso: EJEMPLO };

  const fechas = fechasMencionadas(plano, hoy);
  const fechaDe = (en) =>
    (fechas.filter((f) => f.en < en).at(-1) ?? fechas.find((f) => f.en > en))?.fecha ?? isoFecha(hoy);

  let lugar = lugarDe(original, plano, habituales);
  let aviso = AVISO;
  if (!lugar && habituales.length) {
    lugar = habituales[0];
    aviso = `${AVISO} No has dicho dónde: he puesto tu lugar más habitual.`;
  }

  // "con comida" resta 1 h al tramo más largo
  const conComida = /\b(comida|comer|almuerzo)\b/.test(plano) && !/\bsin\s+(?:parar\s+(?:a|para)\s+)?(comida|comer|almuerzo)\b/.test(plano);
  const largo = encontrados.reduce((a, b) => (b.salida - b.entrada > a.salida - a.entrada ? b : a));

  const registros = encontrados.map((t) => ({
    fecha: fechaDe(t.en),
    hora_entrada: aHHMM(t.entrada),
    hora_salida: aHHMM(t.salida),
    lugar,
    descanso_comida: conComida && t === largo && t.salida - t.entrada > 60,
    descripcion: "",
  }));
  registros.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.hora_entrada.localeCompare(b.hora_entrada));
  return { registros, aviso };
}
