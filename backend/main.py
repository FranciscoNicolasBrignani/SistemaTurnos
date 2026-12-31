import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, Header, HTTPException, WebSocket, WebSocketDisconnect, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

load_dotenv(Path(__file__).resolve().parent / ".env")

try:
    import psycopg
    from psycopg.rows import dict_row
except ImportError:
    psycopg = None
    dict_row = None

DATABASE_URL = os.environ.get("DATABASE_URL", "").strip()
DB_PATH = os.environ.get("AGENDA_DB_PATH", "agenda.db")
SECRET_KEY = os.environ.get("AGENDA_SECRET_KEY", "cambia-esta-clave-secreta-en-produccion")
TOKEN_TTL_HOURS = 24 * 7

USE_POSTGRES = bool(DATABASE_URL)

if USE_POSTGRES and psycopg is None:
    raise RuntimeError(
        "DATABASE_URL está configurada pero falta instalar 'psycopg[binary]'. "
        "Agregá 'psycopg[binary]' a requirements.txt e instalalo."
    )

MEDIOS_PAGO_VALIDOS = {"Efectivo", "Debito", "Transferencia", "QR", "Tarjeta", "Fava"}
ESTADOS_VALIDOS = {
    "Pago",
    "Falta pagar",
    "Completar pago",
    "Reprogramar",
    "Turno libre",
    "Prevencion",
}
AVISOS_VALIDOS = {
    "Confirmado",
    "Por confirmar",
    "No responde",
    "Presupuesto",
    "Mandar seguimiento",
    "Seguimiento enviado",
    "Fava",
    "Consulta",
    "Mandar recordatorio",
    "Prox turno",
    "Recordatorio enviado",
    "Reagendado",
    "Confirmo",
    "Falto",
    "Reagendar",
}
ROLES_VALIDOS = {"admin", "recepcion"}
ESTADOS_APROBACION_VALIDOS = {"pendiente", "aprobado", "rechazado"}


def _normalizar_pg_url(url: str) -> str:
    parsed = urlparse(url)
    query = dict(parse_qsl(parsed.query, keep_blank_values=True))
    if "sslmode" not in query:
        query["sslmode"] = "require"
    return urlunparse(parsed._replace(query=urlencode(query)))


def _adaptar_sql(sql: str) -> str:
    if not USE_POSTGRES:
        return sql
    return sql.replace("?", "%s")


def _normalizar_dni(dni: Optional[str]) -> str:
    return re.sub(r"\D+", "", dni or "").strip()


def _parsear_iso_dt(valor: Optional[str]) -> Optional[datetime]:
    if not valor:
        return None
    try:
        dt = datetime.fromisoformat(str(valor).strip().replace("Z", "+00:00"))
        if dt.tzinfo is None:
            return dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except Exception:
        return None


def _clasificar_aviso_backend(aviso: Optional[str]) -> str:
    limpio = (aviso or "").strip().lower()
    if limpio in {"confirmado", "confirmo"}:
        return "confirmado"
    if limpio in {"por confirmar", "no responde", "falto", "reagendar", "reagendado"}:
        return "no_confirmado"
    return "otro"


def _es_no_show_o_cancelado_backend(estado: Optional[str], aviso: Optional[str]) -> bool:
    est = (estado or "").strip().lower()
    av = (aviso or "").strip().lower()
    return (
        est == "reprogramar"
        or "ausent" in est
        or "cancel" in est
        or av in {"falto", "no responde", "reagendar", "reagendado"}
    )


def _es_asistencia_efectiva_backend(estado: Optional[str]) -> bool:
    est = (estado or "").strip().lower()
    return est in {"pago", "completar pago", "prevencion", "prevención"}


def calcular_edad_desde_fecha_nac(fecha_nac: Optional[str]) -> Optional[int]:
    if not fecha_nac:
        return None
    try:
        partes = fecha_nac.strip().split("-")
        if len(partes) != 3:
            return None
        anio, mes, dia = int(partes[0]), int(partes[1]), int(partes[2])
        hoy = datetime.now(timezone.utc).date()
        edad = hoy.year - anio - ((hoy.month, hoy.day) < (mes, dia))
        return max(0, edad)
    except Exception:
        return None


class DbCursorAdapter:
    def __init__(self, cursor: Any, is_pg: bool, lastrowid: Optional[int] = None):
        self._cursor = cursor
        self._is_pg = is_pg
        self.lastrowid = lastrowid

    @property
    def rowcount(self) -> int:
        return self._cursor.rowcount

    def fetchone(self) -> Optional[Dict[str, Any]]:
        row = self._cursor.fetchone()
        if row is None:
            return None
        return dict(row)

    def fetchall(self) -> List[Dict[str, Any]]:
        rows = self._cursor.fetchall()
        return [dict(r) for r in rows]


class DbConnectionAdapter:
    def __init__(self, conn: Any, is_pg: bool):
        self._conn = conn
        self._is_pg = is_pg

    def __enter__(self) -> "DbConnectionAdapter":
        return self

    def __exit__(self, exc_type: Any, exc_val: Any, exc_tb: Any) -> None:
        try:
            if exc_type is not None:
                self._conn.rollback()
            else:
                self._conn.commit()
        finally:
            self._conn.close()

    def execute(self, sql: str, params: tuple = ()) -> DbCursorAdapter:
        adapted = _adaptar_sql(sql)
        stripped = adapted.strip().upper()
        last_id: Optional[int] = None

        if self._is_pg and stripped.startswith("INSERT") and "RETURNING" not in stripped:
            adapted_ret = f"{adapted.rstrip().rstrip(';')} RETURNING id;"
            cur = self._conn.execute(adapted_ret, params)
            created = cur.fetchone()
            if created and "id" in created:
                last_id = int(created["id"])
            return DbCursorAdapter(cur, self._is_pg, lastrowid=last_id)

        cur = self._conn.execute(adapted, params)
        if not self._is_pg:
            last_id = cur.lastrowid
        return DbCursorAdapter(cur, self._is_pg, lastrowid=last_id)

    def commit(self) -> None:
        self._conn.commit()


def get_conn() -> DbConnectionAdapter:
    if USE_POSTGRES:
        conn = psycopg.connect(_normalizar_pg_url(DATABASE_URL), row_factory=dict_row)
        return DbConnectionAdapter(conn, is_pg=True)

    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return DbConnectionAdapter(conn, is_pg=False)


def hash_password(password: str, salt: Optional[str] = None) -> str:
    if salt is None:
        salt = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 100_000)
    return f"{salt}${dk.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    if not stored_hash or "$" not in stored_hash:
        return False
    try:
        salt, expected_hex = stored_hash.split("$", 1)
    except ValueError:
        return False
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 100_000)
    return hmac.compare_digest(dk.hex(), expected_hex)


def create_token(user_id: int, rol: str) -> str:
    exp = int((datetime.now(timezone.utc) + timedelta(hours=TOKEN_TTL_HOURS)).timestamp())
    payload = f"{user_id}:{rol}:{exp}"
    sig = hmac.new(SECRET_KEY.encode("utf-8"), payload.encode("utf-8"), hashlib.sha256).hexdigest()
    return f"{payload}.{sig}"


def decode_token(token: str) -> Optional[Dict[str, Any]]:
    try:
        payload, sig = token.rsplit(".", 1)
        expected_sig = hmac.new(
            SECRET_KEY.encode("utf-8"), payload.encode("utf-8"), hashlib.sha256
        ).hexdigest()
        if not hmac.compare_digest(sig, expected_sig):
            return None
        user_id_str, rol, exp_str = payload.split(":")
        exp = int(exp_str)
        if exp < int(datetime.now(timezone.utc).timestamp()):
            return None
        return {"user_id": int(user_id_str), "rol": rol}
    except Exception:
        return None


def init_db() -> None:
    id_col = "BIGSERIAL PRIMARY KEY" if USE_POSTGRES else "INTEGER PRIMARY KEY AUTOINCREMENT"
    with get_conn() as conn:
        conn.execute(
            f"""
            CREATE TABLE IF NOT EXISTS usuarios (
                id {id_col},
                nombre TEXT NOT NULL,
                email TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                rol TEXT NOT NULL DEFAULT 'recepcion',
                estado_aprobacion TEXT NOT NULL DEFAULT 'pendiente',
                creado_en TEXT NOT NULL
            );
            """
        )
        conn.execute(
            f"""
            CREATE TABLE IF NOT EXISTS profesionales (
                id {id_col},
                nombre TEXT NOT NULL,
                especialidad TEXT NOT NULL DEFAULT '',
                telefono TEXT NOT NULL DEFAULT '',
                disponibilidad_por_fecha TEXT NOT NULL DEFAULT '{{}}',
                dias_trabajo TEXT NOT NULL DEFAULT '[]'
            );
            """
        )
        conn.execute(
            f"""
            CREATE TABLE IF NOT EXISTS turnos (
                id {id_col},
                nombre TEXT NOT NULL,
                telefono TEXT NOT NULL,
                fecha TEXT NOT NULL,
                hora TEXT NOT NULL,
                duracion_minutos INTEGER NOT NULL DEFAULT 30,
                profesional TEXT NOT NULL,
                prestacion TEXT NOT NULL,
                valor REAL NOT NULL DEFAULT 0,
                pago_profesional REAL NOT NULL DEFAULT 0,
                medio_pago TEXT NOT NULL DEFAULT 'Efectivo',
                estado TEXT NOT NULL DEFAULT 'Falta pagar',
                aviso TEXT NOT NULL DEFAULT 'Por confirmar',
                observaciones TEXT NOT NULL DEFAULT '',
                dni TEXT NOT NULL DEFAULT '',
                fecha_nacimiento TEXT NOT NULL DEFAULT '',
                edad INTEGER,
                tiene_obra_social INTEGER NOT NULL DEFAULT 0,
                obra_social TEXT,
                plan TEXT,
                nro_afiliado TEXT,
                direccion_obra_social TEXT,
                creado_por_id INTEGER,
                creado_por_nombre TEXT,
                creado_en TEXT NOT NULL,
                editado_por_nombre TEXT,
                ficha_clinica TEXT,
                recordatorio_no_pago_desde TEXT,
                recordatorio_no_pago_descartado INTEGER NOT NULL DEFAULT 0,
                aviso_actualizado_en TEXT,
                cancelado_en TEXT
            );
            """
        )

        if USE_POSTGRES:
            conn.execute(
                """
                ALTER TABLE usuarios
                ADD COLUMN IF NOT EXISTS estado_aprobacion TEXT NOT NULL DEFAULT 'aprobado';
                ALTER TABLE turnos
                ADD COLUMN IF NOT EXISTS fecha_nacimiento TEXT NOT NULL DEFAULT '';
                ALTER TABLE turnos
                ADD COLUMN IF NOT EXISTS edad INTEGER;
                ALTER TABLE turnos
                ADD COLUMN IF NOT EXISTS direccion_obra_social TEXT;
                ALTER TABLE turnos
                ADD COLUMN IF NOT EXISTS ficha_clinica TEXT;
                ALTER TABLE turnos
                ADD COLUMN IF NOT EXISTS recordatorio_no_pago_desde TEXT;
                ALTER TABLE turnos
                ADD COLUMN IF NOT EXISTS recordatorio_no_pago_descartado INTEGER NOT NULL DEFAULT 0;
                ALTER TABLE turnos
                ADD COLUMN IF NOT EXISTS aviso_actualizado_en TEXT;
                ALTER TABLE turnos
                ADD COLUMN IF NOT EXISTS cancelado_en TEXT;
                """
            )
        else:
            u_cols = {row["name"] for row in conn.execute("PRAGMA table_info(usuarios);").fetchall()}
            if "estado_aprobacion" not in u_cols:
                conn.execute(
                    "ALTER TABLE usuarios ADD COLUMN estado_aprobacion TEXT NOT NULL DEFAULT 'aprobado';"
                )

            cols = {row["name"] for row in conn.execute("PRAGMA table_info(turnos);").fetchall()}
            for col_sql in [
                ("creado_por_id", "ALTER TABLE turnos ADD COLUMN creado_por_id INTEGER;"),
                ("creado_por_nombre", "ALTER TABLE turnos ADD COLUMN creado_por_nombre TEXT;"),
                ("creado_en", "ALTER TABLE turnos ADD COLUMN creado_en TEXT NOT NULL DEFAULT '';"),
                ("editado_por_nombre", "ALTER TABLE turnos ADD COLUMN editado_por_nombre TEXT;"),
                ("fecha_nacimiento", "ALTER TABLE turnos ADD COLUMN fecha_nacimiento TEXT NOT NULL DEFAULT '';"),
                ("edad", "ALTER TABLE turnos ADD COLUMN edad INTEGER;"),
                ("direccion_obra_social", "ALTER TABLE turnos ADD COLUMN direccion_obra_social TEXT;"),
                ("ficha_clinica", "ALTER TABLE turnos ADD COLUMN ficha_clinica TEXT;"),
                ("recordatorio_no_pago_desde", "ALTER TABLE turnos ADD COLUMN recordatorio_no_pago_desde TEXT;"),
                ("recordatorio_no_pago_descartado", "ALTER TABLE turnos ADD COLUMN recordatorio_no_pago_descartado INTEGER NOT NULL DEFAULT 0;"),
                ("aviso_actualizado_en", "ALTER TABLE turnos ADD COLUMN aviso_actualizado_en TEXT;"),
                ("cancelado_en", "ALTER TABLE turnos ADD COLUMN cancelado_en TEXT;"),
            ]:
                if col_sql[0] not in cols:
                    conn.execute(col_sql[1])

        admin_existe = conn.execute(
            "SELECT id FROM usuarios WHERE rol = 'admin' LIMIT 1;"
        ).fetchone()
        if not admin_existe:
            admin_password = os.getenv("ADMIN_PASSWORD")
            if admin_password:
                conn.execute(
                    """
                    INSERT INTO usuarios (nombre, email, password_hash, rol, estado_aprobacion, creado_en)
                    VALUES (?, ?, ?, 'admin', 'aprobado', ?);
                    """,
                    (
                        "Administrador General",
                        "admin@clinica.com",
                        hash_password(admin_password),
                        datetime.now(timezone.utc).isoformat(),
                    ),
                )
        conn.commit()


class ConnectionManager:
    def __init__(self) -> None:
        self.active_connections: List[WebSocket] = []

    async def connect(self, websocket: WebSocket) -> None:
        await websocket.accept()
        self.active_connections.append(websocket)

    def disconnect(self, websocket: WebSocket) -> None:
        if websocket in self.active_connections:
            self.active_connections.remove(websocket)

    async def broadcast(self, message: Dict[str, Any]) -> None:
        payload = json.dumps(message)
        desconectados: List[WebSocket] = []
        for ws in list(self.active_connections):
            try:
                await ws.send_text(payload)
            except Exception:
                desconectados.append(ws)
        for ws in desconectados:
            self.disconnect(ws)


ws_manager = ConnectionManager()

app = FastAPI(title="Agenda Clínica API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def on_startup() -> None:
    init_db()


@app.get("/health")
def health() -> Dict[str, Any]:
    try:
        with get_conn() as conn:
            conn.execute("SELECT 1;").fetchone()
        return {"ok": True, "postgres": USE_POSTGRES}
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Error de conexión a la base de datos: {exc}",
        )


@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket) -> None:
    await ws_manager.connect(websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        ws_manager.disconnect(websocket)
    except Exception:
        ws_manager.disconnect(websocket)


# --- Modelos Pydantic ---
class RegisterRequest(BaseModel):
    nombre: str = Field(..., min_length=1)
    email: str = Field(..., min_length=3)
    password: str = Field(..., min_length=1)
    rol: Optional[str] = "recepcion"


class LoginRequest(BaseModel):
    email: Optional[str] = None
    username: Optional[str] = None
    password: str


class FranjaHoraria(BaseModel):
    desde: str
    hasta: str


class ProfesionalIn(BaseModel):
    nombre: str
    especialidad: str = ""
    telefono: str = ""
    disponibilidad_por_fecha: Dict[str, List[FranjaHoraria]] = Field(default_factory=dict)
    dias_trabajo: List[str] = Field(default_factory=list)


class FichaClinicaIn(BaseModel):
    odontograma: Dict[str, Any] = Field(default_factory=dict)
    diagnostico: str = ""
    notas_doctor: str = ""
    matricula: str = ""
    fecha_ficha: str = ""


class TurnoIn(BaseModel):
    nombre: str
    telefono: str
    fecha: str
    hora: str
    duracion_minutos: int = 30
    profesional: str
    prestacion: str
    valor: float = 0
    pago_profesional: float = 0
    medio_pago: str = "Efectivo"
    estado: str = "Falta pagar"
    aviso: str = "Por confirmar"
    observaciones: str = ""
    dni: str = ""
    fecha_nacimiento: str = ""
    edad: Optional[int] = None
    tiene_obra_social: bool = False
    obra_social: Optional[str] = None
    plan: Optional[str] = None
    nro_afiliado: Optional[str] = None
    direccion_obra_social: Optional[str] = None
    ficha_clinica: Optional[Dict[str, Any]] = None
    creado_por_id: Optional[int] = None
    creado_por_nombre: Optional[str] = None
    recordatorio_no_pago_desde: Optional[str] = None
    recordatorio_no_pago_descartado: Optional[bool] = None


class TurnoUpdate(TurnoIn):
    pass


# --- Dependencias de autenticación y rol ---
def get_current_user(authorization: Optional[str] = Header(default=None)) -> Dict[str, Any]:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Debés iniciar sesión para realizar esta acción.",
        )
    token = authorization.split(" ", 1)[1].strip()
    decoded = decode_token(token)
    if not decoded:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="La sesión expiró o el token no es válido.",
        )
    with get_conn() as conn:
        user = conn.execute(
            "SELECT id, nombre, email, rol, estado_aprobacion, creado_en FROM usuarios WHERE id = ?;",
            (decoded["user_id"],),
        ).fetchone()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="El usuario asociado a la sesión no existe.",
        )
    if user.get("estado_aprobacion") != "aprobado":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Tu cuenta no está aprobada para acceder al sistema.",
        )
    return dict(user)


def require_admin(current_user: Dict[str, Any] = Depends(get_current_user)) -> Dict[str, Any]:
    if current_user.get("rol") != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Solo el administrador puede acceder a esta función.",
        )
    return current_user


def row_to_profesional(row: Dict[str, Any]) -> Dict[str, Any]:
    try:
        disp = json.loads(row["disponibilidad_por_fecha"] or "{}")
    except Exception:
        disp = {}
    try:
        dias = json.loads(row["dias_trabajo"] or "[]")
    except Exception:
        dias = []
    return {
        "id": row["id"],
        "nombre": row["nombre"],
        "especialidad": row["especialidad"],
        "telefono": row["telefono"],
        "disponibilidad_por_fecha": disp,
        "dias_trabajo": dias,
    }


def row_to_turno(row: Dict[str, Any], es_admin: bool) -> Dict[str, Any]:
    fecha_nac = row.get("fecha_nacimiento") or ""
    edad_calc = calcular_edad_desde_fecha_nac(fecha_nac)
    if edad_calc is None:
        edad_calc = row.get("edad")

    ficha_raw = row.get("ficha_clinica")
    try:
        ficha_dict = json.loads(ficha_raw) if ficha_raw else None
    except Exception:
        ficha_dict = None

    item: Dict[str, Any] = {
        "id": row["id"],
        "nombre": row["nombre"],
        "telefono": row["telefono"],
        "fecha": row["fecha"],
        "hora": row["hora"],
        "duracion_minutos": row["duracion_minutos"],
        "profesional": row["profesional"],
        "prestacion": row["prestacion"],
        "valor": row["valor"],
        "pago_profesional": row["pago_profesional"],
        "medio_pago": row["medio_pago"],
        "estado": row["estado"],
        "aviso": row["aviso"],
        "observaciones": row["observaciones"] or "",
        "dni": row["dni"] or "",
        "fecha_nacimiento": fecha_nac,
        "edad": edad_calc,
        "tiene_obra_social": bool(row["tiene_obra_social"]),
        "obra_social": row["obra_social"],
        "plan": row["plan"],
        "nro_afiliado": row["nro_afiliado"],
        "direccion_obra_social": row.get("direccion_obra_social"),
        "ficha_clinica": ficha_dict,
        "creado_en": row["creado_en"],
        "recordatorio_no_pago_desde": row.get("recordatorio_no_pago_desde"),
        "recordatorio_no_pago_descartado": bool(row.get("recordatorio_no_pago_descartado")),
        "aviso_actualizado_en": row.get("aviso_actualizado_en"),
        "cancelado_en": row.get("cancelado_en"),
    }
    if es_admin:
        item["creado_por_id"] = row["creado_por_id"]
        item["creado_por_nombre"] = row["creado_por_nombre"]
        item["editado_por_nombre"] = row["editado_por_nombre"]
    return item


# --- Rutas Auth ---
@app.post("/auth/register", status_code=status.HTTP_201_CREATED)
def register(data: RegisterRequest) -> Dict[str, Any]:
    email_limpio = data.email.strip().lower()
    nombre_limpio = data.nombre.strip()
    if len(nombre_limpio) < 2:
        raise HTTPException(status_code=400, detail="Ingresá un nombre de al menos 2 caracteres.")
    if "@" not in email_limpio or "." not in email_limpio.split("@")[-1]:
        raise HTTPException(status_code=400, detail="Ingresá un correo electrónico válido.")
    if len(data.password) < 4:
        raise HTTPException(
            status_code=400, detail="La contraseña debe tener al menos 4 caracteres."
        )

    rol_final = "recepcion"
    estado_final = "pendiente"

    with get_conn() as conn:
        existente = conn.execute(
            "SELECT id FROM usuarios WHERE email = ?;", (email_limpio,)
        ).fetchone()
        if existente:
            raise HTTPException(
                status_code=409, detail="Ya existe una cuenta registrada con ese correo."
            )

        ahora_iso = datetime.now(timezone.utc).isoformat()
        cur = conn.execute(
            """
            INSERT INTO usuarios (nombre, email, password_hash, rol, estado_aprobacion, creado_en)
            VALUES (?, ?, ?, ?, ?, ?);
            """,
            (
                nombre_limpio,
                email_limpio,
                hash_password(data.password),
                rol_final,
                estado_final,
                ahora_iso,
            ),
        )
        conn.commit()
        user_id = cur.lastrowid

    usuario = {
        "id": user_id,
        "nombre": nombre_limpio,
        "email": email_limpio,
        "rol": rol_final,
        "estado_aprobacion": estado_final,
    }
    return {
        "pendiente_aprobacion": True,
        "message": "Solicitud enviada. El administrador debe aprobar tu cuenta antes de iniciar sesión.",
        "usuario": usuario,
    }


@app.post("/auth/login")
def login(data: LoginRequest) -> Dict[str, Any]:
    identificador = (data.email or data.username or "").strip().lower()
    if not identificador:
        raise HTTPException(
            status_code=status.HTTP_400,
            detail="Ingresá tu correo electrónico o usuario.",
        )

    try:
        with get_conn() as conn:
            if "@" in identificador:
                row = conn.execute(
                    """
                    SELECT id, nombre, email, password_hash, rol, estado_aprobacion
                    FROM usuarios
                    WHERE LOWER(email) = ?;
                    """,
                    (identificador,),
                ).fetchone()
            else:
                row = conn.execute(
                    """
                    SELECT id, nombre, email, password_hash, rol, estado_aprobacion
                    FROM usuarios
                    WHERE LOWER(email) LIKE ? OR LOWER(nombre) = ?
                    LIMIT 1;
                    """,
                    (f"{identificador}@%", identificador),
                ).fetchone()
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error al consultar usuarios en la base de datos: {exc}",
        )

    if not row or not verify_password(data.password, row["password_hash"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Usuario/correo o contraseña incorrectos.",
        )

    estado_aprob = row.get("estado_aprobacion") or "aprobado"
    if estado_aprob == "pendiente":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Tu cuenta está pendiente de aprobación por el administrador.",
        )
    if estado_aprob == "rechazado":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Tu solicitud de acceso fue rechazada por el administrador.",
        )

    usuario = {
        "id": row["id"],
        "nombre": row["nombre"],
        "email": row["email"],
        "rol": row["rol"],
        "estado_aprobacion": estado_aprob,
    }
    token = create_token(row["id"], row["rol"])
    return {"access_token": token, "token_type": "bearer", "usuario": usuario}


@app.get("/auth/me")
def me(current_user: Dict[str, Any] = Depends(get_current_user)) -> Dict[str, Any]:
    return {"usuario": current_user}


# --- Rutas Admin: Gestión de Usuarios ---
@app.get("/admin/usuarios")
def listar_usuarios_admin(_: Dict[str, Any] = Depends(require_admin)) -> List[Dict[str, Any]]:
    with get_conn() as conn:
        rows = conn.execute(
            """
            SELECT id, nombre, email, rol, estado_aprobacion, creado_en
            FROM usuarios
            ORDER BY
                CASE estado_aprobacion
                    WHEN 'pendiente' THEN 1
                    WHEN 'rechazado' THEN 2
                    ELSE 3
                END,
                id DESC;
            """
        ).fetchall()
    return [dict(r) for r in rows]


@app.post("/admin/usuarios/{user_id}/aprobar")
def aprobar_usuario(
    user_id: int, _: Dict[str, Any] = Depends(require_admin)
) -> Dict[str, Any]:
    with get_conn() as conn:
        existe = conn.execute("SELECT id FROM usuarios WHERE id = ?;", (user_id,)).fetchone()
        if not existe:
            raise HTTPException(status_code=404, detail="Usuario no encontrado.")
        conn.execute(
            "UPDATE usuarios SET estado_aprobacion = 'aprobado' WHERE id = ?;",
            (user_id,),
        )
        conn.commit()
        row = conn.execute(
            "SELECT id, nombre, email, rol, estado_aprobacion, creado_en FROM usuarios WHERE id = ?;",
            (user_id,),
        ).fetchone()
    return {"status": "ok", "usuario": dict(row)}


@app.post("/admin/usuarios/{user_id}/rechazar")
def rechazar_usuario(
    user_id: int, admin_user: Dict[str, Any] = Depends(require_admin)
) -> Dict[str, Any]:
    if admin_user["id"] == user_id:
        raise HTTPException(status_code=400, detail="No podés rechazar tu propia cuenta.")
    with get_conn() as conn:
        existe = conn.execute("SELECT id FROM usuarios WHERE id = ?;", (user_id,)).fetchone()
        if not existe:
            raise HTTPException(status_code=404, detail="Usuario no encontrado.")
        conn.execute(
            "UPDATE usuarios SET estado_aprobacion = 'rechazado' WHERE id = ?;",
            (user_id,),
        )
        conn.commit()
        row = conn.execute(
            "SELECT id, nombre, email, rol, estado_aprobacion, creado_en FROM usuarios WHERE id = ?;",
            (user_id,),
        ).fetchone()
    return {"status": "ok", "usuario": dict(row)}


@app.delete("/admin/usuarios/{user_id}")
def eliminar_usuario(
    user_id: int, admin_user: Dict[str, Any] = Depends(require_admin)
) -> Dict[str, str]:
    if admin_user["id"] == user_id:
        raise HTTPException(status_code=400, detail="No podés eliminar tu propia cuenta.")
    with get_conn() as conn:
        cur = conn.execute("DELETE FROM usuarios WHERE id = ?;", (user_id,))
        conn.commit()
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Usuario no encontrado.")
    return {"status": "ok"}


# --- Rutas Admin: Informes Ejecutivos ---
@app.get("/admin/informes")
def obtener_informes_admin(
    fecha_ref: Optional[str] = None,
    profesional: Optional[str] = None,
    _: Dict[str, Any] = Depends(require_admin),
) -> Dict[str, Any]:
    hoy_str = (fecha_ref or datetime.now(timezone.utc).date().isoformat()).strip()
    try:
        hoy_dt = date.fromisoformat(hoy_str)
    except ValueError:
        raise HTTPException(status_code=400, detail="fecha_ref inválida (AAAA-MM-DD).")

    mes_prefix = hoy_str[:7]
    offset_lunes = hoy_dt.weekday()
    sem_desde_str = (hoy_dt - timedelta(days=offset_lunes)).isoformat()
    mes_desde_str = f"{mes_prefix}-01"
    prof_filtro = (profesional or "").strip().lower()

    with get_conn() as conn:
        todos_rows = conn.execute("SELECT * FROM turnos ORDER BY fecha ASC, hora ASC, id ASC;").fetchall()

    todos = [dict(r) for r in todos_rows]
    base = [
        t
        for t in todos
        if not prof_filtro or (t.get("profesional") or "").strip().lower() == prof_filtro
    ]
    en_mes = [t for t in base if mes_desde_str <= (t.get("fecha") or "") <= hoy_str]
    universo = en_mes if en_mes else base

    pacientes_sem = set()
    pacientes_mes = set()
    fact_sem = 0.0
    fact_mes = 0.0
    practicas_count: Dict[str, int] = {}
    prof_sem: Dict[str, int] = {}
    prof_mes: Dict[str, int] = {}
    recep_sem: Dict[str, int] = {}
    recep_mes: Dict[str, int] = {}

    for t in en_mes:
        dni = _normalizar_dni(t.get("dni"))
        nombre_key = (t.get("nombre") or "").strip().lower()
        clave_pac = dni or nombre_key
        valor = float(t.get("valor") or 0)
        es_sem = (t.get("fecha") or "") >= sem_desde_str
        cancelado = _es_no_show_o_cancelado_backend(t.get("estado"), t.get("aviso"))

        if not cancelado:
            if clave_pac:
                pacientes_mes.add(clave_pac)
            fact_mes += valor
            p_nom = (t.get("profesional") or "Sin profesional").strip()
            prof_mes[p_nom] = prof_mes.get(p_nom, 0) + 1
            if es_sem:
                if clave_pac:
                    pacientes_sem.add(clave_pac)
                fact_sem += valor
                prof_sem[p_nom] = prof_sem.get(p_nom, 0) + 1

        prest = (t.get("prestacion") or "Sin especificar").strip()
        practicas_count[prest] = practicas_count.get(prest, 0) + 1

        recep = (t.get("creado_por_nombre") or "Sin asignar").strip()
        recep_mes[recep] = recep_mes.get(recep, 0) + 1
        if es_sem:
            recep_sem[recep] = recep_sem.get(recep, 0) + 1

    def top_item(d: Dict[str, int]) -> Dict[str, Any]:
        if not d:
            return {"nombre": "-", "cantidad": 0}
        k, v = max(d.items(), key=lambda item: item[1])
        return {"nombre": k, "cantidad": v}

    por_prof_aus: Dict[str, Dict[str, int]] = {}
    por_franja_aus: Dict[str, Dict[str, int]] = {
        "Mañana": {"total": 0, "aus": 0},
        "Tarde": {"total": 0, "aus": 0},
    }
    total_cancelados = 0
    horas_anticipacion: List[float] = []

    for t in universo:
        p_nom = (t.get("profesional") or "Sin profesional").strip()
        hora_str = t.get("hora") or "00:00"
        try:
            h_num = int(hora_str.split(":")[0])
        except Exception:
            h_num = 0
        franja = "Mañana" if h_num < 13 else "Tarde"
        es_aus = _es_no_show_o_cancelado_backend(t.get("estado"), t.get("aviso"))

        por_prof_aus.setdefault(p_nom, {"total": 0, "aus": 0})
        por_prof_aus[p_nom]["total"] += 1
        por_franja_aus[franja]["total"] += 1
        if es_aus:
            por_prof_aus[p_nom]["aus"] += 1
            por_franja_aus[franja]["aus"] += 1
            total_cancelados += 1

            cancel_dt = _parsear_iso_dt(t.get("cancelado_en"))
            cita_dt = _parsear_iso_dt(f"{t.get('fecha') or ''}T{hora_str[:5] or '00:00'}:00")
            if cancel_dt and cita_dt and cita_dt > cancel_dt:
                horas_anticipacion.append((cita_dt - cancel_dt).total_seconds() / 3600.0)

    promedio_anticipacion_horas = (
        sum(horas_anticipacion) / len(horas_anticipacion) if horas_anticipacion else None
    )

    ahora_dt = datetime.now(timezone.utc)
    impagos = [t for t in base if t.get("estado") in {"Falta pagar", "Completar pago"}]
    saldo_impagos = sum(float(t.get("valor") or 0) for t in impagos)
    cuotas_tratamiento = [
        t
        for t in impagos
        if re.search(
            r"cuota|ortodoncia|implante|protesis|prótesis|tratamiento",
            t.get("prestacion") or "",
            re.IGNORECASE,
        )
    ]
    buckets = {"d0_7": 0.0, "d8_30": 0.0, "d31_60": 0.0, "d60mas": 0.0}
    for t in impagos:
        monto = float(t.get("valor") or 0)
        ref_dt = _parsear_iso_dt(t.get("recordatorio_no_pago_desde")) or _parsear_iso_dt(
            t.get("creado_en")
        )
        dias = max(0, int((ahora_dt - ref_dt).total_seconds() // 86400)) if ref_dt else 0
        if dias <= 7:
            buckets["d0_7"] += monto
        elif dias <= 30:
            buckets["d8_30"] += monto
        elif dias <= 60:
            buckets["d31_60"] += monto
        else:
            buckets["d60mas"] += monto

    primer_turno: Dict[str, str] = {}
    for t in todos:
        dni = _normalizar_dni(t.get("dni"))
        clave = dni or (t.get("nombre") or "").strip().lower()
        if not clave:
            continue
        f = t.get("fecha") or ""
        if clave not in primer_turno or f < primer_turno[clave]:
            primer_turno[clave] = f

    nuevos = 0
    recurrentes = 0
    for t in universo:
        dni = _normalizar_dni(t.get("dni"))
        clave = dni or (t.get("nombre") or "").strip().lower()
        if clave and primer_turno.get(clave) == (t.get("fecha") or ""):
            nuevos += 1
        else:
            recurrentes += 1

    confirmados = [t for t in universo if _clasificar_aviso_backend(t.get("aviso")) == "confirmado"]
    no_confirmados = [
        t for t in universo if _clasificar_aviso_backend(t.get("aviso")) != "confirmado"
    ]

    return {
        "fecha_ref": hoy_str,
        "pacientes_semana": len(pacientes_sem),
        "pacientes_mes": len(pacientes_mes),
        "facturacion_semana": fact_sem,
        "facturacion_mes": fact_mes,
        "practica_top": top_item(practicas_count),
        "prof_top_semana": top_item(prof_sem),
        "prof_top_mes": top_item(prof_mes),
        "recep_top_semana": top_item(recep_sem),
        "recep_top_mes": top_item(recep_mes),
        "total_turnos_periodo": len(universo),
        "total_cancelados": total_cancelados,
        "promedio_anticipacion_horas": promedio_anticipacion_horas,
        "por_franja_aus": por_franja_aus,
        "por_prof_aus": por_prof_aus,
        "saldo_impagos": saldo_impagos,
        "cantidad_impagos": len(impagos),
        "cuotas_cantidad": len(cuotas_tratamiento),
        "cuotas_monto": sum(float(t.get("valor") or 0) for t in cuotas_tratamiento),
        "buckets_deuda": buckets,
        "nuevos": nuevos,
        "recurrentes": recurrentes,
        "recordatorios": {
            "confirmados_total": len(confirmados),
            "asistieron_confirmados": sum(
                1 for t in confirmados if _es_asistencia_efectiva_backend(t.get("estado"))
            ),
            "sin_confirmar_total": len(no_confirmados),
            "asistieron_sin_confirmar": sum(
                1 for t in no_confirmados if _es_asistencia_efectiva_backend(t.get("estado"))
            ),
        },
    }


# --- Rutas Profesionales ---
@app.get("/profesionales")
def listar_profesionales(_: Dict[str, Any] = Depends(get_current_user)) -> List[Dict[str, Any]]:
    with get_conn() as conn:
        rows = conn.execute("SELECT * FROM profesionales ORDER BY nombre ASC;").fetchall()
    return [row_to_profesional(r) for r in rows]


@app.post("/profesionales", status_code=status.HTTP_201_CREATED)
async def crear_profesional(
    payload: ProfesionalIn, _: Dict[str, Any] = Depends(get_current_user)
) -> Dict[str, Any]:
    nombre_limpio = payload.nombre.strip()
    if not nombre_limpio:
        raise HTTPException(status_code=400, detail="El nombre es obligatorio.")

    disp_json = json.dumps(
        {k: [f.model_dump() for f in v] for k, v in payload.disponibilidad_por_fecha.items()}
    )
    dias_json = json.dumps(payload.dias_trabajo or sorted(payload.disponibilidad_por_fecha.keys()))

    with get_conn() as conn:
        cur = conn.execute(
            """
            INSERT INTO profesionales (nombre, especialidad, telefono, disponibilidad_por_fecha, dias_trabajo)
            VALUES (?, ?, ?, ?, ?);
            """,
            (nombre_limpio, payload.especialidad.strip(), payload.telefono.strip(), disp_json, dias_json),
        )
        conn.commit()
        row = conn.execute(
            "SELECT * FROM profesionales WHERE id = ?;", (cur.lastrowid,)
        ).fetchone()
    await ws_manager.broadcast({"evento": "profesionales_actualizados"})
    return row_to_profesional(row)


@app.put("/profesionales/{prof_id}")
async def actualizar_profesional(
    prof_id: int,
    payload: ProfesionalIn,
    _: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    nombre_limpio = payload.nombre.strip()
    if not nombre_limpio:
        raise HTTPException(status_code=400, detail="El nombre es obligatorio.")

    disp_json = json.dumps(
        {k: [f.model_dump() for f in v] for k, v in payload.disponibilidad_por_fecha.items()}
    )
    dias_json = json.dumps(payload.dias_trabajo or sorted(payload.disponibilidad_por_fecha.keys()))

    with get_conn() as conn:
        existe = conn.execute("SELECT id FROM profesionales WHERE id = ?;", (prof_id,)).fetchone()
        if not existe:
            raise HTTPException(status_code=404, detail="Profesional no encontrado.")
        conn.execute(
            """
            UPDATE profesionales
            SET nombre = ?, especialidad = ?, telefono = ?, disponibilidad_por_fecha = ?, dias_trabajo = ?
            WHERE id = ?;
            """,
            (
                nombre_limpio,
                payload.especialidad.strip(),
                payload.telefono.strip(),
                disp_json,
                dias_json,
                prof_id,
            ),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM profesionales WHERE id = ?;", (prof_id,)).fetchone()
    await ws_manager.broadcast({"evento": "profesionales_actualizados"})
    return row_to_profesional(row)


@app.delete("/profesionales/{prof_id}")
async def eliminar_profesional(
    prof_id: int, _: Dict[str, Any] = Depends(get_current_user)
) -> Dict[str, str]:
    with get_conn() as conn:
        cur = conn.execute("DELETE FROM profesionales WHERE id = ?;", (prof_id,))
        conn.commit()
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Profesional no encontrado.")
    await ws_manager.broadcast({"evento": "profesionales_actualizados"})
    return {"status": "ok"}


# --- Rutas Turnos ---
@app.get("/turnos")
def listar_turnos(current_user: Dict[str, Any] = Depends(get_current_user)) -> List[Dict[str, Any]]:
    es_admin = current_user.get("rol") == "admin"
    with get_conn() as conn:
        rows = conn.execute("SELECT * FROM turnos ORDER BY fecha ASC, hora ASC, id ASC;").fetchall()
    return [row_to_turno(r, es_admin=es_admin) for r in rows]


@app.post("/turnos", status_code=status.HTTP_201_CREATED)
async def crear_turno(
    payload: TurnoIn, current_user: Dict[str, Any] = Depends(get_current_user)
) -> Dict[str, Any]:
    if payload.medio_pago not in MEDIOS_PAGO_VALIDOS:
        raise HTTPException(status_code=400, detail="Medio de pago inválido.")
    if payload.estado not in ESTADOS_VALIDOS:
        raise HTTPException(status_code=400, detail="Estado de turno inválido.")
    if payload.aviso not in AVISOS_VALIDOS:
        raise HTTPException(status_code=400, detail="Tipo de aviso inválido.")

    ahora_iso = datetime.now(timezone.utc).isoformat()
    creado_por_id = current_user["id"]
    creado_por_nombre = current_user["nombre"]

    fecha_nac_limpia = (payload.fecha_nacimiento or "").strip()
    edad_final = calcular_edad_desde_fecha_nac(fecha_nac_limpia)
    if edad_final is None:
        edad_final = payload.edad

    dir_os = (
        (payload.direccion_obra_social or "").strip() or None
        if payload.tiene_obra_social
        else None
    )
    ficha_json = (
        json.dumps(payload.ficha_clinica, ensure_ascii=False)
        if payload.ficha_clinica is not None
        else None
    )

    dni_norm = _normalizar_dni(payload.dni)
    nombre_limpio = payload.nombre.strip().lower()

    recordatorio_desde = ahora_iso if payload.estado == "Falta pagar" else None
    recordatorio_descartado = 0
    aviso_actualizado_en = ahora_iso
    cancelado_en = (
        ahora_iso if _es_no_show_o_cancelado_backend(payload.estado, payload.aviso) else None
    )

    with get_conn() as conn:
        if ficha_json is None:
            prev_ficha = None
            if dni_norm:
                candidatos = conn.execute(
                    """
                    SELECT dni, ficha_clinica FROM turnos
                    WHERE ficha_clinica IS NOT NULL
                    ORDER BY fecha DESC, hora DESC, id DESC;
                    """
                ).fetchall()
                prev_ficha = next(
                    (c for c in candidatos if _normalizar_dni(c.get("dni")) == dni_norm),
                    None,
                )
            elif nombre_limpio:
                prev_ficha = conn.execute(
                    """
                    SELECT ficha_clinica FROM turnos
                    WHERE LOWER(TRIM(nombre)) = ?
                      AND ficha_clinica IS NOT NULL
                    ORDER BY fecha DESC, hora DESC, id DESC
                    LIMIT 1;
                    """,
                    (nombre_limpio,),
                ).fetchone()
            if prev_ficha and prev_ficha.get("ficha_clinica"):
                ficha_json = prev_ficha["ficha_clinica"]

        cur = conn.execute(
            """
            INSERT INTO turnos (
                nombre, telefono, fecha, hora, duracion_minutos, profesional,
                prestacion, valor, pago_profesional, medio_pago, estado, aviso,
                observaciones, dni, fecha_nacimiento, edad,
                tiene_obra_social, obra_social, plan, nro_afiliado, direccion_obra_social,
                creado_por_id, creado_por_nombre, creado_en, editado_por_nombre, ficha_clinica,
                recordatorio_no_pago_desde, recordatorio_no_pago_descartado,
                aviso_actualizado_en, cancelado_en
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?);
            """,
            (
                payload.nombre.strip(),
                payload.telefono.strip(),
                payload.fecha,
                payload.hora,
                int(payload.duracion_minutos or 30),
                payload.profesional.strip(),
                payload.prestacion.strip(),
                float(payload.valor or 0),
                float(payload.pago_profesional or 0),
                payload.medio_pago,
                payload.estado,
                payload.aviso,
                payload.observaciones or "",
                payload.dni.strip(),
                fecha_nac_limpia,
                edad_final,
                1 if payload.tiene_obra_social else 0,
                payload.obra_social,
                payload.plan,
                payload.nro_afiliado,
                dir_os,
                creado_por_id,
                creado_por_nombre,
                ahora_iso,
                ficha_json,
                recordatorio_desde,
                recordatorio_descartado,
                aviso_actualizado_en,
                cancelado_en,
            ),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM turnos WHERE id = ?;", (cur.lastrowid,)).fetchone()

    await ws_manager.broadcast({"evento": "turnos_actualizados"})
    es_admin = current_user.get("rol") == "admin"
    return row_to_turno(row, es_admin=es_admin)


@app.put("/turnos/{turno_id}")
async def actualizar_turno(
    turno_id: int,
    payload: TurnoUpdate,
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    if payload.medio_pago not in MEDIOS_PAGO_VALIDOS:
        raise HTTPException(status_code=400, detail="Medio de pago inválido.")
    if payload.estado not in ESTADOS_VALIDOS:
        raise HTTPException(status_code=400, detail="Estado de turno inválido.")
    if payload.aviso not in AVISOS_VALIDOS:
        raise HTTPException(status_code=400, detail="Tipo de aviso inválido.")

    ahora_iso = datetime.now(timezone.utc).isoformat()

    with get_conn() as conn:
        existente = conn.execute("SELECT * FROM turnos WHERE id = ?;", (turno_id,)).fetchone()
        if not existente:
            raise HTTPException(status_code=404, detail="Turno no encontrado.")

        creado_por_id = existente["creado_por_id"]
        creado_por_nombre = existente["creado_por_nombre"] or current_user["nombre"]

        fecha_nac_limpia = (payload.fecha_nacimiento or "").strip()
        edad_final = calcular_edad_desde_fecha_nac(fecha_nac_limpia)
        if edad_final is None:
            edad_final = payload.edad

        dir_os = (
            (payload.direccion_obra_social or "").strip() or None
            if payload.tiene_obra_social
            else None
        )
        ficha_json = (
            json.dumps(payload.ficha_clinica, ensure_ascii=False)
            if payload.ficha_clinica is not None
            else existente.get("ficha_clinica")
        )

        if payload.estado == "Pago":
            recordatorio_desde = None
            recordatorio_descartado = 0
        elif payload.estado == "Falta pagar":
            recordatorio_desde = existente.get("recordatorio_no_pago_desde") or ahora_iso
            recordatorio_descartado = int(existente.get("recordatorio_no_pago_descartado") or 0)
        else:
            recordatorio_desde = existente.get("recordatorio_no_pago_desde")
            recordatorio_descartado = int(existente.get("recordatorio_no_pago_descartado") or 0)

        aviso_actualizado_en = (
            ahora_iso
            if (existente.get("aviso") or "") != payload.aviso
            else existente.get("aviso_actualizado_en")
        )

        era_cancelado = _es_no_show_o_cancelado_backend(
            existente.get("estado"), existente.get("aviso")
        )
        es_cancelado = _es_no_show_o_cancelado_backend(payload.estado, payload.aviso)
        if es_cancelado:
            cancelado_en = existente.get("cancelado_en") or ahora_iso
        elif era_cancelado:
            cancelado_en = None
        else:
            cancelado_en = existente.get("cancelado_en")

        conn.execute(
            """
            UPDATE turnos
            SET nombre = ?, telefono = ?, fecha = ?, hora = ?, duracion_minutos = ?,
                profesional = ?, prestacion = ?, valor = ?, pago_profesional = ?,
                medio_pago = ?, estado = ?, aviso = ?, observaciones = ?, dni = ?,
                fecha_nacimiento = ?, edad = ?,
                tiene_obra_social = ?, obra_social = ?, plan = ?, nro_afiliado = ?,
                direccion_obra_social = ?,
                creado_por_id = ?, creado_por_nombre = ?, editado_por_nombre = ?,
                ficha_clinica = ?,
                recordatorio_no_pago_desde = ?, recordatorio_no_pago_descartado = ?,
                aviso_actualizado_en = ?, cancelado_en = ?
            WHERE id = ?;
            """,
            (
                payload.nombre.strip(),
                payload.telefono.strip(),
                payload.fecha,
                payload.hora,
                int(payload.duracion_minutos or 30),
                payload.profesional.strip(),
                payload.prestacion.strip(),
                float(payload.valor or 0),
                float(payload.pago_profesional or 0),
                payload.medio_pago,
                payload.estado,
                payload.aviso,
                payload.observaciones or "",
                payload.dni.strip(),
                fecha_nac_limpia,
                edad_final,
                1 if payload.tiene_obra_social else 0,
                payload.obra_social,
                payload.plan,
                payload.nro_afiliado,
                dir_os,
                creado_por_id,
                creado_por_nombre,
                current_user["nombre"],
                ficha_json,
                recordatorio_desde,
                recordatorio_descartado,
                aviso_actualizado_en,
                cancelado_en,
                turno_id,
            ),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM turnos WHERE id = ?;", (turno_id,)).fetchone()

    await ws_manager.broadcast({"evento": "turnos_actualizados"})
    es_admin = current_user.get("rol") == "admin"
    return row_to_turno(row, es_admin=es_admin)


@app.post("/turnos/{turno_id}/recordatorio/descartar")
async def descartar_recordatorio_turno(
    turno_id: int,
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    with get_conn() as conn:
        existente = conn.execute("SELECT * FROM turnos WHERE id = ?;", (turno_id,)).fetchone()
        if not existente:
            raise HTTPException(status_code=404, detail="Turno no encontrado.")

        conn.execute(
            """
            UPDATE turnos
            SET recordatorio_no_pago_descartado = 1,
                editado_por_nombre = ?
            WHERE id = ?;
            """,
            (current_user["nombre"], turno_id),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM turnos WHERE id = ?;", (turno_id,)).fetchone()

    await ws_manager.broadcast({"evento": "turnos_actualizados"})
    es_admin = current_user.get("rol") == "admin"
    return row_to_turno(row, es_admin=es_admin)


@app.put("/turnos/{turno_id}/ficha")
async def guardar_ficha_clinica(
    turno_id: int,
    payload: FichaClinicaIn,
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    ficha_json = json.dumps(payload.model_dump(), ensure_ascii=False)
    with get_conn() as conn:
        existente = conn.execute("SELECT * FROM turnos WHERE id = ?;", (turno_id,)).fetchone()
        if not existente:
            raise HTTPException(status_code=404, detail="Turno no encontrado.")

        dni_norm = _normalizar_dni(existente.get("dni"))
        nombre_limpio = (existente.get("nombre") or "").strip().lower()

        if dni_norm:
            todos = conn.execute("SELECT id, dni FROM turnos;").fetchall()
            ids_mismo_dni = [
                r["id"] for r in todos if _normalizar_dni(r.get("dni")) == dni_norm
            ]
            if ids_mismo_dni:
                placeholders = ", ".join("?" for _ in ids_mismo_dni)
                conn.execute(
                    f"""
                    UPDATE turnos
                    SET ficha_clinica = ?, editado_por_nombre = ?
                    WHERE id IN ({placeholders});
                    """,
                    (ficha_json, current_user["nombre"], *ids_mismo_dni),
                )
            else:
                conn.execute(
                    "UPDATE turnos SET ficha_clinica = ?, editado_por_nombre = ? WHERE id = ?;",
                    (ficha_json, current_user["nombre"], turno_id),
                )
        elif nombre_limpio:
            conn.execute(
                """
                UPDATE turnos
                SET ficha_clinica = ?, editado_por_nombre = ?
                WHERE TRIM(COALESCE(dni, '')) = ''
                  AND LOWER(TRIM(nombre)) = ?;
                """,
                (ficha_json, current_user["nombre"], nombre_limpio),
            )
        else:
            conn.execute(
                "UPDATE turnos SET ficha_clinica = ?, editado_por_nombre = ? WHERE id = ?;",
                (ficha_json, current_user["nombre"], turno_id),
            )

        conn.commit()
        row = conn.execute("SELECT * FROM turnos WHERE id = ?;", (turno_id,)).fetchone()

    await ws_manager.broadcast({"evento": "turnos_actualizados"})
    es_admin = current_user.get("rol") == "admin"
    return row_to_turno(row, es_admin=es_admin)


@app.delete("/turnos/{turno_id}")
async def eliminar_turno(
    turno_id: int, _: Dict[str, Any] = Depends(get_current_user)
) -> Dict[str, str]:
    with get_conn() as conn:
        cur = conn.execute("DELETE FROM turnos WHERE id = ?;", (turno_id,))
        conn.commit()
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Turno no encontrado.")
    await ws_manager.broadcast({"evento": "turnos_actualizados"})
    return {"status": "ok"}
