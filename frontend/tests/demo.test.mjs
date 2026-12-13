// Pruebas del modo demo: node --test tests/
import assert from "node:assert/strict";
import { beforeEach, describe, it, mock } from "node:test";

const almacen = new Map();
const navegaciones = [];
globalThis.sessionStorage = {
  getItem: (k) => almacen.get(k) ?? null,
  setItem: (k, v) => void almacen.set(k, String(v)),
  removeItem: (k) => void almacen.delete(k),
};
globalThis.window = {
  location: { href: "https://app.test/?demo=1", assign: (u) => navegaciones.push(u), reload: () => navegaciones.push("reload") },
  history: { replaceState: (_a, _b, u) => (window.location.href = `https://app.test${u}`) },
};

const session = await import("../src/demo/session.js");
const { demoAdapter } = await import("../src/demo/servidor.js");
const { crearDatos } = await import("../src/demo/datos.js");
const { interpretar } = await import("../src/demo/interprete.js");

const pedir = async (method, url, data) => {
  try {
    const r = await demoAdapter({ method, url, data: data && JSON.stringify(data) });
    return { status: r.status, data: r.data };
  } catch (err) {
    return { status: err.response.status, data: err.response.data };
  }
};

describe("sesión de la demo", () => {
  beforeEach(() => {
    almacen.clear();
    navegaciones.length = 0;
    session.demo.fase = "off";
    window.location.href = "https://app.test/?demo=1";
  });

  it("empieza con ?demo=1, quita el parámetro y dura 15 minutos", () => {
    mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
    session.iniciarDemo();
    assert.equal(session.demo.fase, "activa");
    assert.equal(session.formatoRestante(session.demo.restante), "15:00");
    assert.equal(window.location.href, "https://app.test/");

    mock.timers.setTime(1_000_000 + 60_000);
    session.iniciarDemo(); // recargar no reinicia el reloj
    assert.equal(session.formatoRestante(session.demo.restante), "14:00");

    mock.timers.setTime(1_000_000 + session.DEMO_MS);
    session.actualizarReloj();
    assert.equal(session.demo.fase, "caducada");

    session.demo.fase = "off";
    window.location.href = "https://app.test/?demo=1";
    session.iniciarDemo(); // caducada sigue caducada hasta pulsar un botón
    assert.equal(session.demo.fase, "caducada");
    mock.timers.reset();
  });

  it("sin ?demo=1 no hace nada", () => {
    window.location.href = "https://app.test/#/perfil";
    session.iniciarDemo();
    assert.equal(session.demo.fase, "off");
  });

  it("salir borra todo y carga la página de nuevo", () => {
    session.iniciarDemo();
    session.salirDemo();
    assert.equal(almacen.size, 0);
    assert.deepEqual(navegaciones, ["/"]);
  });
});

describe("servidor simulado", () => {
  beforeEach(() => almacen.clear());

  it("tiene datos de ejemplo y el usuario demo", async () => {
    const me = await pedir("get", "me/");
    assert.equal(me.data.nombre, "Demo");
    const r = await pedir("get", "registros/");
    assert.ok(r.data.registros.length >= 20);
    assert.ok(r.data.totales.sueldo_total > 0);
    assert.equal((await pedir("get", "lugares/")).data.length, 3);
  });

  it("crea, edita y borra un registro sin duplicarlo al reenviar", async () => {
    const nuevo = { fecha: "2026-12-10", hora_entrada: "08:00", hora_salida: "17:00", lugar: "Obra", descanso_comida: true, client_id: "abc" };
    const a = await pedir("post", "registros/", nuevo);
    const b = await pedir("post", "registros/", nuevo);
    assert.equal(a.status, 201);
    assert.equal(a.data.sueldo_registro, 100);
    assert.equal(b.data.id, a.data.id);

    const c = await pedir("put", `registros/${a.data.id}/`, { hora_salida: "18:00" });
    assert.equal(c.data.sueldo_registro, 112.5);
    assert.equal((await pedir("delete", `registros/${a.data.id}/`)).status, 204);
    assert.equal((await pedir("delete", `registros/${a.data.id}/`)).status, 404);
  });

  it("rechaza lo mismo que el servidor real", async () => {
    const base = { fecha: "2026-12-10", hora_entrada: "09:00", hora_salida: "08:00", lugar: "Obra" };
    assert.equal((await pedir("post", "registros/", base)).status, 400);
    assert.equal((await pedir("post", "registros/", { ...base, hora_salida: "12:00", lugar: "" })).status, 400);
    assert.equal((await pedir("patch", "me/", { sueldo_por_hora: 0 })).status, 400);
  });

  it("ficha: empieza, cambia y termina una jornada", async () => {
    const datos = { fecha: "2026-12-10", hora_entrada: "08:00", lugar: "Oficina" };
    assert.equal((await pedir("post", "jornada/iniciar/", datos)).status, 201);
    assert.equal((await pedir("post", "jornada/iniciar/", datos)).status, 409);
    await pedir("patch", "jornada/", { descanso_comida: true });
    const fin = await pedir("post", "jornada/terminar/", { fecha: "2026-12-10", hora_salida: "16:00" });
    assert.equal(fin.status, 201);
    assert.equal(fin.data.duracion_trabajada, 7 * 3600);
    assert.equal((await pedir("get", "jornada/")).data.activa, null);
  });

  it("no inventa rutas: lo demás da 404", async () => {
    assert.equal((await pedir("post", "register/", {})).status, 404);
  });

  it("los datos del día son siempre los mismos y sin fechas futuras", () => {
    const hoy = new Date(2026, 11, 13);
    assert.deepEqual(crearDatos(hoy), crearDatos(hoy));
    assert.ok(crearDatos(hoy).registros.every((r) => r.fecha < "2026-12-13"));
  });
});

describe("asistente simulado", () => {
  const hoy = new Date(2026, 11, 13); // domingo
  const lugares = ["Obra Diagonal", "Oficina"];

  it("entiende dos tramos de ayer y el lugar", () => {
    const r = interpretar("ayer de 8 a 14 y de 16 a 19 en la obra de Sants", hoy, lugares);
    assert.deepEqual(
      r.registros.map((x) => [x.fecha, x.hora_entrada, x.hora_salida, x.lugar]),
      [
        ["2026-12-12", "08:00", "14:00", "Obra de Sants"],
        ["2026-12-12", "16:00", "19:00", "Obra de Sants"],
      ],
    );
  });

  it("entiende «de 9 a 5», comida, días de la semana y lugares habituales", () => {
    const r = interpretar("El viernes de 9 a 5 en la oficina, con una hora para comer", hoy, lugares);
    assert.deepEqual(
      [r.registros[0].fecha, r.registros[0].hora_salida, r.registros[0].lugar, r.registros[0].descanso_comida],
      ["2026-12-11", "17:00", "Oficina", true],
    );
  });

  it("reparte los días y entiende «y media» y «de la tarde»", () => {
    const r = interpretar("ayer de 8 y media a 13 y hoy de 4 a 7 de la tarde", hoy, lugares);
    assert.deepEqual(
      r.registros.map((x) => [x.fecha, x.hora_entrada, x.hora_salida]),
      [
        ["2026-12-12", "08:30", "13:00"],
        ["2026-12-13", "16:00", "19:00"],
      ],
    );
    assert.match(r.aviso, /lugar más habitual/);
  });

  it("si no hay horas no inventa nada", () => {
    assert.deepEqual(interpretar("he trabajado mucho", hoy, lugares).registros, []);
  });
});
