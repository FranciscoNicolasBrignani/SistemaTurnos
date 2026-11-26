from contextlib import asynccontextmanager
from datetime import datetime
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


class TurnoCrear(BaseModel):
    nombre: str
    telefono: str
    fecha: str
    hora: str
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
    profesional: str
    prestacion: str
    valor: float = Field(default=0, ge=0)
    pago_profesional: float = Field(default=0, ge=0)
    medio_pago: MedioPago = "Efectivo"
    estado: EstadoTurno = "Falta pagar"
    aviso: Optional[AvisoTurno] = "Por confirmar"


class Turno(TurnoActualizar):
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

        columnas_existentes = {
            fila["name"] for fila in conn.execute("PRAGMA table_info(turnos)").fetchall()
        }

        migraciones = {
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


def validar_fecha_hora(fecha_str: str, hora_str: str) -> None:
    try:
        turno_dt = datetime.strptime(
            f"{fecha_str.strip()} {hora_str.strip()}", "%Y-%m-%d %H:%M"
        )
    except ValueError:
        raise HTTPException(
            status_code=400,
            detail="El formato de fecha u hora no es válido.",
        )

    if turno_dt < datetime.now():
        raise HTTPException(
            status_code=400,
            detail="No se puede asignar un turno en una fecha u horario que ya pasó.",
        )


@app.get("/turnos", response_model=List[Turno])
def listar_turnos():
    with get_db() as conn:
        filas = conn.execute(
            """
            SELECT id, nombre, telefono, fecha, hora, profesional,
                   prestacion, valor, pago_profesional, medio_pago, estado, aviso
            FROM turnos
            ORDER BY fecha ASC, hora ASC
            """
        ).fetchall()
        return [dict(fila) for fila in filas]


@app.post("/turnos", response_model=Turno, status_code=201)
def crear_turno(turno: TurnoCrear):
    validar_fecha_hora(turno.fecha, turno.hora)

    with get_db() as conn:
        cursor = conn.execute(
            """
            INSERT INTO turnos (
                nombre, telefono, fecha, hora, profesional,
                prestacion, valor, pago_profesional, medio_pago, estado, aviso
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                turno.nombre.strip(),
                turno.telefono.strip(),
                turno.fecha.strip(),
                turno.hora.strip(),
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
            SELECT id, nombre, telefono, fecha, hora, profesional,
                   prestacion, valor, pago_profesional, medio_pago, estado, aviso
            FROM turnos
            WHERE id = ?
            """,
            (nuevo_id,),
        ).fetchone()
        return dict(fila)


@app.put("/turnos/{turno_id}", response_model=Turno)
def actualizar_turno(turno_id: int, turno: TurnoActualizar):
    validar_fecha_hora(turno.fecha, turno.hora)

    with get_db() as conn:
        existente = conn.execute(
            "SELECT id FROM turnos WHERE id = ?", (turno_id,)
        ).fetchone()
        if not existente:
            raise HTTPException(status_code=404, detail="Turno no encontrado.")

        conn.execute(
            """
            UPDATE turnos
            SET nombre = ?, telefono = ?, fecha = ?, hora = ?, profesional = ?,
                prestacion = ?, valor = ?, pago_profesional = ?, medio_pago = ?,
                estado = ?, aviso = ?
            WHERE id = ?
            """,
            (
                turno.nombre.strip(),
                turno.telefono.strip(),
                turno.fecha.strip(),
                turno.hora.strip(),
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
            SELECT id, nombre, telefono, fecha, hora, profesional,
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