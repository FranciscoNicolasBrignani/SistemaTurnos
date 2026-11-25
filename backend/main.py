import sqlite3
from datetime import datetime
from typing import List
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

DB_PATH = "turnera.db"


class TurnoBase(BaseModel):
    nombre: str
    telefono: str
    fecha: str  
    hora: str   


class Turno(TurnoBase):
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
                hora TEXT NOT NULL
            )
            """
        )
        conn.commit()


def validar_fecha_hora(fecha_str: str, hora_str: str) -> None:
    try:
        turno_dt = datetime.strptime(f"{fecha_str.strip()} {hora_str.strip()}", "%Y-%m-%d %H:%M")
    except ValueError:
        raise HTTPException(
            status_code=400,
            detail="El formato de fecha u hora no es válido."
        )

    if turno_dt < datetime.now():
        raise HTTPException(
            status_code=400,
            detail="No se puede asignar un turno en una fecha u horario que ya pasó."
        )


@app.on_event("startup")
def on_startup():
    init_db()


@app.get("/turnos", response_model=List[Turno])
def listar_turnos():
    with get_db() as conn:
        filas = conn.execute(
            "SELECT id, nombre, telefono, fecha, hora FROM turnos ORDER BY fecha ASC, hora ASC"
        ).fetchall()
        return [dict(fila) for fila in filas]


@app.post("/turnos", response_model=Turno, status_code=201)
def crear_turno(turno: TurnoBase):
    validar_fecha_hora(turno.fecha, turno.hora)

    with get_db() as conn:
        cursor = conn.execute(
            "INSERT INTO turnos (nombre, telefono, fecha, hora) VALUES (?, ?, ?, ?)",
            (turno.nombre.strip(), turno.telefono.strip(), turno.fecha, turno.hora),
        )
        conn.commit()
        nuevo_id = cursor.lastrowid
        fila = conn.execute(
            "SELECT id, nombre, telefono, fecha, hora FROM turnos WHERE id = ?",
            (nuevo_id,),
        ).fetchone()
        return dict(fila)


@app.put("/turnos/{turno_id}", response_model=Turno)
def actualizar_turno(turno_id: int, turno: TurnoBase):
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
            SET nombre = ?, telefono = ?, fecha = ?, hora = ?
            WHERE id = ?
            """,
            (turno.nombre.strip(), turno.telefono.strip(), turno.fecha, turno.hora, turno_id),
        )
        conn.commit()

        fila = conn.execute(
            "SELECT id, nombre, telefono, fecha, hora FROM turnos WHERE id = ?",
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