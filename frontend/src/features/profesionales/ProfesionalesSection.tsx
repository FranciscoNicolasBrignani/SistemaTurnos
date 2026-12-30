import React, { useState } from 'react';
import { profesionalesService } from '../../services/profesionalesService';
import type {
  DisponibilidadPorFecha,
  FranjaHoraria,
  Profesional,
  ProfesionalPayload,
} from '../../types';
import { formatearFecha, formatearFranjasDia, obtenerHoyISO } from '../../utils/fechaHora';

interface ProfesionalesSectionProps {
  token: string;
  esAdmin: boolean;
  profesionales: Profesional[];
  onCerrarSesion: () => void;
  onActualizado: () => Promise<void>;
}

interface EditState {
  id: number;
  nombre: string;
  especialidad: string;
  telefono: string;
  disponibilidad: DisponibilidadPorFecha;
  fechaNueva: string;
  desdeNueva: string;
  hastaNueva: string;
}

const DIAS_SEMANA_CORTOS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

const MESES_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

const construirClaveMes = (anio: number, mesIdx: number): string =>
  `${anio}-${String(mesIdx + 1).padStart(2, '0')}`;

const construirFechaISO = (anio: number, mesIdx: number, dia: number): string =>
  `${anio}-${String(mesIdx + 1).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;

const obtenerMesInicial = (
  disponibilidad: DisponibilidadPorFecha
): { anio: number; mesIdx: number } => {
  const fechas = Object.keys(disponibilidad || {}).sort();
  const base = fechas[0] || obtenerHoyISO();
  const [anioStr, mesStr] = base.split('-');
  const anio = Number(anioStr);
  const mesIdx = Number(mesStr) - 1;
  if (Number.isFinite(anio) && Number.isFinite(mesIdx) && mesIdx >= 0 && mesIdx < 12) {
    return { anio, mesIdx };
  }
  const hoy = new Date();
  return { anio: hoy.getFullYear(), mesIdx: hoy.getMonth() };
};

const clonarDisponibilidad = (
  origen: DisponibilidadPorFecha | undefined
): DisponibilidadPorFecha => {
  const copia: DisponibilidadPorFecha = {};
  if (!origen) return copia;
  for (const [fecha, franjas] of Object.entries(origen)) {
    copia[fecha] = (franjas || []).map((f) => ({ desde: f.desde, hasta: f.hasta }));
  }
  return copia;
};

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

  // Calendario desplegable por profesional
  const [calendarioAbiertoId, setCalendarioAbiertoId] = useState<number | null>(null);
  const [mesPorProfesional, setMesPorProfesional] = useState<
    Record<number, { anio: number; mesIdx: number }>
  >({});
  const [diaSeleccionado, setDiaSeleccionado] = useState<string | null>(null);

  // Modal de edición
  const [editando, setEditando] = useState<EditState | null>(null);

  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const toggleCalendario = (prof: Profesional) => {
    setDiaSeleccionado(null);
    if (calendarioAbiertoId === prof.id) {
      setCalendarioAbiertoId(null);
      return;
    }
    setCalendarioAbiertoId(prof.id);
    setMesPorProfesional((prev) => {
      if (prev[prof.id]) return prev;
      return {
        ...prev,
        [prof.id]: obtenerMesInicial(prof.disponibilidad_por_fecha || {}),
      };
    });
  };

  const cambiarMes = (prof: Profesional, delta: number) => {
    setDiaSeleccionado(null);
    setMesPorProfesional((prev) => {
      const actual = prev[prof.id] ?? obtenerMesInicial(prof.disponibilidad_por_fecha || {});
      const fecha = new Date(actual.anio, actual.mesIdx + delta, 1);
      return {
        ...prev,
        [prof.id]: { anio: fecha.getFullYear(), mesIdx: fecha.getMonth() },
      };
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

  const abrirEdicion = (prof: Profesional) => {
    setError(null);
    setAviso(null);
    setEditando({
      id: prof.id,
      nombre: prof.nombre,
      especialidad: prof.especialidad || '',
      telefono: prof.telefono || '',
      disponibilidad: clonarDisponibilidad(prof.disponibilidad_por_fecha),
      fechaNueva: hoy,
      desdeNueva: '09:00',
      hastaNueva: '13:00',
    });
  };

  const agregarFranjaEdicion = () => {
    if (!editando) return;
    setError(null);
    if (
      !editando.fechaNueva ||
      !editando.desdeNueva ||
      !editando.hastaNueva ||
      editando.hastaNueva <= editando.desdeNueva
    ) {
      setError('Revisá la fecha y el rango horario en edición (hasta debe ser mayor a desde).');
      return;
    }
    const nuevaFranja: FranjaHoraria = {
      desde: editando.desdeNueva,
      hasta: editando.hastaNueva,
    };
    setEditando((prev) => {
      if (!prev) return prev;
      const actual = prev.disponibilidad[prev.fechaNueva] ?? [];
      return {
        ...prev,
        disponibilidad: {
          ...prev.disponibilidad,
          [prev.fechaNueva]: [...actual, nuevaFranja],
        },
      };
    });
  };

  const quitarFranjaEdicion = (fecha: string, idx: number) => {
    setEditando((prev) => {
      if (!prev) return prev;
      const actual = prev.disponibilidad[fecha] ?? [];
      const restantes = actual.filter((_, i) => i !== idx);
      const nextDisp = { ...prev.disponibilidad };
      if (restantes.length === 0) delete nextDisp[fecha];
      else nextDisp[fecha] = restantes;
      return { ...prev, disponibilidad: nextDisp };
    });
  };

  const quitarFechaEdicion = (fecha: string) => {
    setEditando((prev) => {
      if (!prev) return prev;
      const nextDisp = { ...prev.disponibilidad };
      delete nextDisp[fecha];
      return { ...prev, disponibilidad: nextDisp };
    });
  };

  const handleGuardarEdicion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!esAdmin || !editando || guardando) return;
    setError(null);
    setAviso(null);

    if (!editando.nombre.trim()) {
      setError('El nombre del profesional es obligatorio.');
      return;
    }

    setGuardando(true);
    try {
      const payload: ProfesionalPayload = {
        nombre: editando.nombre.trim(),
        especialidad: editando.especialidad.trim() || 'Odontología general',
        telefono: editando.telefono.trim(),
        disponibilidad_por_fecha: editando.disponibilidad,
        dias_trabajo: Object.keys(editando.disponibilidad).sort(),
      };
      await profesionalesService.actualizar(editando.id, payload, token, onCerrarSesion);
      await onActualizado();
      setEditando(null);
      setAviso('Profesional actualizado.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar el profesional.');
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
      if (calendarioAbiertoId === id) {
        setCalendarioAbiertoId(null);
        setDiaSeleccionado(null);
      }
      if (editando?.id === id) setEditando(null);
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
            <label>
              Disponibilidad por fecha (opcional; si no cargás, queda 09:00–19:00 hoy)
            </label>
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

          {error && (
            <div className="mensaje-error" role="alert">
              {error}
            </div>
          )}
          {aviso && (
            <div className="mensaje-exito" role="status">
              {aviso}
            </div>
          )}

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
                const disp = p.disponibilidad_por_fecha || {};
                const fechas = Object.keys(disp).sort();
                const abierto = calendarioAbiertoId === p.id;
                const { anio, mesIdx } =
                  mesPorProfesional[p.id] ?? obtenerMesInicial(disp);
                const primerDiaSemana = (new Date(anio, mesIdx, 1).getDay() + 6) % 7;
                const diasEnMes = new Date(anio, mesIdx + 1, 0).getDate();
                const celdas: Array<{ iso: string; dia: number } | null> = [
                  ...Array.from({ length: primerDiaSemana }, () => null),
                  ...Array.from({ length: diasEnMes }, (_, i) => ({
                    dia: i + 1,
                    iso: construirFechaISO(anio, mesIdx, i + 1),
                  })),
                ];

                return (
                  <React.Fragment key={p.id}>
                    <tr>
                      <td>
                        <strong>{p.nombre}</strong>
                      </td>
                      <td>{p.especialidad || '-'}</td>
                      <td>{p.telefono || '-'}</td>
                      <td className="duracion-tag">
                        {fechas.length === 0 ? (
                          'Sin fechas específicas'
                        ) : (
                          <button
                            type="button"
                            className="btn-sm btn-secundario"
                            aria-expanded={abierto}
                            onClick={() => toggleCalendario(p)}
                          >
                            {abierto
                              ? 'Ocultar calendario'
                              : `Calendario (${fechas.length})`}
                          </button>
                        )}
                      </td>
                      {esAdmin && (
                        <td className="celda-acciones">
                          <div className="celda-acciones-inner">
                            <button
                              type="button"
                              className="btn-sm btn-editar"
                              disabled={guardando}
                              onClick={() => abrirEdicion(p)}
                            >
                              Editar
                            </button>
                            <button
                              type="button"
                              className="btn-sm btn-eliminar"
                              disabled={guardando}
                              onClick={() => void handleEliminar(p.id)}
                            >
                              Borrar
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>

                    {abierto && (
                      <tr className="fila-calendario-prof">
                        <td colSpan={esAdmin ? 5 : 4}>
                          <div className="calendario-prof-panel">
                            <div className="calendario-prof-header">
                              <button
                                type="button"
                                className="btn-sm btn-secundario"
                                onClick={() => cambiarMes(p, -1)}
                              >
                                ‹ Mes anterior
                              </button>
                              <strong>
                                {MESES_ES[mesIdx]} {anio} · {p.nombre}
                              </strong>
                              <button
                                type="button"
                                className="btn-sm btn-secundario"
                                onClick={() => cambiarMes(p, 1)}
                              >
                                Mes siguiente ›
                              </button>
                            </div>

                            <div className="calendario-prof-leyenda">
                              <span className="cal-chip cal-chip-verde">Disponible</span>
                              <span className="cal-chip cal-chip-gris">No disponible</span>
                            </div>

                            <div className="calendario-prof-grid">
                              {DIAS_SEMANA_CORTOS.map((d) => (
                                <div key={d} className="calendario-prof-dia-semana">
                                  {d}
                                </div>
                              ))}

                              {celdas.map((celda, idx) => {
                                if (!celda) {
                                  return (
                                    <div
                                      key={`vacio-${construirClaveMes(anio, mesIdx)}-${idx}`}
                                      className="calendario-prof-celda vacia"
                                    />
                                  );
                                }
                                const franjas = disp[celda.iso] ?? [];
                                const disponible = franjas.length > 0;
                                const seleccionado = diaSeleccionado === celda.iso;

                                return (
                                  <button
                                    key={celda.iso}
                                    type="button"
                                    className={`calendario-prof-celda ${
                                      disponible ? 'disponible' : 'no-disponible'
                                    } ${seleccionado ? 'seleccionada' : ''}`}
                                    onClick={() => setDiaSeleccionado(celda.iso)}
                                    title={
                                      disponible
                                        ? `${formatearFecha(celda.iso)}: ${formatearFranjasDia(franjas)}`
                                        : `${formatearFecha(celda.iso)}: Sin disponibilidad`
                                    }
                                  >
                                    <span className="cal-dia-num">{celda.dia}</span>
                                    <span className="cal-dia-horario">
                                      {disponible
                                        ? formatearFranjasDia(franjas)
                                        : 'No disp.'}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>

                            {diaSeleccionado && (
                              <div className="calendario-prof-detalle">
                                <strong>{formatearFecha(diaSeleccionado)}:</strong>{' '}
                                {(disp[diaSeleccionado] ?? []).length > 0
                                  ? formatearFranjasDia(disp[diaSeleccionado])
                                  : 'Sin disponibilidad cargada (gris)'}
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {editando && (
        <div className="modal-backdrop" onClick={() => !guardando && setEditando(null)}>
          <form
            className="modal-contenido"
            onSubmit={(e) => void handleGuardarEdicion(e)}
            onClick={(e) => e.stopPropagation()}
          >
            <h3>Editar profesional</h3>

            <div className="modal-campo">
              <label htmlFor="editProfNombre">Nombre y apellido</label>
              <input
                id="editProfNombre"
                value={editando.nombre}
                onChange={(e) => setEditando({ ...editando, nombre: e.target.value })}
                required
              />
            </div>

            <div className="modal-campo">
              <label htmlFor="editProfEsp">Especialidad</label>
              <input
                id="editProfEsp"
                value={editando.especialidad}
                onChange={(e) => setEditando({ ...editando, especialidad: e.target.value })}
              />
            </div>

            <div className="modal-campo campo-observaciones">
              <label htmlFor="editProfTel">Teléfono</label>
              <input
                id="editProfTel"
                value={editando.telefono}
                onChange={(e) => setEditando({ ...editando, telefono: e.target.value })}
              />
            </div>

            <div className="modal-campo campo-observaciones">
              <label>Agregar franja horaria por fecha</label>
              <div className="prof-acciones-form">
                <input
                  type="date"
                  value={editando.fechaNueva}
                  onChange={(e) =>
                    setEditando({ ...editando, fechaNueva: e.target.value })
                  }
                />
                <input
                  type="time"
                  value={editando.desdeNueva}
                  onChange={(e) =>
                    setEditando({ ...editando, desdeNueva: e.target.value })
                  }
                />
                <input
                  type="time"
                  value={editando.hastaNueva}
                  onChange={(e) =>
                    setEditando({ ...editando, hastaNueva: e.target.value })
                  }
                />
                <button
                  type="button"
                  className="btn-sm btn-secundario"
                  onClick={agregarFranjaEdicion}
                >
                  Agregar
                </button>
              </div>
            </div>

            <div className="modal-campo campo-observaciones">
              <label>Fechas y franjas configuradas</label>
              {Object.keys(editando.disponibilidad).length === 0 ? (
                <p className="texto-sin-franjas">Sin fechas cargadas.</p>
              ) : (
                <div className="lista-franjas-dia">
                  {Object.keys(editando.disponibilidad)
                    .sort()
                    .map((fecha) => (
                      <div key={fecha} className="fila-franja-item">
                        <strong className="franja-etiqueta">{formatearFecha(fecha)}</strong>
                        {(editando.disponibilidad[fecha] || []).map((franja, idx) => (
                          <button
                            key={`${fecha}-${idx}`}
                            type="button"
                            className="btn-sm btn-secundario"
                            onClick={() => quitarFranjaEdicion(fecha, idx)}
                            title="Quitar esta franja"
                          >
                            {franja.desde} a {franja.hasta} ×
                          </button>
                        ))}
                        <button
                          type="button"
                          className="btn-sm btn-eliminar"
                          onClick={() => quitarFechaEdicion(fecha)}
                        >
                          Quitar día
                        </button>
                      </div>
                    ))}
                </div>
              )}
            </div>

            {error && (
              <div className="mensaje-error" role="alert">
                {error}
              </div>
            )}

            <div className="modal-botones">
              <button
                type="button"
                className="btn-cancelar"
                disabled={guardando}
                onClick={() => setEditando(null)}
              >
                Cancelar
              </button>
              <button type="submit" className="btn-guardar" disabled={guardando}>
                {guardando ? 'Guardando...' : 'Guardar cambios'}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
};
