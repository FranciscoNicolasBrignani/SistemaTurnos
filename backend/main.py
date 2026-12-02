from contextlib import asynccontextmanager
from datetime import datetime, timedelta
import json
import sqlite3
from typing import Dict, List, Literal, Optional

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


class FranjaHoraria(BaseModel):
    desde: str
    hasta: str


class TurnoCrear(BaseModel):
    nombre: str
    telefono: str
    dni: str = ""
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
    tiene_obra_social: bool = False
    obra_social: Optional[str] = None
    plan: Optional[str] = None
    nro_afiliado: Optional[str] = None
    observaciones: str = ""


class TurnoActualizar(BaseModel):
    nombre: str
    telefono: str
    dni: str = ""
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
    tiene_obra_social: bool = False
    obra_social: Optional[str] = None
    plan: Optional[str] = None
    nro_afiliado: Optional[str] = None
    observaciones: str = ""


class Turno(TurnoActualizar):
    id: int


class ProfesionalBase(BaseModel):
    nombre: str
    especialidad: str = ""
    telefono: str = ""
    disponibilidad_por_fecha: Dict[str, List[FranjaHoraria]] = Field(
        default_factory=dict
    )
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
                dni TEXT NOT NULL DEFAULT '',
                fecha TEXT NOT NULL,
                hora TEXT NOT NULL,
                duracion_minutos INTEGER NOT NULL DEFAULT 30,
                profesional TEXT NOT NULL DEFAULT '',
                prestacion TEXT NOT NULL DEFAULT '',
                valor REAL NOT NULL DEFAULT 0,
                pago_profesional REAL NOT NULL DEFAULT 0,
                medio_pago TEXT NOT NULL DEFAULT 'Efectivo',
                estado TEXT NOT NULL DEFAULT 'Falta pagar',
                aviso TEXT NOT NULL DEFAULT 'Por confirmar',
                tiene_obra_social INTEGER NOT NULL DEFAULT 0,
                obra_social TEXT,
                plan TEXT,
                nro_afiliado TEXT,
                observaciones TEXT NOT NULL DEFAULT ''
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
                disponibilidad_por_fecha TEXT NOT NULL DEFAULT '{}',
                dias_trabajo TEXT NOT NULL DEFAULT '[]'
            )
            """
        )

        cols_turnos = {
            fila["name"] for fila in conn.execute("PRAGMA table_info(turnos)").fetchall()
        }
        migraciones_turnos = {
            "dni": "ALTER TABLE turnos ADD COLUMN dni TEXT NOT NULL DEFAULT ''",
            "duracion_minutos": "ALTER TABLE turnos ADD COLUMN duracion_minutos INTEGER NOT NULL DEFAULT 30",
            "profesional": "ALTER TABLE turnos ADD COLUMN profesional TEXT NOT NULL DEFAULT ''",
            "prestacion": "ALTER TABLE turnos ADD COLUMN prestacion TEXT NOT NULL DEFAULT ''",
            "valor": "ALTER TABLE turnos ADD COLUMN valor REAL NOT NULL DEFAULT 0",
            "pago_profesional": "ALTER TABLE turnos ADD COLUMN pago_profesional REAL NOT NULL DEFAULT 0",
            "medio_pago": "ALTER TABLE turnos ADD COLUMN medio_pago TEXT NOT NULL DEFAULT 'Efectivo'",
            "estado": "ALTER TABLE turnos ADD COLUMN estado TEXT NOT NULL DEFAULT 'Falta pagar'",
            "aviso": "ALTER TABLE turnos ADD COLUMN aviso TEXT NOT NULL DEFAULT 'Por confirmar'",
            "tiene_obra_social": "ALTER TABLE turnos ADD COLUMN tiene_obra_social INTEGER NOT NULL DEFAULT 0",
            "obra_social": "ALTER TABLE turnos ADD COLUMN obra_social TEXT",
            "plan": "ALTER TABLE turnos ADD COLUMN plan TEXT",
            "nro_afiliado": "ALTER TABLE turnos ADD COLUMN nro_afiliado TEXT",
            "observaciones": "ALTER TABLE turnos ADD COLUMN observaciones TEXT NOT NULL DEFAULT ''",
        }
        for col, sql in migraciones_turnos.items():
            if col not in cols_turnos:
                conn.execute(sql)

        cols_prof = {
            fila["name"]
            for fila in conn.execute("PRAGMA table_info(profesionales)").fetchall()
        }
        if "disponibilidad_por_fecha" not in cols_prof:
            conn.execute(
                "ALTER TABLE profesionales ADD COLUMN disponibilidad_por_fecha TEXT NOT NULL DEFAULT '{}'"
            )

        conn.commit()


def normalizar_obra_social(
    tiene_os: bool,
    obra_social: Optional[str],
    plan: Optional[str],
    nro_afiliado: Optional[str],
) -> tuple[int, Optional[str], Optional[str], Optional[str]]:
    if not tiene_os:
        return 0, None, None, None
    os_limpia = (obra_social or "").strip() or None
    plan_limpio = (plan or "").strip() or None
    afiliado_limpio = (nro_afiliado or "").strip() or None
    return 1, os_limpia, plan_limpio, afiliado_limpio


def hora_a_minutos(hora_str: str) -> int:
    partes = hora_str.strip().split(":")
    return int(partes[0]) * 60 + int(partes[1])


def normalizar_disponibilidad(
    raw_disp: dict, dias_fallback: List[str]
) -> tuple[Dict[str, List[dict]], List[str]]:
    limpio: Dict[str, List[dict]] = {}
    if isinstance(raw_disp, dict):
        for fecha_key, franjas in raw_disp.items():
            if not isinstance(fecha_key, str) or not fecha_key.strip():
                continue
            f_key = fecha_key.strip()
            lista_franjas: List[dict] = []
            if isinstance(franjas, list):
                for item in franjas:
                    if isinstance(item, dict):
                        desde = str(item.get("desde", "")).strip()
                        hasta = str(item.get("hasta", "")).strip()
                        if desde and hasta:
                            lista_franjas.append({"desde": desde, "hasta": hasta})
            lista_franjas.sort(key=lambda x: hora_a_minutos(x["desde"]))
            if lista_franjas:
                limpio[f_key] = lista_franjas

    for d in dias_fallback:
        f_key = d.strip()
        if f_key and f_key not in limpio:
            limpio[f_key] = [{"desde": "09:00", "hasta": "13:00"}]

    dias_ordenados = sorted(limpio.keys())
    return limpio, dias_ordenados


def serializar_profesional(fila: sqlite3.Row) -> dict:
    data = dict(fila)
    try:
        dias_raw = json.loads(data.get("dias_trabajo") or "[]")
        dias_lista = [d for d in dias_raw if isinstance(d, str)]
    except json.JSONDecodeError:
        dias_lista = []

    try:
        disp_raw = json.loads(data.get("disponibilidad_por_fecha") or "{}")
    except json.JSONDecodeError:
        disp_raw = {}

    disp_limpia, dias_ordenados = normalizar_disponibilidad(disp_raw, dias_lista)
    data["disponibilidad_por_fecha"] = disp_limpia
    data["dias_trabajo"] = dias_ordenados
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
    prof_limpio = profesional.strip().lower()
    if not prof_limpio:
        raise HTTPException(
            status_code=400,
            detail="Debés seleccionar un profesional registrado en el sistema.",
        )

    prof_fila = conn.execute(
        """
        SELECT id, nombre, disponibilidad_por_fecha, dias_trabajo
        FROM profesionales
        WHERE LOWER(TRIM(nombre)) = ?
        """,
        (prof_limpio,),
    ).fetchone()
    if not prof_fila:
        raise HTTPException(
            status_code=400,
            detail="No podés agendar un turno porque el profesional no está cargado en el sistema.",
        )

    inicio, fin = parsear_inicio_fin(fecha_str, hora_str, duracion_minutos)

    if inicio < datetime.now():
        raise HTTPException(
            status_code=400,
            detail="No podés asignar un turno en una fecha u horario que ya pasó.",
        )

    minutos_desde_medianoche = inicio.hour * 60 + inicio.minute
    minutos_fin = minutos_desde_medianoche + duracion_minutos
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

    prof_serializado = serializar_profesional(prof_fila)
    disp_por_fecha = prof_serializado.get("disponibilidad_por_fecha") or {}
    dias_trabajo = prof_serializado.get("dias_trabajo") or []
    tiene_configuracion = bool(disp_por_fecha) or bool(dias_trabajo)
    franjas_dia = disp_por_fecha.get(fecha_str.strip()) or []

    if tiene_configuracion and not franjas_dia:
        raise HTTPException(
            status_code=400,
            detail=f"{prof_serializado['nombre']} no tiene horarios asignados para el día {fecha_str.strip()}.",
        )

    if franjas_dia:
        entra_en_franja = any(
            hora_a_minutos(f["desde"]) <= minutos_desde_medianoche
            and minutos_fin <= hora_a_minutos(f["hasta"])
            for f in franjas_dia
        )
        if not entra_en_franja:
            franjas_texto = " · ".join(
                f"{f['desde']} a {f['hasta']} hs" for f in franjas_dia
            )
            raise HTTPException(
                status_code=400,
                detail=f"{prof_serializado['nombre']} el {fecha_str.strip()} está disponible en: {franjas_texto}.",
            )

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
            SELECT id, nombre, especialidad, telefono, disponibilidad_por_fecha, dias_trabajo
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

    disp_raw = {
        k: [{"desde": f.desde, "hasta": f.hasta} for f in v]
        for k, v in prof.disponibilidad_por_fecha.items()
    }
    disp_limpia, dias_limpios = normalizar_disponibilidad(disp_raw, prof.dias_trabajo)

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
                nombre, especialidad, telefono, disponibilidad_por_fecha, dias_trabajo
            )
            VALUES (?, ?, ?, ?, ?)
            """,
            (
                nombre_limpio,
                prof.especialidad.strip(),
                prof.telefono.strip(),
                json.dumps(disp_limpia),
                json.dumps(dias_limpios),
            ),
        )
        conn.commit()
        nuevo_id = cursor.lastrowid
        fila = conn.execute(
            """
            SELECT id, nombre, especialidad, telefono, disponibilidad_por_fecha, dias_trabajo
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

    disp_raw = {
        k: [{"desde": f.desde, "hasta": f.hasta} for f in v]
        for k, v in prof.disponibilidad_por_fecha.items()
    }
    disp_limpia, dias_limpios = normalizar_disponibilidad(disp_raw, prof.dias_trabajo)

    with get_db() as conn:
        existente = conn.execute(
            "SELECT id FROM profesionales WHERE id = ?", (prof_id,)
        ).fetchone()
        if not existente:
            raise HTTPException(status_code=404, detail="Profesional no encontrado.")

        conn.execute(
            """
            UPDATE profesionales
            SET nombre = ?, especialidad = ?, telefono = ?,
                disponibilidad_por_fecha = ?, dias_trabajo = ?
            WHERE id = ?
            """,
            (
                nombre_limpio,
                prof.especialidad.strip(),
                prof.telefono.strip(),
                json.dumps(disp_limpia),
                json.dumps(dias_limpios),
                prof_id,
            ),
        )
        conn.commit()

        fila = conn.execute(
            """
            SELECT id, nombre, especialidad, telefono, disponibilidad_por_fecha, dias_trabajo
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
            SELECT id, nombre, telefono, dni, fecha, hora, duracion_minutos, profesional,
                   prestacion, valor, pago_profesional, medio_pago, estado, aviso,
                   tiene_obra_social, obra_social, plan, nro_afiliado, observaciones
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

        tiene_os_int, os_limpia, plan_limpio, afiliado_limpio = normalizar_obra_social(
            turno.tiene_obra_social,
            turno.obra_social,
            turno.plan,
            turno.nro_afiliado,
        )

        cursor = conn.execute(
            """
            INSERT INTO turnos (
                nombre, telefono, dni, fecha, hora, duracion_minutos, profesional,
                prestacion, valor, pago_profesional, medio_pago, estado, aviso,
                tiene_obra_social, obra_social, plan, nro_afiliado, observaciones
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                turno.nombre.strip(),
                turno.telefono.strip(),
                turno.dni.strip(),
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
                tiene_os_int,
                os_limpia,
                plan_limpio,
                afiliado_limpio,
                turno.observaciones.strip(),
            ),
        )
        conn.commit()
        nuevo_id = cursor.lastrowid
        fila = conn.execute(
            """
            SELECT id, nombre, telefono, dni, fecha, hora, duracion_minutos, profesional,
                   prestacion, valor, pago_profesional, medio_pago, estado, aviso,
                   tiene_obra_social, obra_social, plan, nro_afiliado, observaciones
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

        tiene_os_int, os_limpia, plan_limpio, afiliado_limpio = normalizar_obra_social(
            turno.tiene_obra_social,
            turno.obra_social,
            turno.plan,
            turno.nro_afiliado,
        )

        conn.execute(
            """
            UPDATE turnos
            SET nombre = ?, telefono = ?, dni = ?, fecha = ?, hora = ?,
                duracion_minutos = ?, profesional = ?, prestacion = ?, valor = ?,
                pago_profesional = ?, medio_pago = ?, estado = ?, aviso = ?,
                tiene_obra_social = ?, obra_social = ?, plan = ?, nro_afiliado = ?,
                observaciones = ?
            WHERE id = ?
            """,
            (
                turno.nombre.strip(),
                turno.telefono.strip(),
                turno.dni.strip(),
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
                tiene_os_int,
                os_limpia,
                plan_limpio,
                afiliado_limpio,
                turno.observaciones.strip(),
                turno_id,
            ),
        )
        conn.commit()

        fila = conn.execute(
            """
            SELECT id, nombre, telefono, dni, fecha, hora, duracion_minutos, profesional,
                   prestacion, valor, pago_profesional, medio_pago, estado, aviso,
                   tiene_obra_social, obra_social, plan, nro_afiliado, observaciones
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