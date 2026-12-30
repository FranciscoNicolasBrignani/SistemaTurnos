import React, { useState } from 'react';
import { profesionalesService } from '../../services/profesionalesService';
import type { DisponibilidadPorFecha, Profesional, ProfesionalPayload } from '../../types';
import { formatearFecha, formatearFranjasDia, obtenerHoyISO } from '../../utils/fechaHora';

interface ProfesionalesSectionProps {
  token: string;
  esAdmin: boolean;
  profesionales: Profesional[];
  onCerrarSesion: () => void;
  onActualizado: () => Promise<void>;
}

export const ProfesionalesSection: React.FC<ProfesionalesSectionProps> = ({
  token,
  esAdmin,
  profesionales,
  onCerrarSesion,
  onActualizado,
}) => {
  const hoy = obtenerHoyISO();
  const [nombre, setNombre] = useState('');
  const [especialidad, setEspecialidad] = useState('');
  const [telefono, setTelefono] = useState('');
  const [fechaDisp, setFechaDisp] = useState(hoy);
  const [desde, setDesde] = useState('09:00');
  const [hasta, setHasta] = useState('13:00');
  const [dispDraft, setDispDraft] = useState<DisponibilidadPorFecha>({});
  const [expandidos, setExpandidos] = useState<Set<number>>(() => new Set());
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const toggleDisponibilidad = (id: number) => {
    setExpandidos((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const agregarFranjaFecha = () => {
    setError(null);
    if (!fechaDisp || !desde || !hasta || hasta <= desde) {
      setError('Revisá la fecha y el rango horario (hasta debe ser mayor a desde).');
      return;
    }
    setDispDraft((prev) => {
      const actual = prev[fechaDisp] ?? [];
      return {
        ...prev,
        [fechaDisp]: [...actual, { desde, hasta }],
      };
    });
  };

  const quitarFechaDisp = (fecha: string) => {
    setDispDraft((prev) => {
      const next = { ...prev };
      delete next[fecha];
      return next;
    });
  };

  const handleCrear = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!esAdmin || guardando) return;
    setError(null);
    setAviso(null);

    if (!nombre.trim()) {
      setError('Ingresá el nombre del profesional.');
      return;
    }

    const disponibilidadFinal: DisponibilidadPorFecha =
      Object.keys(dispDraft).length > 0
        ? dispDraft
        : { [hoy]: [{ desde: '09:00', hasta: '19:00' }] };

    setGuardando(true);
    try {
      const payload: ProfesionalPayload = {
        nombre: nombre.trim(),
        especialidad: especialidad.trim() || 'Odontología general',
        telefono: telefono.trim(),
        disponibilidad_por_fecha: disponibilidadFinal,
        dias_trabajo: Object.keys(disponibilidadFinal),
      };
      await profesionalesService.crear(payload, token, onCerrarSesion);
      await onActualizado();
      setNombre('');
      setEspecialidad('');
      setTelefono('');
      setDispDraft({});
      setAviso('Profesional agregado.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo crear el profesional.');
    } finally {
      setGuardando(false);
    }
  };

  const handleEliminar = async (id: number) => {
    if (!esAdmin || guardando) return;
    setError(null);
    setGuardando(true);
    try {
      await profesionalesService.eliminar(id, token, onCerrarSesion);
      setExpandidos((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      await onActualizado();
      setAviso('Profesional eliminado.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo eliminar el profesional.');
    } finally {
      setGuardando(false);
    }
  };

  return (
    <section className="seccion-profesionales no-print">
      <div className="seccion-turnos-header">
        <h2>Profesionales ({profesionales.length})</h2>
      </div>

      {esAdmin && (
        <form onSubmit={(e) => void handleCrear(e)} className="formulario">
          <div className="campo">
            <label htmlFor="profNombre">Nombre y apellido</label>
            <input
              id="profNombre"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              placeholder="Ej: Dra. Sofía Ruiz"
              required
            />
          </div>
          <div className="campo">
            <label htmlFor="profEsp">Especialidad</label>
            <input
              id="profEsp"
              value={especialidad}
              onChange={(e) => setEspecialidad(e.target.value)}
              placeholder="Ej: Endodoncia, Ortodoncia"
            />
          </div>
          <div className="campo">
            <label htmlFor="profTel">Teléfono</label>
            <input
              id="profTel"
              value={telefono}
              onChange={(e) => setTelefono(e.target.value)}
              placeholder="Opcional"
            />
          </div>

          <div className="campo campo-observaciones">
            <label>Disponibilidad por fecha (opcional; si no cargás, queda 09:00–19:00 hoy)</label>
            <div className="prof-acciones-form">
              <input
                type="date"
                value={fechaDisp}
                onChange={(e) => setFechaDisp(e.target.value)}
              />
              <input
                type="time"
                value={desde}
                onChange={(e) => setDesde(e.target.value)}
              />
              <input
                type="time"
                value={hasta}
                onChange={(e) => setHasta(e.target.value)}
              />
              <button
                type="button"
                className="btn-sm btn-secundario"
                onClick={agregarFranjaFecha}
              >
                Agregar franja
              </button>
            </div>

            {Object.keys(dispDraft).length > 0 && (
              <div className="preview-badges">
                {Object.entries(dispDraft).map(([fecha, franjas]) => (
                  <button
                    key={fecha}
                    type="button"
                    className="btn-sm btn-eliminar"
                    onClick={() => quitarFechaDisp(fecha)}
                  >
                    {formatearFecha(fecha)}: {formatearFranjasDia(franjas)} ×
                  </button>
                ))}
              </div>
            )}
          </div>

          {error && <div className="mensaje-error" role="alert">{error}</div>}
          {aviso && <div className="mensaje-exito" role="status">{aviso}</div>}

          <button type="submit" className="btn_reservar" disabled={guardando}>
            {guardando ? 'Guardando...' : 'Crear profesional'}
          </button>
        </form>
      )}

      <div className="tabla-wrapper">
        <table className="tabla-turnos">
          <thead>
            <tr>
              <th>Profesional</th>
              <th>Especialidad</th>
              <th>Teléfono</th>
              <th>Disponibilidad cargada</th>
              {esAdmin && <th>Acciones</th>}
            </tr>
          </thead>
          <tbody>
            {profesionales.length === 0 ? (
              <tr>
                <td colSpan={esAdmin ? 5 : 4} className="celda-vacia-filtro">
                  No hay profesionales registrados.
                </td>
              </tr>
            ) : (
              profesionales.map((p) => {
                const fechas = Object.keys(p.disponibilidad_por_fecha || {}).sort();
                const estaExpandido = expandidos.has(p.id);
                return (
                  <tr key={p.id}>
                    <td><strong>{p.nombre}</strong></td>
                    <td>{p.especialidad || '-'}</td>
                    <td>{p.telefono || '-'}</td>
                    <td className="duracion-tag">
                      {fechas.length === 0 ? (
                        'Sin fechas específicas'
                      ) : (
                        <>
                          <button
                            type="button"
                            className="btn-sm btn-secundario"
                            aria-expanded={estaExpandido}
                            onClick={() => toggleDisponibilidad(p.id)}
                          >
                            {estaExpandido ? 'Ocultar' : `Ver (${fechas.length})`}
                          </button>

                          {estaExpandido && (
                            <div style={{ marginTop: '0.4rem' }}>
                              {fechas.map((f) => (
                                <div key={f}>
                                  {formatearFecha(f)}: {formatearFranjasDia(p.disponibilidad_por_fecha[f])}
                                </div>
                              ))}
                            </div>
                          )}
                        </>
                      )}
                    </td>
                    {esAdmin && (
                      <td className="celda-acciones">
                        <button
                          type="button"
                          className="btn-sm btn-eliminar"
                          disabled={guardando}
                          onClick={() => void handleEliminar(p.id)}
                        >
                          Borrar
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
};
