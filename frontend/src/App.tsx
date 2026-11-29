import { useEffect, useMemo, useState } from 'react';
import './styles.css';

const MEDIOS_PAGO = [
  'Efectivo',
  'Debito',
  'Transferencia',
  'QR',
  'Tarjeta',
  'Fava',
] as const;

const ESTADOS = [
  'Pago',
  'Falta pagar',
  'Completar pago',
  'Reprogramar',
  'Turno libre',
  'Prevencion',
] as const;

const AVISOS_ALTA = ['Confirmado', 'Por confirmar'] as const;

const AVISOS_TODOS = [
  'Confirmado',
  'Por confirmar',
  'No responde',
  'Presupuesto',
  'Mandar seguimiento',
  'Seguimiento enviado',
  'Fava',
  'Consulta',
  'Mandar recordatorio',
  'Prox turno',
  'Recordatorio enviado',
  'Reagendado',
  'Confirmo',
  'Falto',
  'Reagendar',
] as const;

const DURACIONES_MIN = [15, 20, 30, 45, 60, 75, 90, 120] as const;

// Grilla completa de horarios de la mañana (09:00 a 12:30)
const SLOTS_MANANA = [
  '09:00',
  '09:30',
  '10:00',
  '10:30',
  '11:00',
  '11:30',
  '12:00',
  '12:30',
] as const;

// Grilla completa de horarios de la tarde (13:00 a 18:30, cierre a las 19:00)
const SLOTS_TARDE = [
  '13:00',
  '13:30',
  '14:00',
  '14:30',
  '15:00',
  '15:30',
  '16:00',
  '16:30',
  '17:00',
  '17:30',
  '18:00',
  '18:30',
] as const;

type MedioPago = (typeof MEDIOS_PAGO)[number];
type EstadoTurno = (typeof ESTADOS)[number];
type AvisoAlta = (typeof AVISOS_ALTA)[number];
type AvisoTurno = (typeof AVISOS_TODOS)[number];

interface Turno {
  id: number;
  nombre: string;
  telefono: string;
  fecha: string;
  hora: string;
  duracion_minutos: number;
  profesional: string;
  prestacion: string;
  valor: number;
  pago_profesional: number;
  medio_pago: MedioPago;
  estado: EstadoTurno;
  aviso: AvisoTurno;
}

type FilaFranja =
  | {
      tipo: 'turno';
      key: string;
      ordenMin: number;
      turno: Turno;
    }
  | {
      tipo: 'slot';
      key: string;
      ordenMin: number;
      slot: string;
      ocupadoReal: boolean;
    };

const slugClase = (texto: string): string =>
  texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const obtenerHoyISO = (): string => {
  const hoy = new Date();
  const y = hoy.getFullYear();
  const m = String(hoy.getMonth() + 1).padStart(2, '0');
  const d = String(hoy.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const horaAMinutos = (horaStr: string): number => {
  const [h, m] = horaStr.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
};

const minutosAHora = (totalMin: number): string => {
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};

const formatearRangoHorario = (horaInicio: string, duracionMin: number): string => {
  const inicioMin = horaAMinutos(horaInicio);
  const finMin = inicioMin + (duracionMin || 30);
  return `${horaInicio} - ${minutosAHora(finMin)} hs`;
};

const formatearFecha = (fechaISO: string): string => {
  if (!fechaISO) return '';
  const partes = fechaISO.split('-');
  if (partes.length !== 3) return fechaISO;
  const [anio, mes, dia] = partes;
  return `${dia}/${mes}/${anio}`;
};

const formatearMoneda = (monto: number): string => {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0,
  }).format(Number.isFinite(monto) ? monto : 0);
};

const validarFechaYHora = (
  fechaStr: string,
  horaStr: string,
  duracionMin: number
): string | null => {
  if (!fechaStr || !horaStr) {
    return 'Debes completar la fecha y el horario.';
  }

  const [anio, mes, dia] = fechaStr.split('-').map(Number);
  const [horas, minutos] = horaStr.split(':').map(Number);

  if (!anio || !mes || !dia || Number.isNaN(horas) || Number.isNaN(minutos)) {
    return 'La fecha o el horario no son válidos.';
  }

  const fechaElegida = new Date(anio, mes - 1, dia, horas, minutos, 0, 0);
  const ahora = new Date();

  if (fechaElegida < ahora) {
    return 'No podés asignar un turno en una fecha u horario que ya pasó.';
  }

  const inicioMin = horas * 60 + minutos;
  const finMin = inicioMin + (duracionMin || 30);
  const enManana = inicioMin >= 9 * 60 && inicioMin < 13 * 60;
  const enTarde = inicioMin >= 13 * 60 && inicioMin < 19 * 60;

  if (!enManana && !enTarde) {
    return 'El turno debe iniciar entre las 09:00 y las 13:00 (mañana) o entre las 13:00 y las 19:00 (tarde).';
  }

  if (enManana && finMin > 13 * 60) {
    return 'En el turno mañana la consulta no puede extenderse más allá de las 13:00.';
  }

  if (enTarde && finMin > 19 * 60) {
    return 'En el turno tarde la consulta no puede extenderse más allá de las 19:00 (cierre).';
  }

  return null;
};

function App() {
  const [turnos, setTurnos] = useState<Turno[]>([]);
  const [nombre, setNombre] = useState('');
  const [telefono, setTelefono] = useState('');
  const [profesional, setProfesional] = useState('');
  const [prestacion, setPrestacion] = useState('');
  const [duracionMinutos, setDuracionMinutos] = useState<number>(30);
  const [valor, setValor] = useState<string>('');
  const [pagoProfesional, setPagoProfesional] = useState<string>('');
  const [medioPago, setMedioPago] = useState<MedioPago>('Efectivo');
  const [estado, setEstado] = useState<EstadoTurno>('Falta pagar');
  const [aviso, setAviso] = useState<AvisoAlta>('Por confirmar');
  const [fecha, setFecha] = useState<string>(obtenerHoyISO());
  const [hora, setHora] = useState<string>('09:00');

  const [fechaTabla, setFechaTabla] = useState<string>(obtenerHoyISO());
  const [profesionalTabla, setProfesionalTabla] = useState<string>('TODOS');
  const [filtroMedioPago, setFiltroMedioPago] = useState<string>('TODOS');
  const [filtroEstado, setFiltroEstado] = useState<string>('TODOS');
  const [filtroAviso, setFiltroAviso] = useState<string>('TODOS');

  const [modalAbierto, setModalAbierto] = useState(false);
  const [turnoEditando, setTurnoEditando] = useState<Turno | null>(null);
  const [mensajeError, setMensajeError] = useState<string | null>(null);
  const [mensajeExito, setMensajeExito] = useState<string | null>(null);

  const obtenerTurnos = async () => {
    try {
      const response = await fetch('http://127.0.0.1:8000/turnos');
      const data = await response.json();
      setTurnos(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error('Error con la carga de turnos', error);
    }
  };

  useEffect(() => {
    obtenerTurnos();
  }, []);

  useEffect(() => {
    if (!mensajeExito) return;

    const timer = window.setTimeout(() => {
      setMensajeExito(null);
    }, 4000);

    return () => window.clearTimeout(timer);
  }, [mensajeExito]);

  const profesionalesUnicos = useMemo(() => {
    const setProfs = new Set<string>();
    turnos.forEach((t) => {
      if (t.profesional?.trim()) setProfs.add(t.profesional.trim());
    });
    if (profesional.trim()) setProfs.add(profesional.trim());
    return Array.from(setProfs);
  }, [turnos, profesional]);

  const turnosDelDia = useMemo(() => {
    return turnos.filter((t) => {
      const mismaFecha = t.fecha === fechaTabla;
      const mismoProf =
        profesionalTabla === 'TODOS' ||
        t.profesional.trim().toLowerCase() === profesionalTabla.toLowerCase();
      const coincideMedio =
        filtroMedioPago === 'TODOS' || t.medio_pago === filtroMedioPago;
      const coincideEstado =
        filtroEstado === 'TODOS' || t.estado === filtroEstado;
      const coincideAviso = filtroAviso === 'TODOS' || t.aviso === filtroAviso;
      return (
        mismaFecha &&
        mismoProf &&
        coincideMedio &&
        coincideEstado &&
        coincideAviso
      );
    });
  }, [
    turnos,
    fechaTabla,
    profesionalTabla,
    filtroMedioPago,
    filtroEstado,
    filtroAviso,
  ]);

  const turnosOcupadosBase = useMemo(() => {
    return turnos.filter((t) => {
      const mismaFecha = t.fecha === fechaTabla;
      const mismoProf =
        profesionalTabla === 'TODOS' ||
        t.profesional.trim().toLowerCase() === profesionalTabla.toLowerCase();
      return mismaFecha && mismoProf;
    });
  }, [turnos, fechaTabla, profesionalTabla]);

  const eliminarTurno = async (id: number) => {
    setMensajeError(null);
    setMensajeExito(null);

    try {
      const response = await fetch(`http://127.0.0.1:8000/turnos/${id}`, {
        method: 'DELETE',
      });
      if (response.ok) {
        setMensajeExito('Turno eliminado correctamente.');
        obtenerTurnos();
      } else {
        setMensajeError('No se pudo eliminar el turno.');
      }
    } catch (error) {
      console.error('Error al eliminar el turno', error);
      setMensajeError('No se pudo conectar con el servidor.');
    }
  };

  const editarTurno = async (id: number) => {
    if (!turnoEditando) return;
    setMensajeError(null);
    setMensajeExito(null);

    const dur = Number(turnoEditando.duracion_minutos) || 30;
    const errorValidacion = validarFechaYHora(
      turnoEditando.fecha,
      turnoEditando.hora,
      dur
    );
    if (errorValidacion) {
      setMensajeError(errorValidacion);
      return;
    }

    const turnoActualizado = {
      nombre: turnoEditando.nombre,
      telefono: turnoEditando.telefono,
      fecha: turnoEditando.fecha,
      hora: turnoEditando.hora,
      duracion_minutos: dur,
      profesional: turnoEditando.profesional,
      prestacion: turnoEditando.prestacion,
      valor: Number(turnoEditando.valor) || 0,
      pago_profesional: Number(turnoEditando.pago_profesional) || 0,
      medio_pago: turnoEditando.medio_pago,
      estado: turnoEditando.estado,
      aviso: turnoEditando.aviso,
    };

    try {
      const response = await fetch(`http://127.0.0.1:8000/turnos/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(turnoActualizado),
      });

      if (response.ok) {
        setModalAbierto(false);
        setTurnoEditando(null);
        setMensajeError(null);
        setMensajeExito('Turno actualizado correctamente.');
        obtenerTurnos();
      } else {
        const errData = await response.json().catch(() => null);
        setMensajeError(errData?.detail || 'No se pudo editar el turno.');
      }
    } catch (error) {
      console.error('Error al editar el turno', error);
      setMensajeError('No se pudo conectar con el servidor.');
    }
  };

  const abrirEditor = (turno: Turno) => {
    setMensajeError(null);
    setMensajeExito(null);
    setTurnoEditando({
      ...turno,
      duracion_minutos: turno.duracion_minutos || 30,
    });
    setModalAbierto(true);
  };

  const seleccionarSlotLibre = (slotHora: string) => {
    setFecha(fechaTabla);
    setHora(slotHora);
    if (profesionalTabla !== 'TODOS') {
      setProfesional(profesionalTabla);
    }
    setMensajeError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMensajeError(null);
    setMensajeExito(null);

    const dur = Number(duracionMinutos) || 30;
    const errorValidacion = validarFechaYHora(fecha, hora, dur);
    if (errorValidacion) {
      setMensajeError(errorValidacion);
      return;
    }

    const nuevoTurno = {
      nombre,
      telefono,
      fecha,
      hora,
      duracion_minutos: dur,
      profesional,
      prestacion,
      valor: Number(valor) || 0,
      pago_profesional: Number(pagoProfesional) || 0,
      medio_pago: medioPago,
      estado,
      aviso,
    };

    try {
      const response = await fetch('http://127.0.0.1:8000/turnos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(nuevoTurno),
      });

      if (response.ok) {
        setFechaTabla(fecha);
        setNombre('');
        setTelefono('');
        setHora('09:00');
        setDuracionMinutos(30);
        setPrestacion('');
        setValor('');
        setPagoProfesional('');
        setMedioPago('Efectivo');
        setEstado('Falta pagar');
        setAviso('Por confirmar');
        setMensajeError(null);
        setMensajeExito('Turno agendado correctamente.');
        obtenerTurnos();
      } else {
        const errData = await response.json().catch(() => null);
        setMensajeError(errData?.detail || 'No se pudo agendar el turno.');
      }
    } catch (error) {
      console.error('Error al guardar el turno: ', error);
      setMensajeError('No se pudo conectar con el servidor.');
    }
  };

  const limpiarFiltros = () => {
    setProfesionalTabla('TODOS');
    setFiltroMedioPago('TODOS');
    setFiltroEstado('TODOS');
    setFiltroAviso('TODOS');
  };

  const hayFiltrosActivos =
    profesionalTabla !== 'TODOS' ||
    filtroMedioPago !== 'TODOS' ||
    filtroEstado !== 'TODOS' ||
    filtroAviso !== 'TODOS';

  const construirFilasFranja = (
    slots: readonly string[],
    inicioFranjaMin: number,
    finFranjaMin: number,
    prefijo: string
  ): FilaFranja[] => {
    const filas: FilaFranja[] = [];

    const turnosDeFranja = turnosDelDia.filter((t) => {
      const inicio = horaAMinutos(t.hora);
      return inicio >= inicioFranjaMin && inicio < finFranjaMin;
    });

    // Filas de turnos asignados
    for (const turno of turnosDeFranja) {
      const tInicio = horaAMinutos(turno.hora);
      const tFin = tInicio + (turno.duracion_minutos || 30);

      filas.push({
        tipo: 'turno',
        key: `${prefijo}-turno-${turno.id}`,
        ordenMin: tInicio,
        turno,
      });

      // Acceso directo para agendar ni bien termina el turno si no cae en múltiplo de 30
      if (tFin < finFranjaMin && tFin % 30 !== 0) {
        const horaSiguiente = minutosAHora(tFin);
        const ocupadoSiguiente = turnosOcupadosBase.some((t) => {
          const exInicio = horaAMinutos(t.hora);
          const exFin = exInicio + (t.duracion_minutos || 30);
          return tFin >= exInicio && tFin < exFin;
        });

        if (!ocupadoSiguiente) {
          filas.push({
            tipo: 'slot',
            key: `${prefijo}-fin-turno-${turno.id}-${horaSiguiente}`,
            ordenMin: tFin,
            slot: horaSiguiente,
            ocupadoReal: false,
          });
        }
      }
    }

    // Slots disponibles de la grilla (sin generar filas extra cuando ya están cubiertos por un turno)
    for (const slot of slots) {
      const slotMin = horaAMinutos(slot);
      const slotFinMin = slotMin + 30;

      const cubiertoPorTurnoVisible = turnosDeFranja.some((t) => {
        const tInicio = horaAMinutos(t.hora);
        const tFin = tInicio + (t.duracion_minutos || 30);
        return slotMin < tFin && slotFinMin > tInicio;
      });

      if (cubiertoPorTurnoVisible) {
        continue;
      }

      const ocupadoReal = turnosOcupadosBase.some((t) => {
        const tInicio = horaAMinutos(t.hora);
        const tFin = tInicio + (t.duracion_minutos || 30);
        return slotMin < tFin && slotFinMin > tInicio;
      });

      filas.push({
        tipo: 'slot',
        key: `${prefijo}-slot-${slot}`,
        ordenMin: slotMin,
        slot,
        ocupadoReal,
      });
    }

    return filas.sort((a, b) => {
      if (a.ordenMin !== b.ordenMin) return a.ordenMin - b.ordenMin;
      if (a.tipo === b.tipo) return 0;
      return a.tipo === 'turno' ? -1 : 1;
    });
  };

  // Mañana: 09:00 a 13:00
  const filasManana = useMemo(
    () => construirFilasFranja(SLOTS_MANANA, 9 * 60, 13 * 60, 'manana'),
    [turnosDelDia, turnosOcupadosBase]
  );

  // Tarde: 13:00 a 19:00 (cierre 19:00)
  const filasTarde = useMemo(
    () => construirFilasFranja(SLOTS_TARDE, 13 * 60, 19 * 60, 'tarde'),
    [turnosDelDia, turnosOcupadosBase]
  );

  const claseMensajeError = `mensaje-error ${
    mensajeError?.includes('ya pasó') ? 'mensaje-fecha-pasada' : ''
  }`;

  const renderTablaFranja = (
    titulo: string,
    subtitulo: string,
    filas: FilaFranja[]
  ) => (
    <div className="franja-bloque">
      <div className="franja-header">
        <h3>{titulo}</h3>
        <span className="franja-subtitulo">{subtitulo}</span>
      </div>

      <div className="tabla-wrapper">
        <table className="tabla-turnos">
          <thead>
            <tr>
              <th>Profesional</th>
              <th>Horario</th>
              <th>Paciente</th>
              <th>Asunto</th>
              <th>Aviso</th>
              <th>Pago</th>
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((fila) => {
              if (fila.tipo === 'turno') {
                const { turno } = fila;
                const estaPagado = turno.estado === 'Pago';
                return (
                  <tr
                    key={fila.key}
                    className={`fila-ocupada fila-estado-${slugClase(turno.estado)}`}
                  >
                    <td>{turno.profesional || '(sin asignar)'}</td>
                    <td className="celda-horario">
                      {formatearRangoHorario(turno.hora, turno.duracion_minutos)}
                    </td>
                    <td className="celda-paciente">{turno.nombre}</td>
                    <td>
                      {turno.prestacion || '-'}{' '}
                      <span className="duracion-tag">
                        ({turno.duracion_minutos || 30} min)
                      </span>
                    </td>
                    <td>
                      <span className={`badge aviso-${slugClase(turno.aviso)}`}>
                        {turno.aviso}
                      </span>
                    </td>
                    <td>
                      <span
                        className={`badge ${
                          estaPagado ? 'estado-pago' : 'estado-falta-pagar'
                        }`}
                      >
                        {estaPagado
                          ? `Pagó (${formatearMoneda(turno.valor)})`
                          : `No pagó · ${turno.estado}`}
                      </span>
                    </td>
                    <td className="celda-acciones">
                      <button
                        type="button"
                        className="btn-editar btn-sm"
                        onClick={() => abrirEditor(turno)}
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        className="btn-eliminar btn-sm"
                        onClick={() => eliminarTurno(turno.id)}
                      >
                        Eliminar
                      </button>
                    </td>
                  </tr>
                );
              }

              const { slot, ocupadoReal } = fila;

              if (ocupadoReal) {
                return (
                  <tr key={fila.key} className="fila-ocupada">
                    <td>
                      {profesionalTabla === 'TODOS'
                        ? '(sin asignar)'
                        : profesionalTabla}
                    </td>
                    <td className="celda-horario">{slot} hs</td>
                    <td colSpan={5} className="celda-vacia-filtro">
                      Ocupado (no coincide con los filtros activos)
                    </td>
                  </tr>
                );
              }

              return (
                <tr key={fila.key} className="fila-libre">
                  <td className="celda-sin-asignar">
                    {profesionalTabla === 'TODOS'
                      ? '(sin asignar)'
                      : profesionalTabla}
                  </td>
                  <td className="celda-horario">{slot} hs</td>
                  <td colSpan={4} className="celda-libre-texto">
                    <span className="badge badge-libre">Disponible</span>
                  </td>
                  <td className="celda-acciones">
                    <button
                      type="button"
                      className="btn-agendar-slot btn-sm"
                      onClick={() => seleccionarSlotLibre(slot)}
                    >
                      Agendar
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );

  return (
    <div className="app-container">
      <h1>Agendar un nuevo turno</h1>

      <form onSubmit={handleSubmit} className="formulario">
        <div className="campo">
          <label htmlFor="nombre">Paciente (Nombre completo)</label>
          <input
            id="nombre"
            type="text"
            placeholder="Ej: Nicolás Pérez"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            required
          />
        </div>

        <div className="campo">
          <label htmlFor="telefono">Teléfono</label>
          <input
            id="telefono"
            type="text"
            placeholder="Ej: 223 1534-5678"
            value={telefono}
            onChange={(e) => setTelefono(e.target.value)}
            required
          />
        </div>

        <div className="campo">
          <label htmlFor="fecha">Fecha</label>
          <input
            id="fecha"
            type="date"
            value={fecha}
            onChange={(e) => {
              setFecha(e.target.value);
              setFechaTabla(e.target.value);
              if (mensajeError) setMensajeError(null);
            }}
            required
          />
        </div>

        <div className="campo">
          <label htmlFor="horario">Horario de inicio</label>
          <input
            id="horario"
            type="time"
            value={hora}
            onChange={(e) => {
              setHora(e.target.value);
              if (mensajeError) setMensajeError(null);
            }}
            required
          />
        </div>

        <div className="campo">
          <label htmlFor="profesional">Profesional</label>
          <input
            id="profesional"
            type="text"
            list="lista-profesionales"
            placeholder="Ej: Juan Paz"
            value={profesional}
            onChange={(e) => setProfesional(e.target.value)}
            required
          />
          <datalist id="lista-profesionales">
            {profesionalesUnicos.map((prof) => (
              <option key={prof} value={prof} />
            ))}
          </datalist>
        </div>

        <div className="campo">
          <label htmlFor="prestacion">Asunto (motivo de consulta)</label>
          <input
            id="prestacion"
            type="text"
            placeholder="Ej: Limpieza, Consulta, Control"
            value={prestacion}
            onChange={(e) => setPrestacion(e.target.value)}
            required
          />
        </div>

        <div className="campo">
          <label htmlFor="duracion">Duración de la consulta (minutos)</label>
          <select
            id="duracion"
            value={duracionMinutos}
            onChange={(e) => setDuracionMinutos(Number(e.target.value))}
          >
            {DURACIONES_MIN.map((min) => (
              <option key={min} value={min}>
                {min} minutos
              </option>
            ))}
          </select>
        </div>

        <div className="campo">
          <label htmlFor="valor">Valor de la consulta ($)</label>
          <input
            id="valor"
            type="number"
            min="0"
            step="0.01"
            placeholder="0"
            value={valor}
            onChange={(e) => setValor(e.target.value)}
          />
        </div>

        <div className="campo">
          <label htmlFor="pagoProfesional">Pago al profesional ($)</label>
          <input
            id="pagoProfesional"
            type="number"
            min="0"
            step="0.01"
            placeholder="0 (sin pagar aún)"
            value={pagoProfesional}
            onChange={(e) => setPagoProfesional(e.target.value)}
          />
        </div>

        <div className="campo">
          <label htmlFor="medioPago">Medio de pago</label>
          <select
            id="medioPago"
            className={`select-coloreado select-pago-${slugClase(medioPago)}`}
            value={medioPago}
            onChange={(e) => setMedioPago(e.target.value as MedioPago)}
          >
            {MEDIOS_PAGO.map((opcion) => (
              <option key={opcion} value={opcion}>
                {opcion}
              </option>
            ))}
          </select>
        </div>

        <div className="campo">
          <label htmlFor="estado">Estado / Pago</label>
          <select
            id="estado"
            className={`select-coloreado select-estado-${slugClase(estado)}`}
            value={estado}
            onChange={(e) => setEstado(e.target.value as EstadoTurno)}
          >
            {ESTADOS.map((opcion) => (
              <option key={opcion} value={opcion}>
                {opcion}
              </option>
            ))}
          </select>
        </div>

        <div className="campo">
          <label htmlFor="aviso">Aviso</label>
          <select
            id="aviso"
            className={`select-coloreado select-aviso-${slugClase(aviso)}`}
            value={aviso}
            onChange={(e) => setAviso(e.target.value as AvisoAlta)}
          >
            {AVISOS_ALTA.map((opcion) => (
              <option key={opcion} value={opcion}>
                {opcion}
              </option>
            ))}
          </select>
        </div>

        <div className="preview-badges">
          <span className="preview-label">Vista previa:</span>
          <span className={`badge estado-${slugClase(estado)}`}>{estado}</span>
          <span className={`badge pago-${slugClase(medioPago)}`}>{medioPago}</span>
          <span className={`badge aviso-${slugClase(aviso)}`}>{aviso}</span>
          <span className="badge badge-duracion">{duracionMinutos} min</span>
        </div>

        <button type="submit" className="btn_reservar">
          Reservar Turno
        </button>
      </form>

      {!modalAbierto && mensajeError && (
        <div className={claseMensajeError} role="alert">
          {mensajeError}
        </div>
      )}

      {!modalAbierto && mensajeExito && (
        <div className="mensaje-exito" role="status">
          {mensajeExito}
        </div>
      )}

      <div className="seccion-turnos-header">
        <h2>Agenda por Turno ({formatearFecha(fechaTabla)})</h2>
        <span className="contador-turnos">
          {turnosDelDia.length} turno(s) asignado(s)
        </span>
      </div>

      <div className="filtros-panel filtros-panel-4">
        <div className="filtro-campo">
          <label htmlFor="fechaTabla">Fecha de agenda</label>
          <input
            id="fechaTabla"
            type="date"
            value={fechaTabla}
            onChange={(e) => setFechaTabla(e.target.value)}
          />
        </div>

        <div className="filtro-campo">
          <label htmlFor="profesionalTabla">Profesional</label>
          <select
            id="profesionalTabla"
            value={profesionalTabla}
            onChange={(e) => setProfesionalTabla(e.target.value)}
          >
            <option value="TODOS">Todos los profesionales</option>
            {profesionalesUnicos.map((prof) => (
              <option key={prof} value={prof}>
                {prof}
              </option>
            ))}
          </select>
        </div>

        <div className="filtro-campo">
          <label htmlFor="filtroMedioPago">Medio de pago</label>
          <select
            id="filtroMedioPago"
            value={filtroMedioPago}
            onChange={(e) => setFiltroMedioPago(e.target.value)}
          >
            <option value="TODOS">Todos los medios</option>
            {MEDIOS_PAGO.map((opcion) => (
              <option key={opcion} value={opcion}>
                {opcion}
              </option>
            ))}
          </select>
        </div>

        <div className="filtro-campo">
          <label htmlFor="filtroEstado">Estado</label>
          <select
            id="filtroEstado"
            value={filtroEstado}
            onChange={(e) => setFiltroEstado(e.target.value)}
          >
            <option value="TODOS">Todos los estados</option>
            {ESTADOS.map((opcion) => (
              <option key={opcion} value={opcion}>
                {opcion}
              </option>
            ))}
          </select>
        </div>

        <div className="filtro-campo">
          <label htmlFor="filtroAviso">Aviso</label>
          <select
            id="filtroAviso"
            value={filtroAviso}
            onChange={(e) => setFiltroAviso(e.target.value)}
          >
            <option value="TODOS">Todos los avisos</option>
            {AVISOS_TODOS.map((opcion) => (
              <option key={opcion} value={opcion}>
                {opcion}
              </option>
            ))}
          </select>
        </div>

        {hayFiltrosActivos && (
          <div className="filtro-acciones">
            <button
              type="button"
              className="btn-limpiar-filtros"
              onClick={limpiarFiltros}
            >
              Limpiar filtros
            </button>
          </div>
        )}
      </div>

      {renderTablaFranja(
        'Turno Mañana',
        '09:00 a 12:30 (hasta las 13:00)',
        filasManana
      )}

      {renderTablaFranja(
        'Turno Tarde',
        '13:00 a 18:30 (cierre a las 19:00)',
        filasTarde
      )}

      {modalAbierto && turnoEditando && (
        <div className="modal-overlay">
          <div className="modal-content">
            <h3>Editar Turno</h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                editarTurno(turnoEditando.id);
              }}
            >
              <div className="modal-campo">
                <label>Paciente</label>
                <input
                  type="text"
                  value={turnoEditando.nombre}
                  onChange={(e) =>
                    setTurnoEditando({ ...turnoEditando, nombre: e.target.value })
                  }
                  required
                />
              </div>
              <div className="modal-campo">
                <label>Teléfono</label>
                <input
                  type="text"
                  value={turnoEditando.telefono}
                  onChange={(e) =>
                    setTurnoEditando({ ...turnoEditando, telefono: e.target.value })
                  }
                  required
                />
              </div>
              <div className="modal-campo">
                <label>Fecha</label>
                <input
                  type="date"
                  value={turnoEditando.fecha}
                  onChange={(e) => {
                    setTurnoEditando({ ...turnoEditando, fecha: e.target.value });
                    if (mensajeError) setMensajeError(null);
                  }}
                  required
                />
              </div>
              <div className="modal-campo">
                <label>Hora de inicio</label>
                <input
                  type="time"
                  value={turnoEditando.hora}
                  onChange={(e) => {
                    setTurnoEditando({ ...turnoEditando, hora: e.target.value });
                    if (mensajeError) setMensajeError(null);
                  }}
                  required
                />
              </div>
              <div className="modal-campo">
                <label>Duración (minutos)</label>
                <select
                  value={turnoEditando.duracion_minutos || 30}
                  onChange={(e) =>
                    setTurnoEditando({
                      ...turnoEditando,
                      duracion_minutos: Number(e.target.value),
                    })
                  }
                >
                  {DURACIONES_MIN.map((min) => (
                    <option key={min} value={min}>
                      {min} minutos
                    </option>
                  ))}
                </select>
              </div>
              <div className="modal-campo">
                <label>Profesional</label>
                <input
                  type="text"
                  value={turnoEditando.profesional}
                  onChange={(e) =>
                    setTurnoEditando({ ...turnoEditando, profesional: e.target.value })
                  }
                  required
                />
              </div>
              <div className="modal-campo">
                <label>Asunto (prestación)</label>
                <input
                  type="text"
                  value={turnoEditando.prestacion}
                  onChange={(e) =>
                    setTurnoEditando({ ...turnoEditando, prestacion: e.target.value })
                  }
                  required
                />
              </div>
              <div className="modal-campo">
                <label>Valor de la consulta ($)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={turnoEditando.valor}
                  onChange={(e) =>
                    setTurnoEditando({
                      ...turnoEditando,
                      valor: Number(e.target.value),
                    })
                  }
                />
              </div>
              <div className="modal-campo">
                <label>Pago al profesional ($)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={turnoEditando.pago_profesional}
                  onChange={(e) =>
                    setTurnoEditando({
                      ...turnoEditando,
                      pago_profesional: Number(e.target.value),
                    })
                  }
                />
              </div>
              <div className="modal-campo">
                <label>Medio de pago</label>
                <select
                  className={`select-coloreado select-pago-${slugClase(turnoEditando.medio_pago)}`}
                  value={turnoEditando.medio_pago}
                  onChange={(e) =>
                    setTurnoEditando({
                      ...turnoEditando,
                      medio_pago: e.target.value as MedioPago,
                    })
                  }
                >
                  {MEDIOS_PAGO.map((opcion) => (
                    <option key={opcion} value={opcion}>
                      {opcion}
                    </option>
                  ))}
                </select>
              </div>
              <div className="modal-campo">
                <label>Estado</label>
                <select
                  className={`select-coloreado select-estado-${slugClase(turnoEditando.estado)}`}
                  value={turnoEditando.estado}
                  onChange={(e) =>
                    setTurnoEditando({
                      ...turnoEditando,
                      estado: e.target.value as EstadoTurno,
                    })
                  }
                >
                  {ESTADOS.map((opcion) => (
                    <option key={opcion} value={opcion}>
                      {opcion}
                    </option>
                  ))}
                </select>
              </div>
              <div className="modal-campo">
                <label>Aviso</label>
                <select
                  className={`select-coloreado select-aviso-${slugClase(turnoEditando.aviso)}`}
                  value={turnoEditando.aviso}
                  onChange={(e) =>
                    setTurnoEditando({
                      ...turnoEditando,
                      aviso: e.target.value as AvisoTurno,
                    })
                  }
                >
                  {AVISOS_TODOS.map((opcion) => (
                    <option key={opcion} value={opcion}>
                      {opcion}
                    </option>
                  ))}
                </select>
              </div>

              {mensajeError && (
                <div className={claseMensajeError} role="alert">
                  {mensajeError}
                </div>
              )}

              <div className="modal-botones">
                <button
                  type="button"
                  className="btn-cancelar"
                  onClick={() => {
                    setModalAbierto(false);
                    setTurnoEditando(null);
                    setMensajeError(null);
                  }}
                >
                  Cancelar
                </button>
                <button type="submit" className="btn-guardar">
                  Guardar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;