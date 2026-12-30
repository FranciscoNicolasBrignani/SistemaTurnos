import React, { useMemo } from 'react';
import {
  AVISOS_TODOS,
  ESTADOS,
  MEDIOS_PAGO,
  SLOTS_MANANA,
  SLOTS_TARDE,
} from '../../constants/agenda';
import type {
  AvisoTurno,
  EstadoTurno,
  FilaFranja,
  MedioPago,
  Turno,
} from '../../types';
import {
  formatearDuracion,
  formatearFecha,
  formatearRangoHorario,
  horaAMinutos,
} from '../../utils/fechaHora';
import { formatearMoneda, slugClase } from '../../utils/formato';

interface AgendaFranjaTableProps {
  franja: 'manana' | 'tarde';
  fecha: string;
  turnos: Turno[];
  esAdmin: boolean;
  soloOcupados?: boolean;
  onAgendarSlot: (hora: string) => void;
  onVerDetalle: (turno: Turno) => void;
  onAbrirFicha: (turno: Turno) => void;
  onEditarTurno: (turno: Turno) => void;
  onEliminarTurno: (turno: Turno) => void;
  onCambioRapido: (
    turno: Turno,
    patch: Partial<Pick<Turno, 'estado' | 'medio_pago' | 'aviso'>>
  ) => void;
}

export const AgendaFranjaTable: React.FC<AgendaFranjaTableProps> = ({
  franja,
  fecha,
  turnos,
  esAdmin,
  soloOcupados = false,
  onAgendarSlot,
  onVerDetalle,
  onAbrirFicha,
  onEditarTurno,
  onEliminarTurno,
  onCambioRapido,
}) => {
  const esManana = franja === 'manana';
  const titulo = esManana ? 'Turno Mañana' : 'Turno Tarde';
  const subtitulo = esManana
    ? '09:00 a 13:00 hs · Slots base cada 30 min'
    : '13:00 a 19:00 hs · Slots base cada 30 min';

  const filas = useMemo<FilaFranja[]>(() => {
    const baseSlots = esManana ? SLOTS_MANANA : SLOTS_TARDE;
    const minCorte = esManana ? 13 * 60 : 19 * 60;
    const minInicio = esManana ? 9 * 60 : 13 * 60;

    const turnosFranja = turnos.filter((t) => {
      const m = horaAMinutos(t.hora);
      return m >= minInicio && m < minCorte;
    });

    const resultado: FilaFranja[] = turnosFranja.map((t) => ({
      tipo: 'turno',
      key: `turno-${t.id}`,
      ordenMin: horaAMinutos(t.hora),
      turno: t,
    }));

    if (!soloOcupados) {
      for (const slot of baseSlots) {
        const slotMin = horaAMinutos(slot);
        const ocupado = turnosFranja.some((t) => {
          const inicio = horaAMinutos(t.hora);
          const fin = inicio + (t.duracion_minutos || 30);
          return slotMin >= inicio && slotMin < fin;
        });

        resultado.push({
          tipo: 'slot',
          key: `slot-${slot}`,
          ordenMin: slotMin,
          slot,
          ocupadoReal: ocupado,
        });
      }
    }

    return resultado.sort((a, b) => {
      if (a.ordenMin !== b.ordenMin) return a.ordenMin - b.ordenMin;
      return a.tipo === 'turno' ? -1 : 1;
    });
  }, [esManana, soloOcupados, turnos]);

  return (
    <section className="franja-bloque">
      <div className="franja-header">
        <h2>
          {titulo} — {formatearFecha(fecha)}
        </h2>
        <span className="franja-subtitulo">{subtitulo}</span>
      </div>

      <div className="tabla-wrapper">
        <table className="tabla-turnos">
          <thead>
            <tr>
              <th>Horario</th>
              <th>Paciente</th>
              <th>Profesional</th>
              <th>Prestación</th>
              <th>Valor</th>
              {esAdmin && <th>Pago prof.</th>}
              <th>Estado</th>
              <th>Medio pago</th>
              <th>Aviso</th>
              {esAdmin && <th>Auditoría</th>}
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            {filas.length === 0 ? (
              <tr>
                <td colSpan={esAdmin ? 11 : 9} className="celda-vacia-filtro">
                  No hay turnos ni slots para mostrar en esta franja.
                </td>
              </tr>
            ) : (
              filas.map((fila) => {
                if (fila.tipo === 'slot') {
                  return (
                    <tr key={fila.key} className="fila-libre">
                      <td className="celda-horario">{fila.slot} hs</td>
                      <td colSpan={esAdmin ? 9 : 7} className="celda-libre-texto">
                        {fila.ocupadoReal ? (
                          <span className="celda-vacia-filtro">
                            Intervalo cubierto por consulta en curso
                          </span>
                        ) : (
                          <>
                            <span className="badge badge-libre">Disponible</span>{' '}
                            Slot libre
                          </>
                        )}
                      </td>
                      <td className="celda-acciones">
                        <div className="celda-acciones-inner">
                          <button
                            type="button"
                            className="btn-sm btn-agendar-slot"
                            onClick={() => onAgendarSlot(fila.slot)}
                          >
                            Agendar
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                }

                const { turno } = fila;
                return (
                  <tr key={fila.key} className="fila-ocupada">
                    <td className="celda-horario">
                      <div>{formatearRangoHorario(turno.hora, turno.duracion_minutos)}</div>
                      <span className="duracion-tag">
                        {formatearDuracion(turno.duracion_minutos)}
                      </span>
                    </td>
                    <td className="celda-paciente">
                      <div>{turno.nombre}</div>
                      {turno.tiene_obra_social && turno.obra_social && (
                        <span className="turno-obra-social">
                          {turno.obra_social}
                          {turno.plan ? ` · ${turno.plan}` : ''}
                        </span>
                      )}
                    </td>
                    <td>{turno.profesional || <span className="celda-sin-asignar">Sin asignar</span>}</td>
                    <td>{turno.prestacion}</td>
                    <td>{formatearMoneda(turno.valor)}</td>
                    {esAdmin && <td>{formatearMoneda(turno.pago_profesional)}</td>}
                    <td>
                      <select
                        aria-label={`Estado de ${turno.nombre}`}
                        className={`select-estado-${slugClase(turno.estado)}`}
                        value={turno.estado}
                        onChange={(e) =>
                          onCambioRapido(turno, {
                            estado: e.target.value as EstadoTurno,
                          })
                        }
                      >
                        {ESTADOS.map((est) => (
                          <option key={est} value={est}>
                            {est}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <select
                        aria-label={`Medio de pago de ${turno.nombre}`}
                        className={`select-pago-${slugClase(turno.medio_pago)}`}
                        value={turno.medio_pago}
                        onChange={(e) =>
                          onCambioRapido(turno, {
                            medio_pago: e.target.value as MedioPago,
                          })
                        }
                      >
                        {MEDIOS_PAGO.map((mp) => (
                          <option key={mp} value={mp}>
                            {mp}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <select
                        aria-label={`Aviso de ${turno.nombre}`}
                        className={`select-aviso-${slugClase(turno.aviso)}`}
                        value={turno.aviso}
                        onChange={(e) =>
                          onCambioRapido(turno, {
                            aviso: e.target.value as AvisoTurno,
                          })
                        }
                      >
                        {AVISOS_TODOS.map((av) => (
                          <option key={av} value={av}>
                            {av}
                          </option>
                        ))}
                      </select>
                    </td>
                    {esAdmin && (
                      <td className="duracion-tag">
                        <div>Alta: {turno.creado_por_nombre || '-'}</div>
                        {turno.editado_por_nombre && (
                          <div>Ed.: {turno.editado_por_nombre}</div>
                        )}
                      </td>
                    )}
                    <td className="celda-acciones">
                      <div className="celda-acciones-inner">
                        <button
                          type="button"
                          className="btn-sm btn-secundario"
                          onClick={() => onVerDetalle(turno)}
                        >
                          Ver
                        </button>
                        <button
                          type="button"
                          className="btn-sm btn-ver-calendario"
                          onClick={() => onAbrirFicha(turno)}
                        >
                          Ficha
                        </button>
                        <button
                          type="button"
                          className="btn-sm btn-editar"
                          onClick={() => onEditarTurno(turno)}
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          className="btn-sm btn-eliminar"
                          onClick={() => onEliminarTurno(turno)}
                        >
                          Borrar
                        </button>
                      </div>
                    </td>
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
