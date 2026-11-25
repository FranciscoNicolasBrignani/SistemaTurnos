import { useEffect, useState } from 'react';
import './styles.css';

interface Turno {
  id: number;
  nombre: string;
  telefono: string;
  fecha: string;
  hora: string;
}

const formatearFecha = (fechaISO: string): string => {
  if (!fechaISO) return '';
  const partes = fechaISO.split('-');
  if (partes.length !== 3) return fechaISO;
  const [anio, mes, dia] = partes;
  return `${dia}/${mes}/${anio}`;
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
  const [fecha, setFecha] = useState('');
  const [hora, setHora] = useState('');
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

    const nuevoTurno = { nombre, telefono, fecha, hora };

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

        <button type="submit" className="btn_reservar">Reservar Turno</button>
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

      <h2>Turnos Agendados</h2>
      <ul className="lista-turnos">
        {Array.isArray(turnos) && turnos.map((t) => (
          <li key={t.id} className="turno-card">
            <div className="turno-info">
              <span className="turno-nombre">{t.nombre}</span>
              <span className="turno-detalle">
                Tel: {t.telefono} · {formatearFecha(t.fecha)} a las {t.hora} hs
              </span>
            </div>
            <div className="turno-acciones">
              <button className="btn-editar" onClick={() => abrirEditor(t)}>Editar</button>
              <button className="btn-eliminar" onClick={() => eliminarTurno(t.id)}>Eliminar</button>
            </div>
          </li>
        ))}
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
                  onChange={(e) => setTurnoEditando({ ...turnoEditando, nombre: e.target.value })}
                  required
                />
              </div>
              <div className="modal-campo">
                <label>Teléfono</label>
                <input
                  type="text"
                  value={turnoEditando.telefono}
                  onChange={(e) => setTurnoEditando({ ...turnoEditando, telefono: e.target.value })}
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
                <button type="submit" className="btn-guardar">Guardar</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;