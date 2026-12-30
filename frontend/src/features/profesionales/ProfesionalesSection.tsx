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

const obtenerMesInicial = (disponibilidad: DisponibilidadPorFecha): { anio: number; mesIdx: number } => {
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
  const [mesPorProfesional, setMesPorProfesional] = useState<Record<number, { anio: number; mesIdx: number }>>({});
  const [diaSeleccionado, setDiaSeleccionado] = useState<string | null>(null);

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
                      <td><strong>{p.nombre}</strong></td>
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
                            {abierto ? 'Ocultar calendario' : `Calendario (${fechas.length})`}
                          </button>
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
                                      {disponible ? formatearFranjasDia(franjas) : 'No disp.'}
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
    </section>
  );
};
