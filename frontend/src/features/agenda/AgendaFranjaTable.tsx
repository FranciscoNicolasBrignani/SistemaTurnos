import React, { useMemo } from 'react';
import { SLOTS_MANANA, SLOTS_TARDE } from '../../constants/agenda';
import type { Turno } from '../../types';
import { formatearMoneda } from '../../utils/formato';

interface AgendaFranjaTableProps {
  franja: 'manana' | 'tarde';
  fecha: string;
  turnos: Turno[];
  esAdmin: boolean;
  soloOcupados: boolean;
  onAgendarSlot: (hora: string) => void;
  onVerDetalle: (turno: Turno) => void;
  onAbrirFicha: (turno: Turno) => void;
  onEditarTurno: (turno: Turno) => void;
  onEliminarTurno: (turno: Turno) => void;
}

interface FilaRender {
  key: string;
  slot: string;
  turno: Turno | null;
  esContinuacion: boolean;
}

const slugClase = (valor: string): string =>
  valor
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const claseEstado = (estado?: string): string =>
  estado ? `estado-${slugClase(estado)}` : 'estado-turno-libre';

const claseMedioPago = (medio?: string): string =>
  medio ? `pago-${slugClase(medio)}` : '';

const claseAviso = (aviso?: string): string =>
  aviso ? `aviso-${slugClase(aviso)}` : '';

const normalizarHora = (hora?: string): string => {
  const limpio = String(hora || '').trim();
  const match = limpio.match(/^(\d{1,2}):(\d{2})/);
  if (!match) return '00:00';
  return `${match[1].padStart(2, '0')}:${match[2]}`;
};

const horaAMinutos = (hora?: string): number => {
  const [h, m] = normalizarHora(hora).split(':').map(Number);
  return h * 60 + m;
};

const minutosAHora = (totalMinutos: number): string => {
  const mins = ((totalMinutos % 1440) + 1440) % 1440;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};

const formatearFechaCorta = (fechaISO: string): string => {
  const match = fechaISO.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return fechaISO;
  return `${match[3]}/${match[2]}/${match[1]}`;
};

const formatearObraSocialCorta = (turno: Turno): string => {
  if (!turno.tiene_obra_social) return '';
  const partes = [turno.obra_social || 'OS'];
  if (turno.plan) partes.push(`Plan ${turno.plan}`);
  if (turno.nro_afiliado) partes.push(`N° ${turno.nro_afiliado}`);
  return partes.join(' · ');
};

export const AgendaFranjaTable: React.FC<AgendaFranjaTableProps> = ({
  franja,
  fecha,
  turnos,
  esAdmin,
  soloOcupados,
  onAgendarSlot,
  onVerDetalle,
  onAbrirFicha,
  onEditarTurno,
  onEliminarTurno,
}) => {
  const esManana = franja === 'manana';
  const slotsBase = esManana ? SLOTS_MANANA : SLOTS_TARDE;
  const titulo = esManana ? 'Turno Mañana' : 'Turno Tarde';
  const subtitulo = esManana
    ? '08:00 a 12:30 hs · Slots base cada 30 min'
    : '13:00 a 19:00 hs · Slots base cada 30 min';

  const filas = useMemo<FilaRender[]>(() => {
    const turnosDeFecha = turnos.filter((t) => t.fecha === fecha);
    const minInicio = esManana ? 8 * 60 : 13 * 60;
    const maxInicio = esManana ? 12 * 60 + 45 : 19 * 60 + 30;

    const enFranja = turnosDeFecha.filter((t) => {
      const m = horaAMinutos(t.hora);
      return m >= minInicio && m <= maxInicio;
    });

    const ocupadosPorMinuto = new Map<number, Turno>();
    const turnosExtraFueraDeSlot: Turno[] = [];
    const setSlotsBase = new Set(slotsBase.map(normalizarHora));

    for (const t of enFranja) {
      const inicio = horaAMinutos(t.hora);
      const dur = Math.max(15, Number(t.duracion_minutos || 30));
      const bloques = Math.max(1, Math.ceil(dur / 30));

      for (let i = 0; i < bloques; i += 1) {
        const minSlot = inicio + i * 30;
        if (!ocupadosPorMinuto.has(minSlot)) {
          ocupadosPorMinuto.set(minSlot, t);
        }
      }

      if (!setSlotsBase.has(normalizarHora(t.hora))) {
        turnosExtraFueraDeSlot.push(t);
      }
    }

    const resultado: FilaRender[] = [];
    const vistos = new Set<number>();

    for (const slotRaw of slotsBase) {
      const slot = normalizarHora(slotRaw);
      const minSlot = horaAMinutos(slot);
      const turno = ocupadosPorMinuto.get(minSlot) ?? null;

      if (turno) {
        const esContinuacion = vistos.has(turno.id);
        vistos.add(turno.id);
        if (soloOcupados && esContinuacion) continue;
        resultado.push({
          key: `${slot}-${turno.id}-${esContinuacion ? 'cont' : 'main'}`,
          slot,
          turno,
          esContinuacion,
        });
      } else if (!soloOcupados) {
        resultado.push({
          key: `libre-${slot}`,
          slot,
          turno: null,
          esContinuacion: false,
        });
      }
    }

    for (const extra of turnosExtraFueraDeSlot) {
      if (vistos.has(extra.id)) continue;
      vistos.add(extra.id);
      resultado.push({
        key: `extra-${extra.id}`,
        slot: normalizarHora(extra.hora),
        turno: extra,
        esContinuacion: false,
      });
    }

    return resultado;
  }, [esManana, fecha, slotsBase, soloOcupados, turnos]);

  const cantidadOcupados = useMemo(
    () => new Set(filas.filter((f) => f.turno).map((f) => f.turno!.id)).size,
    [filas]
  );

  return (
    <section className="franja-bloque" aria-label={`${titulo} — ${formatearFechaCorta(fecha)}`}>
      <div className="franja-header">
        <h2>
          {titulo} — {formatearFechaCorta(fecha)}
        </h2>
        <span className="franja-subtitulo">
          {subtitulo} · {cantidadOcupados} ocupado(s)
        </span>
      </div>

      <div className="tabla-wrapper">
        <table className="tabla-turnos">
          <thead>
            <tr>
              <th>Horario</th>
              <th>Paciente</th>
              <th>DNI</th>
              <th>Teléfono</th>
              <th>Duración</th>
              <th>Valor</th>
              {esAdmin && <th>Pago prof.</th>}
              <th>Profesional</th>
              <th>Prestación</th>
              <th>Estado</th>
              <th>Medio pago</th>
              <th>Aviso</th>
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            {filas.length === 0 ? (
              <tr>
                <td
                  colSpan={esAdmin ? 13 : 12}
                  data-label="Estado"
                  className="celda-vacia-filtro"
                >
                  No hay turnos para mostrar en esta franja con los filtros actuales.
                </td>
              </tr>
            ) : (
              filas.map(({ key, slot, turno }) => {
                if (!turno) {
                  return (
                    <tr key={key} className="fila-libre">
                      <td data-label="Horario" className="celda-horario">
                        {slot} hs
                      </td>
                      <td data-label="Paciente" className="celda-libre-texto">
                        <span className="badge badge-libre">Disponible</span> Slot libre
                      </td>
                      <td data-label="DNI" className="celda-sin-asignar">
                        -
                      </td>
                      <td data-label="Teléfono" className="celda-sin-asignar">
                        -
                      </td>
                      <td data-label="Duración" className="duracion-tag">
                        30 min
                      </td>
                      <td data-label="Valor" className="celda-sin-asignar">
                        -
                      </td>
                      {esAdmin && (
                        <td data-label="Pago prof." className="celda-sin-asignar">
                          -
                        </td>
                      )}
                      <td data-label="Profesional" className="celda-sin-asignar">
                        -
                      </td>
                      <td data-label="Prestación" className="celda-sin-asignar">
                        -
                      </td>
                      <td data-label="Estado">
                        <span className="badge estado-turno-libre">Turno libre</span>
                      </td>
                      <td data-label="Medio pago" className="celda-sin-asignar">
                        -
                      </td>
                      <td data-label="Aviso" className="celda-sin-asignar">
                        -
                      </td>
                      <td data-label="Acciones" className="celda-acciones">
                        <div className="celda-acciones-inner">
                          <button
                            type="button"
                            className="btn-sm btn-agendar-slot"
                            onClick={() => onAgendarSlot(slot)}
                          >
                            Agendar
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                }

                const dur = Math.max(15, Number(turno.duracion_minutos || 30));
                const finHora = minutosAHora(horaAMinutos(turno.hora) + dur);
                const osTexto = formatearObraSocialCorta(turno);

                return (
                  <tr key={key} className="fila-ocupada">
                    <td data-label="Horario" className="celda-horario">
                      {slot} hs
                      {dur > 30 && (
                        <span className="duracion-tag">
                          {' '}
                          ({normalizarHora(turno.hora)}–{finHora})
                        </span>
                      )}
                    </td>
                    <td data-label="Paciente" className="celda-paciente">
                      <div>{turno.nombre}</div>
                      {osTexto && <span className="turno-obra-social">{osTexto}</span>}
                    </td>
                    <td data-label="DNI">{turno.dni || '-'}</td>
                    <td data-label="Teléfono">{turno.telefono || '-'}</td>
                    <td data-label="Duración">
                      <span className="badge badge-duracion">{dur} min</span>
                    </td>
                    <td data-label="Valor">{formatearMoneda(turno.valor)}</td>
                    {esAdmin && (
                      <td data-label="Pago prof.">
                        {formatearMoneda(turno.pago_profesional)}
                      </td>
                    )}
                    <td data-label="Profesional">{turno.profesional || '-'}</td>
                    <td data-label="Prestación">{turno.prestacion || '-'}</td>
                    <td data-label="Estado">
                      <span className={`badge ${claseEstado(turno.estado)}`}>
                        {turno.estado}
                      </span>
                    </td>
                    <td data-label="Medio pago">
                      <span className={`badge ${claseMedioPago(turno.medio_pago)}`}>
                        {turno.medio_pago}
                      </span>
                    </td>
                    <td data-label="Aviso">
                      <span className={`badge ${claseAviso(turno.aviso)}`}>
                        {turno.aviso}
                      </span>
                    </td>
                    <td data-label="Acciones" className="celda-acciones">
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
