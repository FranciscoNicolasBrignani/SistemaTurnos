from contextlib import asynccontextmanager
from datetime import datetime, timedelta
import json
import sqlite3
from typing import List, Literal, Optional

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

DB_PATH = "turnera.db"

MedioPago = Literal["Efectivo", "Debito", "Transferencia", "QR", "Tarjeta", "Fava"]

EstadoTurno = Literal[
    "Pago",
    "Falta pagar",
    "Completar pago",
    "Reprogramar",
    "Turno libre",
    "Prevencion",
]

AvisoAlta = Literal["Confirmado", "Por confirmar"]
AvisoTurno = Literal[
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
]

TurnoTrabajo = Literal["Mañana", "Tarde", "Ambos"]


class TurnoCrear(BaseModel):
    nombre: str
    telefono: str
    fecha: str
    hora: str
    duracion_minutos: int = Field(default=30, ge=5, le=360)
    profesional: str
    prestacion: str
    valor: float = Field(default=0, ge=0)
    pago_profesional: float = Field(default=0, ge=0)
    medio_pago: MedioPago = "Efectivo"
    estado: EstadoTurno = "Falta pagar"
    aviso: AvisoAlta = "Por confirmar"


class TurnoActualizar(BaseModel):
    nombre: str
    telefono: str
    fecha: str
    hora: str
    duracion_minutos: int = Field(default=30, ge=5, le=360)
    profesional: str
    prestacion: str
    valor: float = Field(default=0, ge=0)
    pago_profesional: float = Field(default=0, ge=0)
    medio_pago: MedioPago = "Efectivo"
    estado: EstadoTurno = "Falta pagar"
    aviso: Optional[AvisoTurno] = "Por confirmar"


class Turno(TurnoActualizar):
    id: int


class ProfesionalBase(BaseModel):
    nombre: str
    especialidad: str = ""
    telefono: str = ""
    turno_trabajo: TurnoTrabajo = "Mañana"
    hora_desde: str = "09:00"
    hora_hasta: str = "13:00"
    dias_trabajo: List[str] = Field(default_factory=list)  


class Profesional(ProfesionalBase):
    id: int


def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    with get_db() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS turnos (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                nombre TEXT NOT NULL,
                telefono TEXT NOT NULL,
                fecha TEXT NOT NULL,
                hora TEXT NOT NULL,
                duracion_minutos INTEGER NOT NULL DEFAULT 30,
                profesional TEXT NOT NULL DEFAULT '',
                prestacion TEXT NOT NULL DEFAULT '',
                valor REAL NOT NULL DEFAULT 0,
                pago_profesional REAL NOT NULL DEFAULT 0,
                medio_pago TEXT NOT NULL DEFAULT 'Efectivo',
                estado TEXT NOT NULL DEFAULT 'Falta pagar',
                aviso TEXT NOT NULL DEFAULT 'Por confirmar'
            )
            """
        )

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS profesionales (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                nombre TEXT NOT NULL UNIQUE,
                especialidad TEXT NOT NULL DEFAULT '',
                telefono TEXT NOT NULL DEFAULT '',
                turno_trabajo TEXT NOT NULL DEFAULT 'Mañana',
                hora_desde TEXT NOT NULL DEFAULT '09:00',
                hora_hasta TEXT NOT NULL DEFAULT '13:00',
                dias_trabajo TEXT NOT NULL DEFAULT '[]'
            )
            """
        )

        columnas_existentes = {
            fila["name"] for fila in conn.execute("PRAGMA table_info(turnos)").fetchall()
        }

        migraciones = {
            "duracion_minutos": "ALTER TABLE turnos ADD COLUMN duracion_minutos INTEGER NOT NULL DEFAULT 30",
            "profesional": "ALTER TABLE turnos ADD COLUMN profesional TEXT NOT NULL DEFAULT ''",
            "prestacion": "ALTER TABLE turnos ADD COLUMN prestacion TEXT NOT NULL DEFAULT ''",
            "valor": "ALTER TABLE turnos ADD COLUMN valor REAL NOT NULL DEFAULT 0",
            "pago_profesional": "ALTER TABLE turnos ADD COLUMN pago_profesional REAL NOT NULL DEFAULT 0",
            "medio_pago": "ALTER TABLE turnos ADD COLUMN medio_pago TEXT NOT NULL DEFAULT 'Efectivo'",
            "estado": "ALTER TABLE turnos ADD COLUMN estado TEXT NOT NULL DEFAULT 'Falta pagar'",
            "aviso": "ALTER TABLE turnos ADD COLUMN aviso TEXT NOT NULL DEFAULT 'Por confirmar'",
        }

        for col, sql in migraciones.items():
            if col not in columnas_existentes:
                conn.execute(sql)

        conn.commit()


def serializar_profesional(fila: sqlite3.Row) -> dict:
    data = dict(fila)
    try:
        dias = json.loads(data.get("dias_trabajo") or "[]")
        data["dias_trabajo"] = sorted(set(d for d in dias if isinstance(d, str)))
    except json.JSONDecodeError:
        data["dias_trabajo"] = []
    return data


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    yield


app = FastAPI(lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def parsear_inicio_fin(
    fecha_str: str, hora_str: str, duracion_minutos: int
) -> tuple[datetime, datetime]:
    try:
        inicio = datetime.strptime(
            f"{fecha_str.strip()} {hora_str.strip()}", "%Y-%m-%d %H:%M"
        )
    except ValueError:
        raise HTTPException(
            status_code=400,
            detail="El formato de fecha u hora no es válido.",
        )

    fin = inicio + timedelta(minutes=duracion_minutos)
    return inicio, fin


def validar_reglas_turno(
    conn: sqlite3.Connection,
    fecha_str: str,
    hora_str: str,
    duracion_minutos: int,
    profesional: str,
    excluir_id: Optional[int] = None,
) -> None:
    inicio, fin = parsear_inicio_fin(fecha_str, hora_str, duracion_minutos)

    if inicio < datetime.now():
        raise HTTPException(
            status_code=400,
            detail="No podés asignar un turno en una fecha u horario que ya pasó.",
        )

    minutos_desde_medianoche = inicio.hour * 60 + inicio.minute
    manana_inicio = 9 * 60            
    manana_fin = 13 * 60              
    tarde_inicio = 13 * 60           
    tarde_fin = 19 * 60               

    en_manana = manana_inicio <= minutos_desde_medianoche < manana_fin
    en_tarde = tarde_inicio <= minutos_desde_medianoche < tarde_fin

    if not (en_manana or en_tarde):
        raise HTTPException(
            status_code=400,
            detail="El horario de inicio debe estar entre las 09:00 y las 13:00 (mañana) o entre las 13:00 y las 19:00 (tarde).",
        )

    if en_manana:
        limite_manana = datetime(inicio.year, inicio.month, inicio.day, 13, 0)
        if fin > limite_manana:
            raise HTTPException(
                status_code=400,
                detail="Los turnos de la mañana no pueden extenderse más allá de las 13:00.",
            )

    if en_tarde:
        limite_tarde = datetime(inicio.year, inicio.month, inicio.day, 19, 0)
        if fin > limite_tarde:
            raise HTTPException(
                status_code=400,
                detail="Los turnos de la tarde no pueden extenderse más allá de las 19:00 (cierre).",
            )

    prof_limpio = profesional.strip().lower()
    query = """
        SELECT id, fecha, hora, duracion_minutos, profesional
        FROM turnos
        WHERE fecha = ? AND LOWER(TRIM(profesional)) = ?
    """
    params: list = [fecha_str.strip(), prof_limpio]
    if excluir_id is not None:
        query += " AND id != ?"
        params.append(excluir_id)

    existentes = conn.execute(query, params).fetchall()
    for fila in existentes:
        ex_inicio, ex_fin = parsear_inicio_fin(
            fila["fecha"], fila["hora"], int(fila["duracion_minutos"] or 30)
        )
        if inicio < ex_fin and fin > ex_inicio:
            raise HTTPException(
                status_code=409,
                detail=f"El profesional ya tiene un turno asignado de {ex_inicio.strftime('%H:%M')} a {ex_fin.strftime('%H:%M')}.",
            )


@app.get("/profesionales", response_model=List[Profesional])
def listar_profesionales():
    with get_db() as conn:
        filas = conn.execute(
            """
            SELECT id, nombre, especialidad, telefono, turno_trabajo,
                   hora_desde, hora_hasta, dias_trabajo
            FROM profesionales
            ORDER BY nombre ASC
            """
        ).fetchall()
        return [serializar_profesional(fila) for fila in filas]


@app.post("/profesionales", response_model=Profesional, status_code=201)
def crear_profesional(prof: ProfesionalBase):
    nombre_limpio = prof.nombre.strip()
    if not nombre_limpio:
        raise HTTPException(status_code=400, detail="El nombre del profesional es obligatorio.")

    dias_limpios = sorted(set(d.strip() for d in prof.dias_trabajo if d.strip()))

    with get_db() as conn:
        existente = conn.execute(
            "SELECT id FROM profesionales WHERE LOWER(TRIM(nombre)) = LOWER(?)",
            (nombre_limpio,),
        ).fetchone()
        if existente:
            raise HTTPException(
                status_code=409,
                detail="Ya existe un profesional registrado con ese nombre.",
            )

        cursor = conn.execute(
            """
            INSERT INTO profesionales (
                nombre, especialidad, telefono, turno_trabajo,
                hora_desde, hora_hasta, dias_trabajo
            )
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                nombre_limpio,
                prof.especialidad.strip(),
                prof.telefono.strip(),
                prof.turno_trabajo,
                prof.hora_desde.strip(),
                prof.hora_hasta.strip(),
                json.dumps(dias_limpios),
            ),
        )
        conn.commit()
        nuevo_id = cursor.lastrowid
        fila = conn.execute(
            """
            SELECT id, nombre, especialidad, telefono, turno_trabajo,
                   hora_desde, hora_hasta, dias_trabajo
            FROM profesionales
            WHERE id = ?
            """,
            (nuevo_id,),
        ).fetchone()
        return serializar_profesional(fila)


@app.put("/profesionales/{prof_id}", response_model=Profesional)
def actualizar_profesional(prof_id: int, prof: ProfesionalBase):
    nombre_limpio = prof.nombre.strip()
    if not nombre_limpio:
        raise HTTPException(status_code=400, detail="El nombre del profesional es obligatorio.")

    dias_limpios = sorted(set(d.strip() for d in prof.dias_trabajo if d.strip()))

    with get_db() as conn:
        existente = conn.execute(
            "SELECT id FROM profesionales WHERE id = ?", (prof_id,)
        ).fetchone()
        if not existente:
            raise HTTPException(status_code=404, detail="Profesional no encontrado.")

        conn.execute(
            """
            UPDATE profesionales
            SET nombre = ?, especialidad = ?, telefono = ?, turno_trabajo = ?,
                hora_desde = ?, hora_hasta = ?, dias_trabajo = ?
            WHERE id = ?
            """,
            (
                nombre_limpio,
                prof.especialidad.strip(),
                prof.telefono.strip(),
                prof.turno_trabajo,
                prof.hora_desde.strip(),
                prof.hora_hasta.strip(),
                json.dumps(dias_limpios),
                prof_id,
            ),
        )
        conn.commit()

        fila = conn.execute(
            """
            SELECT id, nombre, especialidad, telefono, turno_trabajo,
                   hora_desde, hora_hasta, dias_trabajo
            FROM profesionales
            WHERE id = ?
            """,
            (prof_id,),
        ).fetchone()
        return serializar_profesional(fila)


@app.delete("/profesionales/{prof_id}")
def eliminar_profesional(prof_id: int):
    with get_db() as conn:
        cursor = conn.execute("DELETE FROM profesionales WHERE id = ?", (prof_id,))
        conn.commit()
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Profesional no encontrado.")
        return {"mensaje": "Profesional eliminado correctamente"}


@app.get("/turnos", response_model=List[Turno])
def listar_turnos():
    with get_db() as conn:
        filas = conn.execute(
            """
            SELECT id, nombre, telefono, fecha, hora, duracion_minutos, profesional,
                   prestacion, valor, pago_profesional, medio_pago, estado, aviso
            FROM turnos
            ORDER BY fecha ASC, hora ASC
            """
        ).fetchall()
        return [dict(fila) for fila in filas]


@app.post("/turnos", response_model=Turno, status_code=201)
def crear_turno(turno: TurnoCrear):
    with get_db() as conn:
        validar_reglas_turno(
            conn=conn,
            fecha_str=turno.fecha,
            hora_str=turno.hora,
            duracion_minutos=turno.duracion_minutos,
            profesional=turno.profesional,
        )

        cursor = conn.execute(
            """
            INSERT INTO turnos (
                nombre, telefono, fecha, hora, duracion_minutos, profesional,
                prestacion, valor, pago_profesional, medio_pago, estado, aviso
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                turno.nombre.strip(),
                turno.telefono.strip(),
                turno.fecha.strip(),
                turno.hora.strip(),
                turno.duracion_minutos,
                turno.profesional.strip(),
                turno.prestacion.strip(),
                turno.valor,
                turno.pago_profesional,
                turno.medio_pago,
                turno.estado,
                turno.aviso,
            ),
        )
        conn.commit()
        nuevo_id = cursor.lastrowid
        fila = conn.execute(
            """
            SELECT id, nombre, telefono, fecha, hora, duracion_minutos, profesional,
                   prestacion, valor, pago_profesional, medio_pago, estado, aviso
            FROM turnos
            WHERE id = ?
            """,
            (nuevo_id,),
        ).fetchone()
        return dict(fila)


@app.put("/turnos/{turno_id}", response_model=Turno)
def actualizar_turno(turno_id: int, turno: TurnoActualizar):
    with get_db() as conn:
        existente = conn.execute(
            "SELECT id FROM turnos WHERE id = ?", (turno_id,)
        ).fetchone()
        if not existente:
            raise HTTPException(status_code=404, detail="Turno no encontrado.")

        validar_reglas_turno(
            conn=conn,
            fecha_str=turno.fecha,
            hora_str=turno.hora,
            duracion_minutos=turno.duracion_minutos,
            profesional=turno.profesional,
            excluir_id=turno_id,
        )

        conn.execute(
            """
            UPDATE turnos
            SET nombre = ?, telefono = ?, fecha = ?, hora = ?, duracion_minutos = ?,
                profesional = ?, prestacion = ?, valor = ?, pago_profesional = ?,
                medio_pago = ?, estado = ?, aviso = ?
            WHERE id = ?
            """,
            (
                turno.nombre.strip(),
                turno.telefono.strip(),
                turno.fecha.strip(),
                turno.hora.strip(),
                turno.duracion_minutos,
                turno.profesional.strip(),
                turno.prestacion.strip(),
                turno.valor,
                turno.pago_profesional,
                turno.medio_pago,
                turno.estado,
                turno.aviso or "Por confirmar",
                turno_id,
            ),
        )
        conn.commit()

        fila = conn.execute(
            """
            SELECT id, nombre, telefono, fecha, hora, duracion_minutos, profesional,
                   prestacion, valor, pago_profesional, medio_pago, estado, aviso
            FROM turnos
            WHERE id = ?
            """,
            (turno_id,),
        ).fetchone()
        return dict(fila)


@app.delete("/turnos/{turno_id}")
def eliminar_turno(turno_id: int):
    with get_db() as conn:
        cursor = conn.execute("DELETE FROM turnos WHERE id = ?", (turno_id,))
        conn.commit()
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Turno no encontrado.")
        return {"mensaje": "Turno eliminado correctamente"}