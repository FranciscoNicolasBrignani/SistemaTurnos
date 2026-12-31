import React, { useMemo, useState } from 'react';
import type { Profesional, Turno } from '../../types';
import { obtenerHoyISO, parsearTimestampMs } from '../../utils/fechaHora';
import { obtenerClavePaciente } from '../../utils/formato';

interface AdminInformesSectionProps {
  turnos: Turno[];
  profesionales: Profesional[];
}

const formatearMoneda = (monto: number): string =>
  new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0,
  }).format(monto);

const formatearPct = (parte: number, total: number): string =>
  total > 0 ? `${((parte / total) * 100).toFixed(1)}%` : '0.0%';

const formatearLocalISO = (d: Date): string => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const inicioSemanaISO = (hoyISO: string): string => {
  const [y, m, day] = hoyISO.split('-').map(Number);
  const d = new Date(y, (m || 1) - 1, day || 1);
  const diff = (d.getDay() + 6) % 7; // Lunes = 0
  d.setDate(d.getDate() - diff);
  return formatearLocalISO(d);
};

const inicioMesISO = (hoyISO: string): string => `${hoyISO.slice(0, 7)}-01`;

const esNoShowOCancelado = (t: Turno): boolean => {
  const estado = (t.estado || '').toLowerCase();
  const aviso = (t.aviso || '').toLowerCase();
  return (
    estado.includes('reprogram') ||
    estado.includes('ausent') ||
    estado.includes('cancel') ||
    aviso.includes('falto') ||
    aviso.includes('no responde') ||
    aviso.includes('reagend')
  );
};

const esConfirmado = (t: Turno): boolean => {
  const aviso = (t.aviso || '').toLowerCase();
  return aviso.includes('confirm');
};

const esAsistenciaEfectiva = (t: Turno): boolean => {
  const estado = (t.estado || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return (
    estado === 'pago' ||
    estado === 'completar pago' ||
    estado === 'prevencion'
  );
};

const obtenerFranja = (hora: string): 'Mañana' | 'Tarde' => {
  const h = Number((hora || '00:00').split(':')[0]);
  return h < 13 ? 'Mañana' : 'Tarde';
};

export const AdminInformesSection: React.FC<AdminInformesSectionProps> = ({
  turnos,
  profesionales,
}) => {
  const hoyISO = useMemo(() => obtenerHoyISO(), []);
  const [profesionalFiltro, setProfesionalFiltro] = useState('');
  const [abierto, setAbierto] = useState(false);

  const metricas = useMemo(() => {
    if (!abierto) return null;

    const semDesde = inicioSemanaISO(hoyISO);
    const mesDesde = inicioMesISO(hoyISO);
    const ahoraMs = Date.now();

    const filtroProfNorm = profesionalFiltro.trim();
    const base = filtroProfNorm
      ? turnos.filter((t) => (t.profesional || '').trim() === filtroProfNorm)
      : turnos;

    const enMes = base.filter((t) => t.fecha >= mesDesde && t.fecha <= hoyISO);

    const pacientesSemana = new Set<string>();
    const pacientesMes = new Set<string>();

    let facturacionSemana = 0;
    let facturacionMes = 0;

    const practicasCount = new Map<string, number>();

    const profSemana = new Map<string, number>();
    const profMes = new Map<string, number>();

    const recepSemana = new Map<string, number>();
    const recepMes = new Map<string, number>();

    for (const t of enMes) {
      const clavePac =
        obtenerClavePaciente(t.nombre, t.dni) || t.nombre.trim().toLowerCase();
      const valor = Number(t.valor) || 0;
      const esSemana = t.fecha >= semDesde;

      if (!esNoShowOCancelado(t)) {
        pacientesMes.add(clavePac);
        facturacionMes += valor;
        profMes.set(t.profesional, (profMes.get(t.profesional) ?? 0) + 1);

        if (esSemana) {
          pacientesSemana.add(clavePac);
          facturacionSemana += valor;
          profSemana.set(t.profesional, (profSemana.get(t.profesional) ?? 0) + 1);
        }
      }

      const prest = (t.prestacion || 'Sin especificar').trim();
      practicasCount.set(prest, (practicasCount.get(prest) ?? 0) + 1);

      const recep = (t.creado_por_nombre || 'Sin asignar').trim();
      recepMes.set(recep, (recepMes.get(recep) ?? 0) + 1);
      if (esSemana) {
        recepSemana.set(recep, (recepSemana.get(recep) ?? 0) + 1);
      }
    }

    const topEntry = (map: Map<string, number>) => {
      let mejorNombre = '-';
      let mejorCant = 0;
      for (const [k, v] of map.entries()) {
        if (v > mejorCant) {
          mejorCant = v;
          mejorNombre = k;
        }
      }
      return { nombre: mejorNombre, cantidad: mejorCant };
    };

    const practicaTop = topEntry(practicasCount);
    const profTopSemana = topEntry(profSemana);
    const profTopMes = topEntry(profMes);
    const recepTopSemana = topEntry(recepSemana);
    const recepTopMes = topEntry(recepMes);

    // Ausentismo y cancelaciones (sobre mes o filtro activo)
    const universoAus = enMes.length > 0 ? enMes : base;
    const cancelados = universoAus.filter(esNoShowOCancelado);
    const porProfAus = new Map<string, { total: number; aus: number }>();
    const porFranjaAus = new Map<'Mañana' | 'Tarde', { total: number; aus: number }>();

    for (const t of universoAus) {
      const pEntry = porProfAus.get(t.profesional) ?? { total: 0, aus: 0 };
      pEntry.total += 1;
      if (esNoShowOCancelado(t)) pEntry.aus += 1;
      porProfAus.set(t.profesional, pEntry);

      const franja = obtenerFranja(t.hora);
      const fEntry = porFranjaAus.get(franja) ?? { total: 0, aus: 0 };
      fEntry.total += 1;
      if (esNoShowOCancelado(t)) fEntry.aus += 1;
      porFranjaAus.set(franja, fEntry);
    }

    // Anticipación de cancelación si existe campo opcional en runtime
    const horasAnticipacion: number[] = [];
    for (const t of cancelados) {
      const raw = t as unknown as Record<string, unknown>;
      const cancelMs = parsearTimestampMs(raw.cancelado_en as string | undefined);
      const citaMs = parsearTimestampMs(`${t.fecha}T${t.hora || '00:00'}:00`);
      if (cancelMs && citaMs && citaMs > cancelMs) {
        horasAnticipacion.push((citaMs - cancelMs) / (1000 * 60 * 60));
      }
    }
    const promedioAnticipacionHoras =
      horasAnticipacion.length > 0
        ? horasAnticipacion.reduce((a, b) => a + b, 0) / horasAnticipacion.length
        : null;

    // Cobranzas pendientes y antigüedad de deuda
    const impagos = base.filter(
      (t) => t.estado === 'Falta pagar' || t.estado === 'Completar pago'
    );
    const saldoImpagos = impagos.reduce((acc, t) => acc + (Number(t.valor) || 0), 0);
    const cuotasTratamiento = impagos.filter((t) =>
      /cuota|ortodoncia|implante|protesis|prótesis|tratamiento/i.test(
        t.prestacion || ''
      )
    );
    const bucketsDeuda = { d0_7: 0, d8_30: 0, d31_60: 0, d60mas: 0 };
    for (const t of impagos) {
      const monto = Number(t.valor) || 0;
      const baseMs =
        parsearTimestampMs(t.recordatorio_no_pago_desde) ??
        parsearTimestampMs(`${t.fecha}T${t.hora || '00:00'}:00`) ??
        ahoraMs;
      const dias = Math.max(
        0,
        Math.floor((ahoraMs - baseMs) / (1000 * 60 * 60 * 24))
      );
      if (dias <= 7) bucketsDeuda.d0_7 += monto;
      else if (dias <= 30) bucketsDeuda.d8_30 += monto;
      else if (dias <= 60) bucketsDeuda.d31_60 += monto;
      else bucketsDeuda.d60mas += monto;
    }

    // Pacientes nuevos vs recurrentes (primer turno histórico del paciente)
    const primerTurnoPorPaciente = new Map<string, string>();
    for (const t of turnos) {
      const clave =
        obtenerClavePaciente(t.nombre, t.dni) || t.nombre.trim().toLowerCase();
      const prev = primerTurnoPorPaciente.get(clave);
      if (!prev || t.fecha < prev) primerTurnoPorPaciente.set(clave, t.fecha);
    }

    let nuevos = 0;
    let recurrentes = 0;
    for (const t of universoAus) {
      const clave =
        obtenerClavePaciente(t.nombre, t.dni) || t.nombre.trim().toLowerCase();
      if (primerTurnoPorPaciente.get(clave) === t.fecha) nuevos += 1;
      else recurrentes += 1;
    }

    // Efectividad de recordatorios (confirmados vs sin confirmar)
    const confirmados = universoAus.filter(esConfirmado);
    const sinConfirmar = universoAus.filter((t) => !esConfirmado(t));
    const asistieronConfirmados = confirmados.filter(esAsistenciaEfectiva).length;
    const asistieronSinConfirmar = sinConfirmar.filter(esAsistenciaEfectiva).length;

    return {
      pacientesSemana: pacientesSemana.size,
      pacientesMes: pacientesMes.size,
      practicaTop,
      profTopSemana,
      profTopMes,
      recepTopSemana,
      recepTopMes,
      facturacionSemana,
      facturacionMes,
      totalTurnosPeriodo: universoAus.length,
      totalCancelados: cancelados.length,
      promedioAnticipacionHoras,
      porProfAus: Array.from(porProfAus.entries()).sort((a, b) => b[1].aus - a[1].aus),
      porFranjaAus: Array.from(porFranjaAus.entries()),
      saldoImpagos,
      cantidadImpagos: impagos.length,
      cuotasCantidad: cuotasTratamiento.length,
      cuotasMonto: cuotasTratamiento.reduce((a, t) => a + (Number(t.valor) || 0), 0),
      bucketsDeuda,
      nuevos,
      recurrentes,
      confirmadosTotal: confirmados.length,
      asistieronConfirmados,
      sinConfirmarTotal: sinConfirmar.length,
      asistieronSinConfirmar,
    };
  }, [abierto, hoyISO, profesionalFiltro, turnos]);

  return (
    <section className="seccion-informes no-print">
      <div className="seccion-turnos-header">
        <h2>Informes ejecutivos (Administrador)</h2>
        <div className="informes-header-acciones">
          {abierto && (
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

      {abierto && metricas && (
        <>
          {/* KPIs principales: semana / mes / práctica / top profesional / top recepción */}
          <div className="informes-kpis">
            <div className="informe-kpi-card">
              <span>Pacientes atendidos</span>
              <strong>{metricas.pacientesMes} mes</strong>
              <small>{metricas.pacientesSemana} en la semana</small>
            </div>
            <div className="informe-kpi-card">
              <span>Facturación</span>
              <strong>{formatearMoneda(metricas.facturacionMes)} mes</strong>
              <small>{formatearMoneda(metricas.facturacionSemana)} en la semana</small>
            </div>
            <div className="informe-kpi-card">
              <span>Práctica más pedida</span>
              <strong>{metricas.practicaTop.nombre}</strong>
              <small>{metricas.practicaTop.cantidad} solicitud(es) en el mes</small>
            </div>
            <div className="informe-kpi-card">
              <span>Top profesional</span>
              <strong>{metricas.profTopMes.nombre}</strong>
              <small title={metricas.profTopSemana.nombre}>
                Mes: {metricas.profTopMes.cantidad} · Sem: {metricas.profTopSemana.cantidad} (
                {metricas.profTopSemana.nombre})
              </small>
            </div>
            <div className="informe-kpi-card">
              <span>Top recepción</span>
              <strong>{metricas.recepTopMes.nombre}</strong>
              <small title={metricas.recepTopSemana.nombre}>
                Mes: {metricas.recepTopMes.cantidad} · Sem: {metricas.recepTopSemana.cantidad} (
                {metricas.recepTopSemana.nombre})
              </small>
            </div>
          </div>

          {/* Ausentismo, cobranzas, nuevos vs recurrentes y recordatorios */}
          <div className="informes-grilla">
            <div className="franja-bloque">
              <h3>Ausentismo y cancelaciones</h3>
              <p className="franja-subtitulo">
                Perdidas/canceladas: <strong>{metricas.totalCancelados}</strong> (
                {formatearPct(metricas.totalCancelados, metricas.totalTurnosPeriodo)}) ·{' '}
                {metricas.promedioAnticipacionHoras !== null
                  ? `Anticipación prom.: ${metricas.promedioAnticipacionHoras.toFixed(1)} h`
                  : 'Anticipación: requiere timestamp cancelado_en en backend'}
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
                  {metricas.porFranjaAus.map(([franja, d]) => (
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
                  {metricas.porProfAus.map(([prof, d]) => (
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
                Saldo impago: <strong>{formatearMoneda(metricas.saldoImpagos)}</strong> (
                {metricas.cantidadImpagos} turno(s)) · Cuotas/tratamientos:{' '}
                {metricas.cuotasCantidad} ({formatearMoneda(metricas.cuotasMonto)})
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
                    <td>{formatearMoneda(metricas.bucketsDeuda.d0_7)}</td>
                  </tr>
                  <tr>
                    <td>8–30 días</td>
                    <td>{formatearMoneda(metricas.bucketsDeuda.d8_30)}</td>
                  </tr>
                  <tr>
                    <td>31–60 días</td>
                    <td>{formatearMoneda(metricas.bucketsDeuda.d31_60)}</td>
                  </tr>
                  <tr>
                    <td>+60 días</td>
                    <td>{formatearMoneda(metricas.bucketsDeuda.d60mas)}</td>
                  </tr>
                </tbody>
              </table>
              <small className="franja-subtitulo">
                Antigüedad estimada desde recordatorio o fecha de turno hasta registrar
                fecha de vencimiento.
              </small>
            </div>

            <div className="franja-bloque">
              <h3>Nuevos vs. recurrentes</h3>
              <p className="franja-subtitulo">
                Primeras consultas: <strong>{metricas.nuevos}</strong> (
                {formatearPct(metricas.nuevos, metricas.nuevos + metricas.recurrentes)}) ·
                Controles/seguimientos: <strong>{metricas.recurrentes}</strong> (
                {formatearPct(
                  metricas.recurrentes,
                  metricas.nuevos + metricas.recurrentes
                )}
                )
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
                      {metricas.asistieronConfirmados} / {metricas.confirmadosTotal}
                    </td>
                    <td>
                      {formatearPct(
                        metricas.asistieronConfirmados,
                        metricas.confirmadosTotal
                      )}
                    </td>
                  </tr>
                  <tr>
                    <td>Sin confirmar</td>
                    <td>
                      {metricas.asistieronSinConfirmar} / {metricas.sinConfirmarTotal}
                    </td>
                    <td>
                      {formatearPct(
                        metricas.asistieronSinConfirmar,
                        metricas.sinConfirmarTotal
                      )}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </section>
  );
};
