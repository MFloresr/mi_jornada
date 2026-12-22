import json
from datetime import date, datetime, time
from unittest import mock
from zoneinfo import ZoneInfo

from django.contrib.auth.models import User
from django.test import TestCase
from rest_framework.test import APIClient

from .models import JornadaActiva, Registro, UsoIA

MADRID = ZoneInfo("Europe/Madrid")


def a_las(y, m, d, hh, mm):
    return datetime(y, m, d, hh, mm, tzinfo=MADRID)


class BaseAPITest(TestCase):
    def setUp(self):
        self.user = User.objects.create_user("mario", "mario@example.com", "clave-segura-123")
        self.user.profile.sueldo_por_hora = 12
        self.user.profile.save()
        self.client = APIClient()
        self.client.force_authenticate(self.user)


class MeTests(TestCase):
    def test_sin_sesion_devuelve_401(self):
        self.assertEqual(self.client.get("/api/me/").status_code, 401)

    def test_con_sesion_devuelve_datos(self):
        user = User.objects.create_user("ana", "ana@example.com", "clave-segura-123")
        self.client.force_login(user)
        data = self.client.get("/api/me/").json()
        self.assertEqual(data["email"], "ana@example.com")
        self.assertEqual(data["sueldo_por_hora"], 10.0)


class JornadaTests(BaseAPITest):
    @mock.patch("django.utils.timezone.now", return_value=a_las(2026, 9, 23, 8, 2))
    def test_iniciar_y_terminar_crea_registro(self, _now):
        r = self.client.post("/api/jornada/iniciar/", {"lugar": "Obra Sants"}, format="json")
        self.assertEqual(r.status_code, 201)
        self.assertEqual(r.json()["activa"]["hora_entrada"], "08:02")

        self.assertEqual(
            self.client.post("/api/jornada/iniciar/").status_code, 409
        )
        self.client.patch("/api/jornada/", {"descanso_comida": True}, format="json")

        _now.return_value = a_las(2026, 9, 23, 17, 2)
        r = self.client.post("/api/jornada/terminar/")
        self.assertEqual(r.status_code, 201)
        reg = Registro.objects.get()
        self.assertEqual(reg.hora_salida, time(17, 2))
        self.assertEqual(reg.lugar, "Obra Sants")
        self.assertEqual(float(reg.sueldo_registro), 96.0)
        self.assertFalse(JornadaActiva.objects.exists())

    def test_terminar_otro_dia_devuelve_409(self):
        JornadaActiva.objects.create(usuario=self.user, fecha=date(2026, 9, 22), hora_entrada=time(22, 0))
        with mock.patch("django.utils.timezone.now", return_value=a_las(2026, 9, 23, 2, 0)):
            r = self.client.post("/api/jornada/terminar/")
        self.assertEqual(r.status_code, 409)
        self.assertTrue(JornadaActiva.objects.exists())

    def test_descartar(self):
        JornadaActiva.objects.create(usuario=self.user, fecha=date(2026, 9, 23), hora_entrada=time(8, 0))
        self.assertEqual(self.client.delete("/api/jornada/").status_code, 204)
        self.assertEqual(self.client.get("/api/jornada/").json(), {"activa": None})


class RegistroValidacionTests(BaseAPITest):
    def crear(self, **extra):
        data = {"fecha": "2026-09-22", "hora_entrada": "08:00", "hora_salida": "17:00", "lugar": "Obra Sants"}
        data.update(extra)
        return self.client.post("/api/registros/", data, format="json")

    def test_sin_sueldo_usa_el_del_perfil(self):
        r = self.crear(descanso_comida=True)
        self.assertEqual(r.status_code, 201)
        self.assertEqual(r.json()["sueldo_registro"], 96.0)

    def test_salida_antes_de_entrada(self):
        self.assertEqual(self.crear(hora_salida="07:00").status_code, 400)

    def test_comida_en_jornada_corta(self):
        self.assertEqual(self.crear(hora_salida="08:45", descanso_comida=True).status_code, 400)


class IATests(BaseAPITest):
    def respuesta_falsa(self, datos, stop_reason="end_turn"):
        bloque = mock.Mock(type="text", text=json.dumps(datos))
        return mock.Mock(stop_reason=stop_reason, content=[bloque], _request_id="req_test")

    def llamar(self, texto, datos=None, **kw):
        # Proveedor Claude: GEMINI_API_KEY vacía para que no tenga prioridad
        with mock.patch.dict("os.environ", {"ANTHROPIC_API_KEY": "sk-test", "GEMINI_API_KEY": ""}), \
             mock.patch("time_tracker.ia.anthropic.Anthropic") as cliente, \
             mock.patch("django.utils.timezone.now", return_value=a_las(2026, 9, 23, 18, 0)):
            if datos is not None:
                cliente.return_value.beta.messages.create.return_value = self.respuesta_falsa(datos, **kw)
            r = self.client.post("/api/ia/interpretar/", {"texto": texto}, format="json")
            return r, cliente

    def test_sin_clave_no_disponible(self):
        self.client.force_login(self.user)
        with mock.patch.dict("os.environ", {}, clear=True):
            self.assertFalse(self.client.get("/api/me/").json()["ia_disponible"])
            self.assertEqual(self.client.post("/api/ia/interpretar/", {"texto": "x"}, format="json").status_code, 503)

    def test_interpreta_y_valida(self):
        Registro.objects.create(usuario=self.user, fecha=date(2026, 9, 1), hora_entrada=time(8), hora_salida=time(9), lugar="Obra Sants")
        datos = {
            "registros": [
                {"fecha": "2026-09-22", "hora_entrada": "16:00", "hora_salida": "19:00", "lugar": "Obra Sants", "descanso_comida": False, "descripcion": ""},
                {"fecha": "2026-09-22", "hora_entrada": "08:00", "hora_salida": "14:00", "lugar": "Obra Sants", "descanso_comida": False, "descripcion": ""},
                {"fecha": "2026-09-22", "hora_entrada": "20:00", "hora_salida": "19:00", "lugar": "", "descanso_comida": False, "descripcion": ""},
            ],
            "aviso": "",
        }
        r, cliente = self.llamar("ayer de 8 a 14 y de 16 a 19 en la obra de Sants", datos)
        self.assertEqual(r.status_code, 200)
        cuerpo = r.json()
        self.assertEqual([x["hora_entrada"] for x in cuerpo["registros"]], ["08:00", "16:00"])
        self.assertIn("quitado", cuerpo["aviso"])
        # El contexto incluye la fecha de hoy y los lugares habituales
        mensaje = cliente.return_value.beta.messages.create.call_args.kwargs["messages"][0]["content"]
        self.assertIn("2026-09-23", mensaje)
        self.assertIn("Obra Sants", mensaje)
        self.assertEqual(Registro.objects.count(), 1)  # no guarda nada

    def test_rechazo_del_modelo(self):
        r, _ = self.llamar("algo", {"registros": [], "aviso": ""}, stop_reason="refusal")
        self.assertEqual(r.status_code, 502)

    def test_salida_fuera_de_esquema(self):
        r, cliente = self.llamar("algo", {"registros": [], "aviso": ""}, stop_reason="schema_enforcement_failed")
        self.assertEqual(r.status_code, 502)
        self.assertEqual(cliente.return_value.beta.messages.create.call_args.kwargs["model"], "claude-opus-5-6")

    def test_limite_diario(self):
        UsoIA.objects.create(usuario=self.user, dia=date(2026, 9, 23), peticiones=40)
        r, cliente = self.llamar("hoy de 8 a 17", {"registros": [], "aviso": ""})
        self.assertEqual(r.status_code, 429)
        cliente.return_value.beta.messages.create.assert_not_called()


class IAGeminiTests(BaseAPITest):
    def test_gemini_tiene_prioridad_y_se_interpreta(self):
        datos = {
            "registros": [
                {"fecha": "2026-09-23", "hora_entrada": "08:00", "hora_salida": "17:00", "lugar": "Obra Sants", "descanso_comida": True, "descripcion": ""}
            ],
            "aviso": "",
        }
        entorno = {"GEMINI_API_KEY": "g-test", "ANTHROPIC_API_KEY": "sk-test"}
        with mock.patch.dict("os.environ", entorno), mock.patch("time_tracker.ia.genai.Client") as cliente, mock.patch(
            "time_tracker.ia.anthropic.Anthropic"
        ) as claude, mock.patch("django.utils.timezone.now", return_value=a_las(2026, 9, 23, 18, 0)):
            cliente.return_value.models.generate_content.return_value = mock.Mock(text=json.dumps(datos))
            r = self.client.post("/api/ia/interpretar/", {"texto": "hoy de 8 a 17 con comida"}, format="json")

        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["registros"][0]["hora_salida"], "17:00")
        claude.assert_not_called()
        llamada = cliente.return_value.models.generate_content.call_args.kwargs
        self.assertEqual(llamada["model"], "gemini-3.5-flash")
        self.assertEqual(llamada["config"].response_json_schema["required"], ["registros", "aviso"])

    def test_limite_gratuito_de_gemini(self):
        from google.genai import errors

        with mock.patch.dict("os.environ", {"GEMINI_API_KEY": "g-test"}), mock.patch("time_tracker.ia.genai.Client") as cliente:
            cliente.return_value.models.generate_content.side_effect = errors.ClientError(
                429, {"error": {"message": "quota", "status": "RESOURCE_EXHAUSTED"}}
            )
            r = self.client.post("/api/ia/interpretar/", {"texto": "hoy de 8 a 17"}, format="json")
        self.assertEqual(r.status_code, 502)
        self.assertIn("límite", r.json()["detail"])

    def test_gemini_saturado_prueba_otro_modelo(self):
        from google.genai import errors

        datos = {"registros": [], "aviso": "No dices las horas."}
        with mock.patch.dict("os.environ", {"GEMINI_API_KEY": "g-test"}), mock.patch("time_tracker.ia.genai.Client") as cliente:
            cliente.return_value.models.generate_content.side_effect = [
                errors.ServerError(503, {"error": {"message": "high demand", "status": "UNAVAILABLE"}}),
                mock.Mock(text=json.dumps(datos)),
            ]
            r = self.client.post("/api/ia/interpretar/", {"texto": "en la obra"}, format="json")
        self.assertEqual(r.status_code, 200)
        modelos = [c.kwargs["model"] for c in cliente.return_value.models.generate_content.call_args_list]
        self.assertEqual(modelos, ["gemini-3.5-flash", "gemini-3.5-flash-lite"])

    def test_todos_saturados(self):
        from google.genai import errors

        with mock.patch.dict("os.environ", {"GEMINI_API_KEY": "g-test"}), mock.patch("time_tracker.ia.genai.Client") as cliente:
            cliente.return_value.models.generate_content.side_effect = errors.ServerError(
                503, {"error": {"message": "high demand", "status": "UNAVAILABLE"}}
            )
            r = self.client.post("/api/ia/interpretar/", {"texto": "hoy de 8 a 17"}, format="json")
        self.assertEqual(r.status_code, 502)
        self.assertIn("saturado", r.json()["detail"])
        self.assertEqual(cliente.return_value.models.generate_content.call_count, 3)


class DemoTests(TestCase):
    def entrar(self):
        return self.client.post(
            "/api/login/",
            data=json.dumps({"email": "demo@example.com", "password": "demo-mi-jornada"}),
            content_type="application/json",
        )

    def setUp(self):
        from .demo import preparar_demo

        self.demo = preparar_demo()

    def test_crea_datos_ficticios_hasta_ayer(self):
        from django.utils import timezone

        registros = Registro.objects.filter(usuario=self.demo)
        self.assertGreater(registros.count(), 15)
        self.assertLess(max(r.fecha for r in registros), timezone.localdate())
        self.assertFalse(self.demo.is_staff or self.demo.is_superuser)

    def test_login_reinicia_si_lleva_mas_de_una_hora_sin_uso(self):
        from datetime import timedelta
        from django.utils import timezone

        Registro.objects.filter(usuario=self.demo).delete()
        User.objects.filter(pk=self.demo.pk).update(last_login=timezone.now() - timedelta(hours=2))
        self.assertEqual(self.entrar().status_code, 200)
        self.assertGreater(Registro.objects.filter(usuario=self.demo).count(), 15)
        # La sesión sigue siendo válida tras regenerar la demo (antes devolvía 401)
        self.assertEqual(self.client.get("/api/me/").status_code, 200)

    def test_login_no_reinicia_si_se_esta_usando(self):
        from django.utils import timezone

        Registro.objects.filter(usuario=self.demo).delete()
        User.objects.filter(pk=self.demo.pk).update(last_login=timezone.now())
        self.assertEqual(self.entrar().status_code, 200)
        self.assertEqual(Registro.objects.filter(usuario=self.demo).count(), 0)

    def test_no_se_puede_recuperar_su_contrasena(self):
        from .models import PasswordResetToken

        r = self.client.post(
            "/api/password-reset/", data=json.dumps({"email": "demo@example.com"}), content_type="application/json"
        )
        self.assertEqual(r.status_code, 200)
        self.assertFalse(PasswordResetToken.objects.filter(user=self.demo).exists())

    @mock.patch("time_tracker.ia.disponible", return_value=True)
    def test_limite_de_ia_propio(self, _):
        from django.test import override_settings
        from django.utils import timezone

        UsoIA.objects.create(usuario=self.demo, dia=timezone.localdate(), peticiones=15)
        self.client.force_login(self.demo)
        with override_settings(IA_LIMITE_DEMO=15):
            r = self.client.post("/api/ia/interpretar/", data={"texto": "ayer de 8 a 14"}, content_type="application/json")
        self.assertEqual(r.status_code, 429)

    def test_se_crea_al_entrar_si_no_existe(self):
        self.demo.delete()
        self.assertEqual(self.entrar().status_code, 200)
        self.assertTrue(User.objects.filter(email="demo@example.com").exists())

    def test_importes_calculados(self):
        r = Registro.objects.filter(usuario=self.demo, descanso_comida=True).first()
        horas = r.duracion_trabajada.total_seconds() / 3600
        self.assertEqual(float(r.sueldo_registro), round(horas * 12.5, 2))


class RegistroUsuarioTests(TestCase):
    def registrar(self, **datos):
        base = {"nombre": "Ana", "email": "Ana@Example.com", "password": "unaclave-larga-9"}
        base.update(datos)
        return self.client.post("/api/register/", data=json.dumps(base), content_type="application/json")

    def test_crea_usuario_y_abre_sesion(self):
        r = self.registrar()
        self.assertEqual(r.status_code, 201)
        u = User.objects.get(email="ana@example.com")
        self.assertEqual(u.first_name, "Ana")
        self.assertFalse(u.is_staff or u.is_superuser)
        self.assertTrue(u.check_password("unaclave-larga-9"))
        self.assertEqual(self.client.get("/api/me/").status_code, 200)

    def test_entra_despues_con_el_email_sin_distinguir_mayusculas(self):
        self.registrar()
        self.client.post("/api/logout/")
        r = self.client.post(
            "/api/login/",
            data=json.dumps({"email": "ANA@example.com", "password": "unaclave-larga-9"}),
            content_type="application/json",
        )
        self.assertEqual(r.status_code, 200)

    def test_rechaza_email_repetido(self):
        User.objects.create_user("ana@example.com", "ana@example.com", "otra-clave-larga-1")
        r = self.registrar()
        self.assertEqual(r.status_code, 400)
        self.assertIn("email", r.json()["errores"])
        self.assertEqual(User.objects.count(), 1)

    def test_rechaza_clave_debil_email_malo_y_nombre_vacio(self):
        self.assertIn("password", self.registrar(password="12345678").json()["errores"])
        self.assertIn("password", self.registrar(password="corta").json()["errores"])
        self.assertIn("email", self.registrar(email="no-es-un-email").json()["errores"])
        self.assertIn("nombre", self.registrar(nombre="  ").json()["errores"])
        self.assertEqual(User.objects.count(), 0)

    def test_no_se_puede_registrar_el_email_de_la_demo(self):
        r = self.registrar(email="demo@example.com")
        self.assertEqual(r.status_code, 400)
        self.assertIn("email", r.json()["errores"])

    def test_usuario_nuevo_tiene_perfil(self):
        self.registrar()
        self.assertEqual(float(User.objects.get(email="ana@example.com").profile.sueldo_por_hora), 10.0)


class SueldoPropioTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user("ana", "ana@example.com", "clave-segura-123")
        self.client.force_login(self.user)

    def cambiar(self, valor):
        return self.client.patch("/api/me/", data=json.dumps({"sueldo_por_hora": valor}), content_type="application/json")

    def test_por_defecto_son_10_euros(self):
        self.assertEqual(self.client.get("/api/me/").json()["sueldo_por_hora"], 10.0)

    def test_cada_usuario_cambia_el_suyo(self):
        otro = User.objects.create_user("luis", "luis@example.com", "clave-segura-123")
        r = self.cambiar(13.5)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["sueldo_por_hora"], 13.5)
        self.user.profile.refresh_from_db()
        otro.profile.refresh_from_db()
        self.assertEqual(float(self.user.profile.sueldo_por_hora), 13.5)
        self.assertEqual(float(otro.profile.sueldo_por_hora), 10.0)

    def test_acepta_coma_decimal_y_redondea(self):
        self.assertEqual(self.cambiar("12,345").json()["sueldo_por_hora"], 12.35)

    def test_rechaza_importes_no_validos(self):
        for malo in (0, -5, 1000, "abc", "", None):
            self.assertEqual(self.cambiar(malo).status_code, 400, malo)
        self.user.profile.refresh_from_db()
        self.assertEqual(float(self.user.profile.sueldo_por_hora), 10.0)

    def test_sin_sesion_no_puede_cambiarlo(self):
        self.client.logout()
        self.assertEqual(self.cambiar(20).status_code, 401)

    def test_no_cambia_los_registros_que_ya_existen(self):
        r = Registro(usuario=self.user, fecha=date(2026, 10, 1), hora_entrada=time(8), hora_salida=time(16), sueldo_por_hora=10)
        r.calcular_duraciones_y_sueldo()
        r.save()
        antes = Registro.objects.get(pk=r.pk).sueldo_registro
        self.cambiar(20)
        self.assertEqual(Registro.objects.get(pk=r.pk).sueldo_registro, antes)


class SincronizacionTests(BaseAPITest):
    """Lo que necesita el modo sin conexión: reenvíos sin duplicados y fichajes con la hora del dispositivo."""

    ID = "5f1e0d6a-2c4b-4b6e-9a43-0f2f6a3b7c11"

    def crear(self, **extra):
        datos = {"fecha": "2026-09-22", "hora_entrada": "08:00", "hora_salida": "17:00", "lugar": "Obra Sants"}
        datos.update(extra)
        return self.client.post("/api/registros/", datos, format="json")

    def test_reenviar_un_registro_no_lo_duplica(self):
        primero = self.crear(client_id=self.ID)
        segundo = self.crear(client_id=self.ID)
        self.assertEqual(primero.status_code, 201)
        self.assertEqual(segundo.status_code, 200)
        self.assertEqual(primero.json()["id"], segundo.json()["id"])
        self.assertEqual(Registro.objects.count(), 1)

    def test_el_identificador_es_por_usuario(self):
        otro = User.objects.create_user("lucia", "lucia@example.com", "clave-segura-123")
        self.crear(client_id=self.ID)
        cliente_otro = APIClient()
        cliente_otro.force_authenticate(otro)
        r = cliente_otro.post(
            "/api/registros/",
            {"fecha": "2026-09-22", "hora_entrada": "08:00", "hora_salida": "17:00", "lugar": "Taller", "client_id": self.ID},
            format="json",
        )
        self.assertEqual(r.status_code, 201)
        self.assertEqual(Registro.objects.count(), 2)

    def test_identificador_no_valido(self):
        self.assertEqual(self.crear(client_id="esto-no-es-un-uuid").status_code, 400)

    def test_sin_identificador_sigue_funcionando(self):
        self.assertEqual(self.crear().status_code, 201)
        self.assertEqual(self.crear().status_code, 201)
        self.assertEqual(Registro.objects.count(), 2)

    @mock.patch("django.utils.timezone.now", return_value=a_las(2026, 9, 23, 18, 0))
    def test_fichar_con_la_hora_del_dispositivo(self, _now):
        r = self.client.post(
            "/api/jornada/iniciar/",
            {"fecha": "2026-09-23", "hora_entrada": "08:05", "lugar": "Obra", "descanso_comida": True},
            format="json",
        )
        self.assertEqual(r.status_code, 201)
        self.assertEqual(r.json()["activa"]["hora_entrada"], "08:05")
        self.assertTrue(r.json()["activa"]["descanso_comida"])

        r = self.client.post(
            "/api/jornada/terminar/",
            {"fecha": "2026-09-23", "hora_salida": "17:10", "client_id": self.ID},
            format="json",
        )
        self.assertEqual(r.status_code, 201)
        reg = Registro.objects.get()
        self.assertEqual((reg.hora_entrada, reg.hora_salida), (time(8, 5), time(17, 10)))
        self.assertEqual(str(reg.client_id), self.ID)
        self.assertFalse(JornadaActiva.objects.exists())

    @mock.patch("django.utils.timezone.now", return_value=a_las(2026, 9, 23, 18, 0))
    def test_reenviar_iniciar_y_terminar_no_duplica(self, _now):
        inicio = {"fecha": "2026-09-23", "hora_entrada": "08:05", "lugar": "Obra"}
        self.assertEqual(self.client.post("/api/jornada/iniciar/", inicio, format="json").status_code, 201)
        # Misma petición repetida: igual de válida, sin error
        self.assertEqual(self.client.post("/api/jornada/iniciar/", inicio, format="json").status_code, 200)
        # Otra hora distinta sí es un conflicto real
        self.assertEqual(
            self.client.post("/api/jornada/iniciar/", {**inicio, "hora_entrada": "09:00"}, format="json").status_code, 409
        )

        fin = {"fecha": "2026-09-23", "hora_salida": "17:10", "client_id": self.ID}
        self.assertEqual(self.client.post("/api/jornada/terminar/", fin, format="json").status_code, 201)
        repetido = self.client.post("/api/jornada/terminar/", fin, format="json")
        self.assertEqual(repetido.status_code, 200)
        self.assertEqual(Registro.objects.count(), 1)

    @mock.patch("django.utils.timezone.now", return_value=a_las(2026, 9, 23, 18, 0))
    def test_terminar_sin_jornada_ni_identificador_conocido(self, _now):
        r = self.client.post("/api/jornada/terminar/", {"fecha": "2026-09-23", "hora_salida": "17:10", "client_id": self.ID}, format="json")
        self.assertEqual(r.status_code, 404)

    @mock.patch("django.utils.timezone.now", return_value=a_las(2026, 9, 23, 18, 0))
    def test_rechaza_horas_en_el_futuro_o_muy_antiguas_o_mal_escritas(self, _now):
        def iniciar(**datos):
            return self.client.post("/api/jornada/iniciar/", datos, format="json")

        self.assertEqual(iniciar(fecha="2026-09-23", hora_entrada="19:00").status_code, 400)   # futuro
        self.assertEqual(iniciar(fecha="2026-09-24", hora_entrada="08:00").status_code, 400)   # mañana
        self.assertEqual(iniciar(fecha="2026-01-01", hora_entrada="08:00").status_code, 400)   # muy antigua
        self.assertEqual(iniciar(fecha="ayer", hora_entrada="08:00").status_code, 400)         # texto
        self.assertEqual(iniciar(fecha="2026-09-23").status_code, 400)                         # falta la hora
        self.assertFalse(JornadaActiva.objects.exists())

    @mock.patch("django.utils.timezone.now", return_value=a_las(2026, 9, 24, 7, 0))
    def test_terminar_otro_dia_con_hora_del_dispositivo_pide_revision(self, _now):
        JornadaActiva.objects.create(usuario=self.user, fecha=date(2026, 9, 23), hora_entrada=time(22, 0))
        r = self.client.post("/api/jornada/terminar/", {"fecha": "2026-09-24", "hora_salida": "06:30"}, format="json")
        self.assertEqual(r.status_code, 409)
        self.assertTrue(JornadaActiva.objects.exists())


class AppInstalableTests(TestCase):
    """El service worker y el manifiesto se sirven desde la raíz, que es lo que exige el navegador."""

    def test_service_worker_desde_la_raiz(self):
        r = self.client.get("/sw.js")
        self.assertEqual(r.status_code, 200)
        self.assertIn("javascript", r["Content-Type"])
        self.assertEqual(r["Service-Worker-Allowed"], "/")
        self.assertIn("no-cache", r["Cache-Control"])  # el navegador tiene que mirar siempre si hay uno nuevo
        contenido = r.content.decode()
        self.assertNotIn("__VERSION__", contenido)  # lo rellena `npm run build`
        self.assertNotIn("__PRECACHE__", contenido)
        self.assertIn('"/"', contenido)  # la página va entre los archivos que se guardan

    def test_manifiesto(self):
        r = self.client.get("/manifest.webmanifest")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r["Content-Type"], "application/manifest+json")
        datos = json.loads(r.content)
        self.assertEqual(datos["display"], "standalone")
        self.assertEqual(datos["scope"], "/")
        tamanos = {i["sizes"] for i in datos["icons"]}
        self.assertTrue({"192x192", "512x512"} <= tamanos)
        self.assertTrue(any(i["purpose"] == "maskable" for i in datos["icons"]))

    def test_la_pagina_enlaza_el_manifiesto(self):
        html = self.client.get("/").content.decode()
        self.assertIn('rel="manifest"', html)
        self.assertIn("apple-touch-icon", html)
