import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import time
from pathlib import Path
from typing import Any, List, Optional, Set
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, Header, HTTPException, WebSocket, WebSocketDisconnect, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")

DATABASE_URL = os.getenv("DATABASE_URL", "").strip()
USE_POSTGRES = DATABASE_URL.lower().startswith(("postgres://", "postgresql://"))
DB_PATH = BASE_DIR / "agenda.db"
SECRET_KEY = os.getenv("AGENDA_SECRET_KEY", "cambia-esta-clave-secreta-en-produccion").encode("utf-8")
TOKEN_TTL_SECONDS = 60 * 60 * 12  # 12 horas

try:
    import psycopg
    from psycopg.rows import dict_row
    from psycopg_pool import ConnectionPool
except ImportError:
    psycopg = None
    dict_row = None
    ConnectionPool = None

if USE_POSTGRES and (psycopg is None or ConnectionPool is None):
    raise RuntimeError(
        "DATABASE_URL está configurada pero faltan 'psycopg[binary]' o 'psycopg-pool'. "
        "Agregalos a requirements.txt e instalalos."
    )


def _normalizar_pg_url(url: str) -> str:
    limpia = url.strip().strip('"').strip("'")
    if limpia.startswith("postgres://"):
        limpia = "postgresql://" + limpia[len("postgres://") :]
    partes = urlsplit(limpia)
    query = dict(parse_qsl(partes.query, keep_blank_values=True))
    query.setdefault("sslmode", "require")
    return urlunsplit((partes.scheme, partes.netloc, partes.path, urlencode(query), partes.fragment))


pg_pool: Optional[Any] = None


def init_pg_pool() -> None:
    global pg_pool
    if USE_POSTGRES and pg_pool is None:
        pg_pool = ConnectionPool(
            conninfo=_normalizar_pg_url(DATABASE_URL),
            min_size=1,
            max_size=10,
            open=True,
            kwargs={"row_factory": dict_row},
        )


def close_pg_pool() -> None:
    global pg_pool
    if pg_pool is not None:
        pg_pool.close()
        pg_pool = None


def _adaptar_sql(sql: str) -> str:
    if not USE_POSTGRES:
        return sql
    adaptada = sql.replace("?", "%s")
    adaptada = re.sub(
        r"INTEGER\s+PRIMARY\s+KEY\s+AUTOINCREMENT",
        "SERIAL PRIMARY KEY",
        adaptada,
        flags=re.IGNORECASE,
    )
    return adaptada


class DbCursorAdapter:
    def __init__(self, cursor: Any, is_pg: bool, lastrowid: Optional[int] = None):
        self._cursor = cursor
        self._is_pg = is_pg
        self.lastrowid = lastrowid

    def fetchone(self) -> Optional[dict]:
        row = self._cursor.fetchone()
        if row is None:
            return None
        return dict(row)

    def fetchall(self) -> List[dict]:
        rows = self._cursor.fetchall()
        return [dict(r) for r in rows]


class DbConnectionAdapter:
    def __init__(self, conn: Any, is_pg: bool, from_pool: bool = False):
        self._conn = conn
        self._is_pg = is_pg
        self._from_pool = from_pool

    def __enter__(self) -> "DbConnectionAdapter":
        return self

    def __exit__(self, exc_type: Any, exc_val: Any, exc_tb: Any) -> None:
        try:
            if exc_type is not None:
                self._conn.rollback()
            else:
                self._conn.commit()
        finally:
            if self._is_pg and self._from_pool and pg_pool is not None:
                pg_pool.putconn(self._conn)
            else:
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
        if pg_pool is None:
            init_pg_pool()
        conn = pg_pool.getconn()
        return DbConnectionAdapter(conn, is_pg=True, from_pool=True)

    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return DbConnectionAdapter(conn, is_pg=False, from_pool=False)


def hash_password(password: str, salt: Optional[str] = None) -> str:
    salt_val = salt or secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        salt_val.encode("utf-8"),
        120_000,
    ).hex()
    return f"{salt_val}${digest}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        salt_val, _ = stored_hash.split("$", 1)
    except ValueError:
        return False
    return hmac.compare_digest(hash_password(password, salt_val), stored_hash)


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(data: str) -> bytes:
    padding = "=" * (-len(data) % 4)
    return base64.urlsafe_b64decode(data + padding)


def create_token(user_id: int, username: str, role: str) -> str:
    payload = {
        "sub": user_id,
        "username": username,
        "role": role,
        "exp": int(time.time()) + TOKEN_TTL_SECONDS,
    }
    payload_bytes = json.dumps(payload, separators=(",", ":")).encode("utf-8")
    payload_b64 = _b64url_encode(payload_bytes)
    sig = hmac.new(SECRET_KEY, payload_b64.encode("ascii"), hashlib.sha256).digest()
    return f"{payload_b64}.{_b64url_encode(sig)}"


def decode_token(token: str) -> dict:
    try:
        payload_b64, sig_b64 = token.split(".", 1)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token inválido") from exc

    expected_sig = hmac.new(SECRET_KEY, payload_b64.encode("ascii"), hashlib.sha256).digest()
    if not hmac.compare_digest(_b64url_encode(expected_sig), sig_b64):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Firma de token inválida")

    try:
        payload = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token corrupto") from exc

    if int(payload.get("exp", 0)) < int(time.time()):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Sesión expirada")

    return payload


def init_db() -> None:
    with get_conn() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS usuarios (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                nombre TEXT NOT NULL,
                username TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                role TEXT NOT NULL DEFAULT 'recepcion',
                activo INTEGER NOT NULL DEFAULT 1
            );
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS profesionales (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                nombre TEXT NOT NULL,
                especialidad TEXT NOT NULL DEFAULT '',
                activo INTEGER NOT NULL DEFAULT 1
            );
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS turnos (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                fecha TEXT NOT NULL,
                hora TEXT NOT NULL,
                paciente TEXT NOT NULL,
                telefono TEXT NOT NULL DEFAULT '',
                obra_social TEXT NOT NULL DEFAULT '',
                motivo TEXT NOT NULL DEFAULT '',
                estado TEXT NOT NULL DEFAULT 'pendiente',
                profesional_id INTEGER,
                creado_por TEXT NOT NULL DEFAULT '',
                FOREIGN KEY (profesional_id) REFERENCES profesionales(id) ON DELETE SET NULL
            );
            """
        )
        conn.execute("CREATE INDEX IF NOT EXISTS idx_turnos_fecha ON turnos(fecha);")

        existe_admin = conn.execute("SELECT id FROM usuarios LIMIT 1;").fetchone()
        if not existe_admin:
            conn.execute(
                """
                INSERT INTO usuarios (nombre, username, password_hash, role, activo)
                VALUES (?, ?, ?, ?, 1);
                """,
                ("Administrador", "admin", hash_password("admin123"), "admin"),
            )


class ConnectionManager:
    def __init__(self) -> None:
        self.active_connections: Set[WebSocket] = set()

    async def connect(self, websocket: WebSocket) -> None:
        await websocket.accept()
        self.active_connections.add(websocket)

    def disconnect(self, websocket: WebSocket) -> None:
        self.active_connections.discard(websocket)

    async def broadcast(self, message: dict) -> None:
        dead: List[WebSocket] = []
        for connection in list(self.active_connections):
            try:
                await connection.send_json(message)
            except Exception:
                dead.append(connection)
        for conn in dead:
            self.disconnect(conn)


ws_manager = ConnectionManager()

app = FastAPI(title="Sistema de Turnos Consultorio")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def on_startup() -> None:
    init_pg_pool()
    init_db()


@app.on_event("shutdown")
def on_shutdown() -> None:
    close_pg_pool()


class LoginRequest(BaseModel):
    username: str = Field(..., min_length=1)
    password: str = Field(..., min_length=1)


class RegisterRequest(BaseModel):
    nombre: str = Field(..., min_length=1)
    username: str = Field(..., min_length=1)
    password: str = Field(..., min_length=4)
    role: str = Field(default="recepcion")


class ProfesionalCreate(BaseModel):
    nombre: str = Field(..., min_length=1)
    especialidad: str = Field(default="")


class TurnoCreate(BaseModel):
    fecha: str = Field(..., min_length=8)
    hora: str = Field(..., min_length=4)
    paciente: str = Field(..., min_length=1)
    telefono: str = Field(default="")
    obra_social: str = Field(default="")
    motivo: str = Field(default="")
    estado: str = Field(default="pendiente")
    profesional_id: Optional[int] = None


class TurnoUpdate(BaseModel):
    fecha: Optional[str] = None
    hora: Optional[str] = None
    paciente: Optional[str] = None
    telefono: Optional[str] = None
    obra_social: Optional[str] = None
    motivo: Optional[str] = None
    estado: Optional[str] = None
    profesional_id: Optional[int] = None


def get_current_user(authorization: Optional[str] = Header(default=None)) -> dict:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Falta token de autorización")
    token = authorization.split(" ", 1)[1].strip()
    payload = decode_token(token)
    with get_conn() as conn:
        user = conn.execute(
            "SELECT id, nombre, username, role, activo FROM usuarios WHERE id = ?;",
            (payload["sub"],),
        ).fetchone()
    if not user or not user["activo"]:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Usuario inactivo o inexistente")
    return user


@app.get("/health")
def health() -> dict:
    return {"ok": True, "postgres": USE_POSTGRES}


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


@app.post("/auth/login")
def login(data: LoginRequest) -> dict:
    username_clean = data.username.strip().lower()
    with get_conn() as conn:
        user = conn.execute(
            "SELECT id, nombre, username, password_hash, role, activo FROM usuarios WHERE LOWER(username) = ?;",
            (username_clean,),
        ).fetchone()
    if not user or not user["activo"] or not verify_password(data.password, user["password_hash"]):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Usuario o contraseña incorrectos")

    token = create_token(user["id"], user["username"], user["role"])
    return {
        "token": token,
        "user": {
            "id": user["id"],
            "nombre": user["nombre"],
            "username": user["username"],
            "role": user["role"],
        },
    }


@app.post("/auth/register")
def register(data: RegisterRequest, current_user: dict = Depends(get_current_user)) -> dict:
    if current_user["role"] != "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Solo un administrador puede crear usuarios")

    username_clean = data.username.strip().lower()
    role_clean = data.role.strip().lower() if data.role.strip().lower() in ("admin", "recepcion", "profesional") else "recepcion"

    with get_conn() as conn:
        existente = conn.execute(
            "SELECT id FROM usuarios WHERE LOWER(username) = ?;",
            (username_clean,),
        ).fetchone()
        if existente:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Ese nombre de usuario ya existe")

        cur = conn.execute(
            """
            INSERT INTO usuarios (nombre, username, password_hash, role, activo)
            VALUES (?, ?, ?, ?, 1);
            """,
            (data.nombre.strip(), username_clean, hash_password(data.password), role_clean),
        )
        new_id = cur.lastrowid

    return {
        "id": new_id,
        "nombre": data.nombre.strip(),
        "username": username_clean,
        "role": role_clean,
    }


@app.get("/auth/me")
def me(current_user: dict = Depends(get_current_user)) -> dict:
    return {
        "id": current_user["id"],
        "nombre": current_user["nombre"],
        "username": current_user["username"],
        "role": current_user["role"],
    }


@app.get("/profesionales")
def listar_profesionales(current_user: dict = Depends(get_current_user)) -> List[dict]:
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT id, nombre, especialidad, activo FROM profesionales WHERE activo = 1 ORDER BY nombre ASC;"
        ).fetchall()
    return rows


@app.post("/profesionales")
async def crear_profesional(data: ProfesionalCreate, current_user: dict = Depends(get_current_user)) -> dict:
    with get_conn() as conn:
        cur = conn.execute(
            "INSERT INTO profesionales (nombre, especialidad, activo) VALUES (?, ?, 1);",
            (data.nombre.strip(), data.especialidad.strip()),
        )
        new_id = cur.lastrowid

    creado = {
        "id": new_id,
        "nombre": data.nombre.strip(),
        "especialidad": data.especialidad.strip(),
        "activo": 1,
    }
    await ws_manager.broadcast({"evento": "profesionales_actualizados"})
    return creado


@app.delete("/profesionales/{prof_id}")
async def eliminar_profesional(prof_id: int, current_user: dict = Depends(get_current_user)) -> dict:
    with get_conn() as conn:
        conn.execute("UPDATE profesionales SET activo = 0 WHERE id = ?;", (prof_id,))
    await ws_manager.broadcast({"evento": "profesionales_actualizados"})
    return {"ok": True, "id": prof_id}


@app.get("/turnos")
def listar_turnos(fecha: Optional[str] = None, current_user: dict = Depends(get_current_user)) -> List[dict]:
    with get_conn() as conn:
        if fecha:
            rows = conn.execute(
                """
                SELECT t.*, p.nombre AS profesional_nombre
                FROM turnos t
                LEFT JOIN profesionales p ON p.id = t.profesional_id
                WHERE t.fecha = ?
                ORDER BY t.hora ASC, t.id ASC;
                """,
                (fecha,),
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT t.*, p.nombre AS profesional_nombre
                FROM turnos t
                LEFT JOIN profesionales p ON p.id = t.profesional_id
                ORDER BY t.fecha ASC, t.hora ASC, t.id ASC;
                """
            ).fetchall()
    return rows


@app.post("/turnos")
async def crear_turno(data: TurnoCreate, current_user: dict = Depends(get_current_user)) -> dict:
    with get_conn() as conn:
        cur = conn.execute(
            """
            INSERT INTO turnos (fecha, hora, paciente, telefono, obra_social, motivo, estado, profesional_id, creado_por)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);
            """,
            (
                data.fecha.strip(),
                data.hora.strip(),
                data.paciente.strip(),
                data.telefono.strip(),
                data.obra_social.strip(),
                data.motivo.strip(),
                data.estado.strip() or "pendiente",
                data.profesional_id,
                current_user["username"],
            ),
        )
        new_id = cur.lastrowid
        creado = conn.execute(
            """
            SELECT t.*, p.nombre AS profesional_nombre
            FROM turnos t
            LEFT JOIN profesionales p ON p.id = t.profesional_id
            WHERE t.id = ?;
            """,
            (new_id,),
        ).fetchone()

    await ws_manager.broadcast({"evento": "turnos_actualizados"})
    return creado or {"id": new_id}


@app.put("/turnos/{turno_id}")
async def actualizar_turno(turno_id: int, data: TurnoUpdate, current_user: dict = Depends(get_current_user)) -> dict:
    campos = []
    valores: List[Any] = []
    payload = data.model_dump(exclude_unset=True)

    for clave, valor in payload.items():
        campos.append(f"{clave} = ?")
        valores.append(valor.strip() if isinstance(valor, str) else valor)

    if not campos:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No se enviaron campos para actualizar")

    valores.append(turno_id)

    with get_conn() as conn:
        conn.execute(f"UPDATE turnos SET {', '.join(campos)} WHERE id = ?;", tuple(valores))
        actualizado = conn.execute(
            """
            SELECT t.*, p.nombre AS profesional_nombre
            FROM turnos t
            LEFT JOIN profesionales p ON p.id = t.profesional_id
            WHERE t.id = ?;
            """,
            (turno_id,),
        ).fetchone()

    if not actualizado:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Turno no encontrado")

    await ws_manager.broadcast({"evento": "turnos_actualizados"})
    return actualizado


@app.delete("/turnos/{turno_id}")
async def eliminar_turno(turno_id: int, current_user: dict = Depends(get_current_user)) -> dict:
    with get_conn() as conn:
        conn.execute("DELETE FROM turnos WHERE id = ?;", (turno_id,))
    await ws_manager.broadcast({"evento": "turnos_actualizados"})
    return {"ok": True, "id": turno_id}