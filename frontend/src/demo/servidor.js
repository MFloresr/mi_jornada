// Servidor simulado de la demo: un adaptador de axios que responde en el navegador con las mismas
// formas que la API de Django. Ninguna petición sale de aquí.
import { AxiosError } from "axios";
import { calcularRegistro, validarRegistro } from "../offline/cola.js";
import { ahoraHHMM, isoFecha } from "../utils.js";
import { crearDatos } from "./datos.js";
import { interpretar } from "./interprete.js";
import { CLAVE_DATOS, guardar, leer } from "./session.js";

const leerDatos = () => leer(CLAVE_DATOS) ?? crearDatos();

const error = (status, data) => ({ status, data });
const detalle = (status, texto) => error(status, { detail: texto });

const ordenar = (registros) =>
  [...registros].sort((a, b) => b.fecha.localeCompare(a.fecha) || b.hora_entrada.localeCompare(a.hora_entrada));

function lugaresDe(db) {
  const veces = new Map();
  for (const r of db.registros) if (r.lugar) veces.set(r.lugar, (veces.get(r.lugar) || 0) + 1);
  return [...veces].sort((a, b) => b[1] - a[1]).map(([lugar]) => lugar).slice(0, 10);
}

/** Valida y calcula un registro. Devuelve { error } o { registro }. */
function preparar(db, datos, anterior = null) {
  const r = { descripcion: "", descanso_comida: false, ...anterior, ...datos };
  r.lugar = String(r.lugar || "").trim();
  if (!r.lugar) return { error: error(400, { lugar: ["Escribe el lugar."] }) };
  const problema = validarRegistro(r);
  if (problema) return { error: detalle(400, problema) };
  r.sueldo_por_hora = datos.sueldo_por_hora ?? anterior?.sueldo_por_hora ?? db.usuario.sueldo_por_hora;
  r.hora_entrada = r.hora_entrada.slice(0, 5);
  r.hora_salida = r.hora_salida.slice(0, 5);
  return { registro: { ...r, ...calcularRegistro(r) } };
}

function crear(db, datos) {
  const repetido = datos.client_id && db.registros.find((r) => r.client_id === datos.client_id);
  if (repetido) return { status: 200, data: repetido };
  const { error: malo, registro } = preparar(db, datos);
  if (malo) return malo;
  const nuevo = { ...registro, id: db.siguienteId++, client_id: datos.client_id ?? null };
  db.registros.push(nuevo);
  return { status: 201, data: nuevo };
}

function rutas(db, metodo, ruta, datos) {
  const id = Number(ruta.match(/^registros\/(\d+)\/$/)?.[1]);

  if (ruta === "csrf-ping/") return { data: { detail: "ok" } };
  if (ruta === "logout/") return { data: { detail: "Logout correcto" } };

  if (ruta === "me/") {
    if (metodo === "patch") {
      const sueldo = Math.round(Number(datos.sueldo_por_hora) * 100) / 100;
      if (!(sueldo >= 0.01 && sueldo <= 999.99)) return detalle(400, "El sueldo por hora debe estar entre 0,01 € y 999,99 €.");
      db.usuario.sueldo_por_hora = sueldo;
    }
    return { data: db.usuario };
  }

  if (ruta === "registros/") {
    if (metodo === "post") return crear(db, datos);
    const registros = ordenar(db.registros);
    return {
      data: {
        es_admin: false,
        registros,
        totales: {
          duracion_trabajada_segundos: registros.reduce((s, r) => s + r.duracion_trabajada, 0),
          sueldo_total: Math.round(registros.reduce((s, r) => s + r.sueldo_registro, 0) * 100) / 100,
        },
      },
    };
  }

  if (id) {
    const i = db.registros.findIndex((r) => r.id === id);
    if (i < 0) return detalle(404, "No encontrado.");
    if (metodo === "delete") {
      db.registros.splice(i, 1);
      return { status: 204, data: "" };
    }
    const { error: malo, registro } = preparar(db, datos, db.registros[i]);
    if (malo) return malo;
    db.registros[i] = registro;
    return { data: registro };
  }

  if (ruta === "lugares/") return { data: lugaresDe(db) };

  if (ruta === "jornada/iniciar/") {
    if (db.jornada) return detalle(409, "Ya tienes una jornada en curso");
    db.jornada = {
      fecha: datos.fecha || isoFecha(new Date()),
      hora_entrada: datos.hora_entrada || ahoraHHMM(),
      lugar: String(datos.lugar || "").trim(),
      descanso_comida: !!datos.descanso_comida,
    };
    return { status: 201, data: { activa: db.jornada } };
  }

  if (ruta === "jornada/terminar/") {
    const j = db.jornada;
    if (!j) {
      const ya = datos.client_id && db.registros.find((r) => r.client_id === datos.client_id);
      return ya ? { data: ya } : detalle(404, "No hay ninguna jornada en curso");
    }
    const fecha = datos.fecha || isoFecha(new Date());
    if (fecha !== j.fecha) {
      return error(409, { detail: "La jornada empezó otro día. Revisa las horas y guárdala a mano.", activa: j });
    }
    const r = crear(db, { ...j, hora_salida: datos.hora_salida || ahoraHHMM(), client_id: datos.client_id });
    if (r.status === 201) db.jornada = null;
    return r;
  }

  if (ruta === "jornada/") {
    if (metodo === "get") return { data: { activa: db.jornada } };
    if (!db.jornada) return detalle(404, "No hay ninguna jornada en curso");
    if (metodo === "delete") {
      db.jornada = null;
      return { status: 204, data: "" };
    }
    if ("lugar" in datos) db.jornada.lugar = String(datos.lugar || "").trim();
    if ("descanso_comida" in datos) db.jornada.descanso_comida = !!datos.descanso_comida;
    return { data: { activa: db.jornada } };
  }

  if (ruta === "ia/interpretar/") {
    const texto = String(datos.texto || "").trim();
    if (!texto) return detalle(400, "Escribe cómo ha sido tu jornada");
    return { data: interpretar(texto, new Date(), lugaresDe(db)) };
  }

  return detalle(404, "No disponible en la demo");
}

export async function demoAdapter(config) {
  const db = leerDatos();
  const ruta = String(config.url).split("?")[0].replace(/^\/?(api\/)?/, "");
  const datos = typeof config.data === "string" ? JSON.parse(config.data || "{}") : config.data || {};
  const { status = 200, data } = rutas(db, (config.method || "get").toLowerCase(), ruta, datos);
  guardar(CLAVE_DATOS, db);

  // Copia: que la app no pueda cambiar los datos del "servidor" sin querer
  const respuesta = { data: structuredClone(data), status, statusText: String(status), headers: {}, config, request: {} };
  if (status >= 400) throw new AxiosError(`Error ${status}`, AxiosError.ERR_BAD_REQUEST, config, {}, respuesta);
  return respuesta;
}
