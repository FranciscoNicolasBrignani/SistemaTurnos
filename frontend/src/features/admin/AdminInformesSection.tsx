import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { Profesional } from '../../types';
import { obtenerHoyISO } from '../../utils/fechaHora';

const API_BASE = (import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000').replace(
  /\/+$/,
  ''
);

interface TopItemDTO {
  nombre: string;
  cantidad: number;
}

interface AusentismoItemDTO {
  total: number;
  aus: number;
}

interface BucketsDeudaDTO {
  d0_7: number;
  d8_30: number;
  d31_60: number;
  d60mas: number;
}

interface RecordatoriosDTO {
  confirmados_total: number;
  asistieron_confirmados: number;
  sin_confirmar_total: number;
  asistieron_sin_confirmar: number;
}

export interface AdminInformesDTO {
  fecha_ref: string;
  pacientes_semana: number;
  pacientes_mes: number;
  facturacion_semana: number;
  facturacion_mes: number;
  practica_top: TopItemDTO;
  prof_top_semana: TopItemDTO;
  prof_top_mes: TopItemDTO;
  recep_top_semana: TopItemDTO;
  recep_top_mes: TopItemDTO;
  total_turnos_periodo: number;
  total_cancelados: number;
  promedio_anticipacion_horas: number | null;
  por_franja_aus: Record<string, AusentismoItemDTO>;
  por_prof_aus: Record<string, AusentismoItemDTO>;
  saldo_impagos: number;
  cantidad_impagos: number;
  cuotas_cantidad: number;
  cuotas_monto: number;
  buckets_deuda: BucketsDeudaDTO;
  nuevos: number;
  recurrentes: number;
  recordatorios: RecordatoriosDTO;
}

interface AdminInformesSectionProps {
  token: string;
  profesionales: Profesional[];
  syncTick?: number;
}

const formatearMoneda = (monto: number): string =>
  new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0,
  }).format(monto);

const formatearPct = (parte: number, total: number): string =>
  total > 0 ? `${((parte / total) * 100).toFixed(1)}%` : '0.0%';

export const AdminInformesSection: React.FC<AdminInformesSectionProps> = ({
  token,
  profesionales,
  syncTick = 0,
}) => {
  const hoyISO = useMemo(() => obtenerHoyISO(), []);
  const [profesionalFiltro, setProfesionalFiltro] = useState('');
  const [abierto, setAbierto] = useState(false);
  const [informe, setInforme] = useState<AdminInformesDTO | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ultimaActualizacion, setUltimaActualizacion] = useState<string | null>(null);

  const cargarInforme = useCallback(
    async (signal?: AbortSignal) => {
      if (!token) {
        setError('Falta el token de sesión para consultar los informes.');
        return;
      }

      setCargando(true);
      setError(null);

      try {
        const params = new URLSearchParams({ fecha_ref: hoyISO });
        const profNorm = profesionalFiltro.trim();
        if (profNorm) {
          params.set('profesional', profNorm);
        }

        const resp = await fetch(`${API_BASE}/admin/informes?${params.toString()}`, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${token}`,
          },
          signal,
        });

        if (!resp.ok) {
          let detalle = `Error ${resp.status} al cargar informes.`;
          try {
            const data = (await resp.json()) as { detail?: string };
            if (data?.detail) detalle = data.detail;
          } catch {
            // Ignorar cuerpo no JSON
          }
          throw new Error(detalle);
        }

        const data = (await resp.json()) as AdminInformesDTO;
        setInforme(data);
        setUltimaActualizacion(
          new Date().toLocaleTimeString('es-AR', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          })
        );
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        setError(
          err instanceof Error ? err.message : 'No se pudieron obtener los informes.'
        );
      } finally {
        if (!signal?.aborted) {
          setCargando(false);
        }
      }
    },
    [hoyISO, profesionalFiltro, token]
  );

  useEffect(() => {
    if (!abierto) return;
    const controller = new AbortController();
    void cargarInforme(controller.signal);
    return () => controller.abort();
  }, [abierto, cargarInforme, syncTick]);

  const porFranjaAus = useMemo(() => {
    if (!informe) return [];
    const orden = ['Mañana', 'Tarde'];
    return Object.entries(informe.por_franja_aus || {}).sort((a, b) => {
      const ia = orden.indexOf(a[0]);
      const ib = orden.indexOf(b[0]);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a[0].localeCompare(b[0]);
    });
  }, [informe]);

  const porProfAus = useMemo(() => {
    if (!informe) return [];
    return Object.entries(informe.por_prof_aus || {}).sort(
      (a, b) => b[1].aus - a[1].aus || a[0].localeCompare(b[0])
    );
  }, [informe]);

  const totalPacientesClasificados = informe
    ? informe.nuevos + informe.recurrentes
    : 0;

  return (
    <section className="seccion-informes no-print">
      <div className="seccion-turnos-header">
        <h2>Informes ejecutivos (Administrador)</h2>
        <div className="informes-header-acciones">
          {abierto && (
            <>
              <select
                aria-label="Filtrar informe por profesional"
                value={profesionalFiltro}
                onChange={(e) => setProfesionalFiltro(e.target.value)}
              >
                <option value="">Todos los profesionales</option>
                {profesionales.map((p) => (
                  <option key={p.id} value={p.nombre}>
                    {p.nombre}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn-sm btn-secundario"
                disabled={cargando}
                onClick={() => void cargarInforme()}
              >
                {cargando ? 'Actualizando...' : 'Actualizar'}
              </button>
              {ultimaActualizacion && (
                <span className="contador-turnos">Sync {ultimaActualizacion}</span>
              )}
            </>
          )}
          <button
            type="button"
            className="btn-sm btn-ver-calendario"
            aria-expanded={abierto}
            onClick={() => setAbierto((prev) => !prev)}
          >
            {abierto ? 'Ocultar informes' : 'Ver informes'}
          </button>
        </div>
      </div>

      {abierto && (
        <>
          {error && (
            <div className="franja-bloque" role="alert">
              <p className="franja-subtitulo">No se pudo cargar el informe: {error}</p>
            </div>
          )}

          {!informe && cargando && (
            <div className="franja-bloque">
              <p className="franja-subtitulo">Calculando métricas en el servidor...</p>
            </div>
          )}

          {informe && (
            <>
              {/* KPIs principales: semana / mes / práctica / top profesional / top recepción */}
              <div className="informes-kpis">
                <div className="informe-kpi-card">
                  <span>Pacientes atendidos</span>
                  <strong>{informe.pacientes_mes} mes</strong>
                  <small>{informe.pacientes_semana} en la semana</small>
                </div>
                <div className="informe-kpi-card">
                  <span>Facturación</span>
                  <strong>{formatearMoneda(informe.facturacion_mes)} mes</strong>
                  <small>{formatearMoneda(informe.facturacion_semana)} en la semana</small>
                </div>
                <div className="informe-kpi-card">
                  <span>Práctica más pedida</span>
                  <strong>{informe.practica_top.nombre}</strong>
                  <small>{informe.practica_top.cantidad} solicitud(es) en el mes</small>
                </div>
                <div className="informe-kpi-card">
                  <span>Top profesional</span>
                  <strong>{informe.prof_top_mes.nombre}</strong>
                  <small title={informe.prof_top_semana.nombre}>
                    Mes: {informe.prof_top_mes.cantidad} · Sem:{' '}
                    {informe.prof_top_semana.cantidad} ({informe.prof_top_semana.nombre})
                  </small>
                </div>
                <div className="informe-kpi-card">
                  <span>Top recepción</span>
                  <strong>{informe.recep_top_mes.nombre}</strong>
                  <small title={informe.recep_top_semana.nombre}>
                    Mes: {informe.recep_top_mes.cantidad} · Sem:{' '}
                    {informe.recep_top_semana.cantidad} ({informe.recep_top_semana.nombre})
                  </small>
                </div>
              </div>

              {/* Ausentismo, cobranzas, nuevos vs recurrentes y recordatorios */}
              <div className="informes-grilla">
                <div className="franja-bloque">
                  <h3>Ausentismo y cancelaciones</h3>
                  <p className="franja-subtitulo">
                    Perdidas/canceladas: <strong>{informe.total_cancelados}</strong> (
                    {formatearPct(
                      informe.total_cancelados,
                      informe.total_turnos_periodo
                    )}
                    ) ·{' '}
                    {informe.promedio_anticipacion_horas !== null
                      ? `Anticipación prom.: ${informe.promedio_anticipacion_horas.toFixed(1)} h`
                      : 'Anticipación: sin cancelaciones con timestamp cancelado_en'}
                  </p>
                  <table className="tabla-turnos">
                    <thead>
                      <tr>
                        <th>Franja</th>
                        <th>Aus./Canc.</th>
                        <th>%</th>
                      </tr>
                    </thead>
                    <tbody>
                      {porFranjaAus.map(([franja, d]) => (
                        <tr key={franja}>
                          <td>{franja}</td>
                          <td>
                            {d.aus} / {d.total}
                          </td>
                          <td>{formatearPct(d.aus, d.total)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <table className="tabla-turnos tabla-ausentismo-prof">
                    <thead>
                      <tr>
                        <th>Profesional</th>
                        <th>Aus./Canc.</th>
                        <th>%</th>
                      </tr>
                    </thead>
                    <tbody>
                      {porProfAus.map(([prof, d]) => (
                        <tr key={prof}>
                          <td>{prof}</td>
                          <td>
                            {d.aus} / {d.total}
                          </td>
                          <td>{formatearPct(d.aus, d.total)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="franja-bloque">
                  <h3>Cobranzas pendientes y deuda</h3>
                  <p className="franja-subtitulo">
                    Saldo impago: <strong>{formatearMoneda(informe.saldo_impagos)}</strong> (
                    {informe.cantidad_impagos} turno(s)) · Cuotas/tratamientos:{' '}
                    {informe.cuotas_cantidad} ({formatearMoneda(informe.cuotas_monto)})
                  </p>
                  <table className="tabla-turnos">
                    <thead>
                      <tr>
                        <th>Antigüedad</th>
                        <th>Saldo</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td>0–7 días</td>
                        <td>{formatearMoneda(informe.buckets_deuda.d0_7)}</td>
                      </tr>
                      <tr>
                        <td>8–30 días</td>
                        <td>{formatearMoneda(informe.buckets_deuda.d8_30)}</td>
                      </tr>
                      <tr>
                        <td>31–60 días</td>
                        <td>{formatearMoneda(informe.buckets_deuda.d31_60)}</td>
                      </tr>
                      <tr>
                        <td>+60 días</td>
                        <td>{formatearMoneda(informe.buckets_deuda.d60mas)}</td>
                      </tr>
                    </tbody>
                  </table>
                  <small className="franja-subtitulo">
                    Antigüedad calculada en servidor desde recordatorio de no pago o fecha de
                    creación.
                  </small>
                </div>

                <div className="franja-bloque">
                  <h3>Nuevos vs. recurrentes</h3>
                  <p className="franja-subtitulo">
                    Primeras consultas: <strong>{informe.nuevos}</strong> (
                    {formatearPct(informe.nuevos, totalPacientesClasificados)}) ·
                    Controles/seguimientos: <strong>{informe.recurrentes}</strong> (
                    {formatearPct(informe.recurrentes, totalPacientesClasificados)})
                  </p>
                </div>

                <div className="franja-bloque">
                  <h3>Efectividad de recordatorios</h3>
                  <table className="tabla-turnos">
                    <thead>
                      <tr>
                        <th>Grupo</th>
                        <th>Asistencia</th>
                        <th>Efectividad</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td>Confirmados</td>
                        <td>
                          {informe.recordatorios.asistieron_confirmados} /{' '}
                          {informe.recordatorios.confirmados_total}
                        </td>
                        <td>
                          {formatearPct(
                            informe.recordatorios.asistieron_confirmados,
                            informe.recordatorios.confirmados_total
                          )}
                        </td>
                      </tr>
                      <tr>
                        <td>Sin confirmar</td>
                        <td>
                          {informe.recordatorios.asistieron_sin_confirmar} /{' '}
                          {informe.recordatorios.sin_confirmar_total}
                        </td>
                        <td>
                          {formatearPct(
                            informe.recordatorios.asistieron_sin_confirmar,
                            informe.recordatorios.sin_confirmar_total
                          )}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
};
