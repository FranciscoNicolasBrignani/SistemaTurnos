import { useEffect, useState } from 'react';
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
  profesional: string;
  prestacion: string;
  valor: number;
  pago_profesional: number;
  medio_pago: MedioPago;
  estado: EstadoTurno;
  aviso: AvisoTurno;
}

const slugClase = (texto: string): string =>
  texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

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

const validarFechaYHora = (fechaStr: string, horaStr: string): string | null => {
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

  return null;
};

function App() {
  const [turnos, setTurnos] = useState<Turno[]>([]);
  const [nombre, setNombre] = useState('');
  const [telefono, setTelefono] = useState('');
  const [profesional, setProfesional] = useState('');
  const [prestacion, setPrestacion] = useState('');
  const [valor, setValor] = useState<string>('');
  const [pagoProfesional, setPagoProfesional] = useState<string>('');
  const [medioPago, setMedioPago] = useState<MedioPago>('Efectivo');
  const [estado, setEstado] = useState<EstadoTurno>('Falta pagar');
  const [aviso, setAviso] = useState<AvisoAlta>('Por confirmar');
  const [fecha, setFecha] = useState('');
  const [hora, setHora] = useState('');

  // Estados de filtro para seguimiento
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
      setTurnos(data);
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

    const errorValidacion = validarFechaYHora(turnoEditando.fecha, turnoEditando.hora);
    if (errorValidacion) {
      setMensajeError(errorValidacion);
      return;
    }

    const turnoActualizado = {
      nombre: turnoEditando.nombre,
      telefono: turnoEditando.telefono,
      fecha: turnoEditando.fecha,
      hora: turnoEditando.hora,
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
    setTurnoEditando({ ...turno });
    setModalAbierto(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMensajeError(null);
    setMensajeExito(null);

    const errorValidacion = validarFechaYHora(fecha, hora);
    if (errorValidacion) {
      setMensajeError(errorValidacion);
      return;
    }

    const nuevoTurno = {
      nombre,
      telefono,
      fecha,
      hora,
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
        setNombre('');
        setTelefono('');
        setFecha('');
        setHora('');
        setProfesional('');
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
    setFiltroMedioPago('TODOS');
    setFiltroEstado('TODOS');
    setFiltroAviso('TODOS');
  };

  const hayFiltrosActivos =
    filtroMedioPago !== 'TODOS' || filtroEstado !== 'TODOS' || filtroAviso !== 'TODOS';

  const turnosFiltrados = Array.isArray(turnos)
    ? turnos.filter((t) => {
        const coincideMedio =
          filtroMedioPago === 'TODOS' || t.medio_pago === filtroMedioPago;
        const coincideEstado =
          filtroEstado === 'TODOS' || t.estado === filtroEstado;
        const coincideAviso = filtroAviso === 'TODOS' || t.aviso === filtroAviso;
        return coincideMedio && coincideEstado && coincideAviso;
      })
    : [];

  const claseMensajeError = `mensaje-error ${
    mensajeError?.includes('ya pasó') ? 'mensaje-fecha-pasada' : ''
  }`;

  return (
    <div className="app-container">
      <h1>Agendar un nuevo turno</h1>

      <form onSubmit={handleSubmit} className="formulario">
        <div className="campo">
          <label htmlFor="nombre">Nombre completo</label>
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
              if (mensajeError) setMensajeError(null);
            }}
            required
          />
        </div>

        <div className="campo">
          <label htmlFor="horario">Horario</label>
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
            placeholder="Ej: Juan Paz"
            value={profesional}
            onChange={(e) => setProfesional(e.target.value)}
            required
          />
        </div>

        <div className="campo">
          <label htmlFor="prestacion">Prestación (tipo de consulta)</label>
          <input
            id="prestacion"
            type="text"
            placeholder="Ej: Consulta general, Limpieza, Control"
            value={prestacion}
            onChange={(e) => setPrestacion(e.target.value)}
            required
          />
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
          <label htmlFor="estado">Estado</label>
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
        <h2>Turnos Agendados</h2>
        <span className="contador-turnos">
          Mostrando {turnosFiltrados.length} de {turnos.length}
        </span>
      </div>

      {/* Filtros de seguimiento */}
      <div className="filtros-panel">
        <div className="filtro-campo">
          <label htmlFor="filtroMedioPago">Medio de pago</label>
          <select
            id="filtroMedioPago"
            value={filtroMedioPago}
            onChange={(e) => setFiltroMedioPago(e.target.value)}
          >
            <option value="TODOS">Todos los medios de pago</option>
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

      <ul className="lista-turnos">
        {turnosFiltrados.length === 0 ? (
          <li className="sin-resultados">
            No hay turnos que coincidan con los filtros seleccionados.
          </li>
        ) : (
          turnosFiltrados.map((t) => (
            <li
              key={t.id}
              className={`turno-card card-estado-${slugClase(t.estado)}`}
            >
              <div className="turno-info">
                <div className="turno-encabezado">
                  <span className="turno-nombre">{t.nombre}</span>
                  <div className="turno-badges">
                    <span className={`badge estado-${slugClase(t.estado)}`}>
                      {t.estado}
                    </span>
                    <span className={`badge pago-${slugClase(t.medio_pago)}`}>
                      {t.medio_pago}
                    </span>
                    <span className={`badge aviso-${slugClase(t.aviso)}`}>
                      {t.aviso}
                    </span>
                  </div>
                </div>
                <span className="turno-detalle">
                  Tel: {t.telefono} · {formatearFecha(t.fecha)} a las {t.hora} hs · Prof:{' '}
                  {t.profesional}
                </span>
                <span className="turno-detalle">
                  Prestación: {t.prestacion || '-'} · Valor: {formatearMoneda(t.valor)}
                </span>
                <span className="turno-detalle">
                  Pago prof:{' '}
                  {t.pago_profesional > 0
                    ? `Pagado (${formatearMoneda(t.pago_profesional)})`
                    : 'Pendiente ($0)'}
                </span>
              </div>
              <div className="turno-acciones">
                <button className="btn-editar" onClick={() => abrirEditor(t)}>
                  Editar
                </button>
                <button className="btn-eliminar" onClick={() => eliminarTurno(t.id)}>
                  Eliminar
                </button>
              </div>
            </li>
          ))
        )}
      </ul>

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
                <label>Nombre</label>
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
                <label>Hora</label>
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
                <label>Prestación</label>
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

              <div className="preview-badges">
                <span className="preview-label">Vista previa:</span>
                <span className={`badge estado-${slugClase(turnoEditando.estado)}`}>
                  {turnoEditando.estado}
                </span>
                <span className={`badge pago-${slugClase(turnoEditando.medio_pago)}`}>
                  {turnoEditando.medio_pago}
                </span>
                <span className={`badge aviso-${slugClase(turnoEditando.aviso)}`}>
                  {turnoEditando.aviso}
                </span>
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