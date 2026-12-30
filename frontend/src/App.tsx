import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  API_BASE,
  DOS_HORAS_MS,
  INTERVALO_SYNC_HTTP_MS,
} from './constants/agenda';
import { AgendaFiltros, type FiltrosAgendaState } from './features/agenda/AgendaFiltros';
import { AgendaFranjaTable } from './features/agenda/AgendaFranjaTable';
import { TurnoForm } from './features/agenda/TurnoForm';
import { AuthScreen } from './features/auth/AuthScreen';
import { FichaOdontologicaModal } from './features/odontologia/FichaOdontologicaModal.tsx';
import { RecordatoriosBanner } from './features/recordatorios/RecordatoriosBanner.tsx';
import { profesionalesService } from './services/profesionalesService';
import { turnosService } from './services/turnosService';
import type {
  FichaClinica,
  Profesional,
  Turno,
  TurnoPayload,
  UsuarioSesion,
} from './types';
import {
  calcularEdad,
  obtenerHoyISO,
  parsearTimestampMs,
} from './utils/fechaHora';
import { normalizarTexto, obtenerClavePaciente } from './utils/formato';
import {
  guardarRecordatoriosStorage,
  guardarSesionStorage,
  leerRecordatoriosStorage,
  leerSesionStorage,
} from './utils/storage';

const construirUrlWebSocket = (apiBase: string): string => {
  const limpia = apiBase.replace(/\/+$/, '');
  if (limpia.startsWith('https://')) return `${limpia.replace(/^https:\/\//, 'wss://')}/ws`;
  if (limpia.startsWith('http://')) return `${limpia.replace(/^http:\/\//, 'ws://')}/ws`;
  return `${limpia}/ws`;
};

const turnoToPayload = (
  t: Turno,
  overrides: Partial<TurnoPayload> = {}
): TurnoPayload => {
  const tieneOs = Boolean(t.tiene_obra_social);
  return {
    nombre: t.nombre,
    telefono: t.telefono,
    fecha: t.fecha,
    hora: t.hora,
    duracion_minutos: t.duracion_minutos || 30,
    profesional: t.profesional,
    prestacion: t.prestacion,
    valor: t.valor,
    pago_profesional: t.pago_profesional,
    medio_pago: t.medio_pago,
    estado: t.estado,
    aviso: t.aviso,
    observaciones: t.observaciones || '',
    dni: t.dni || '',
    fecha_nacimiento: t.fecha_nacimiento || '',
    edad: calcularEdad(t.fecha_nacimiento) ?? t.edad ?? null,
    tiene_obra_social: tieneOs,
    obra_social: tieneOs ? t.obra_social || null : null,
    plan: tieneOs ? t.plan || null : null,
    nro_afiliado: tieneOs ? t.nro_afiliado || null : null,
    direccion_obra_social: tieneOs ? t.direccion_obra_social || null : null,
    ficha_clinica: t.ficha_clinica ?? null,
    creado_por_id: t.creado_por_id ?? null,
    creado_por_nombre: t.creado_por_nombre ?? null,
    recordatorio_no_pago_desde: t.recordatorio_no_pago_desde ?? null,
    recordatorio_no_pago_descartado: Boolean(t.recordatorio_no_pago_descartado),
    ...overrides,
  };
};

export function App() {
  const hoyISO = useMemo(() => obtenerHoyISO(), []);

  const [sesion, setSesion] = useState<UsuarioSesion | null>(() => leerSesionStorage());
  const [turnos, setTurnos] = useState<Turno[]>([]);
  const [profesionales, setProfesionales] = useState<Profesional[]>([]);
  const [cargandoDatos, setCargandoDatos] = useState(false);
  const [errorSync, setErrorSync] = useState<string | null>(null);
  const [mensajeExito, setMensajeExito] = useState<string | null>(null);
  const [idsOcupados, setIdsOcupados] = useState<Set<string>>(() => new Set());

  const [recordatoriosLocales, setRecordatoriosLocales] = useState(() =>
    leerRecordatoriosStorage()
  );
  const [ahoraTickMs, setAhoraTickMs] = useState<number>(() => Date.now());

  // Selección de slot para TurnoForm
  const [fechaForm, setFechaForm] = useState<string>(hoyISO);
  const [horaForm, setHoraForm] = useState<string>('09:00');
  const [permitirFechaPasada, setPermitirFechaPasada] = useState(false);

  // Filtros de agenda
  const [filtros, setFiltros] = useState<FiltrosAgendaState>({
    fecha: hoyISO,
    profesional: '',
    busqueda: '',
    estado: '',
    medioPago: '',
    aviso: '',
    soloOcupados: false,
  });

  // Modales
  const [turnoDetalle, setTurnoDetalle] = useState<Turno | null>(null);
  const [turnoEditando, setTurnoEditando] = useState<Turno | null>(null);
  const [turnoFicha, setTurnoFicha] = useState<Turno | null>(null);
  const [errorFicha, setErrorFicha] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const reconexionRef = useRef<number | null>(null);
  const sesionRef = useRef<UsuarioSesion | null>(sesion);
  sesionRef.current = sesion;

  const marcarOcupado = useCallback((clave: string) => {
    setIdsOcupados((prev) => new Set(prev).add(clave));
  }, []);

  const liberarOcupado = useCallback((clave: string) => {
    setIdsOcupados((prev) => {
      const next = new Set(prev);
      next.delete(clave);
      return next;
    });
  }, []);

  const cerrarSesion = useCallback(() => {
    guardarSesionStorage(null);
    setSesion(null);
    setTurnos([]);
    setProfesionales([]);
    setErrorSync(null);
  }, []);

  const sincronizarTurnos = useCallback(
    async (tokenOverride?: string) => {
      const token = tokenOverride ?? sesionRef.current?.token;
      if (!token) return;
      const lista = await turnosService.listar(token, cerrarSesion);
      setTurnos(lista);
    },
    [cerrarSesion]
  );

  const sincronizarProfesionales = useCallback(
    async (tokenOverride?: string) => {
      const token = tokenOverride ?? sesionRef.current?.token;
      if (!token) return;
      const lista = await profesionalesService.listar(token, cerrarSesion);
      setProfesionales(lista);
    },
    [cerrarSesion]
  );

  const sincronizarTodo = useCallback(
    async (tokenOverride?: string, mostrarSpinner = false) => {
      const token = tokenOverride ?? sesionRef.current?.token;
      if (!token) return;
      if (mostrarSpinner) setCargandoDatos(true);
      try {
        await Promise.all([sincronizarTurnos(token), sincronizarProfesionales(token)]);
        setErrorSync(null);
      } catch (err) {
        if (err instanceof Error && err.message.includes('401')) return;
        setErrorSync(err instanceof Error ? err.message : 'Error al sincronizar.');
      } finally {
        if (mostrarSpinner) setCargandoDatos(false);
      }
    },
    [sincronizarProfesionales, sincronizarTurnos]
  );

  useEffect(() => {
    if (!sesion?.token) return;
    let cancelado = false;
    void sincronizarTodo(sesion.token, true);

    const id = window.setInterval(() => {
      if (cancelado || document.hidden) return;
      void sincronizarTurnos(sesion.token).catch(() => undefined);
    }, INTERVALO_SYNC_HTTP_MS);

    return () => {
      cancelado = true;
      window.clearInterval(id);
    };
  }, [sesion?.token, sincronizarTodo, sincronizarTurnos]);

  useEffect(() => {
    if (!sesion?.token) return;
    let cerrado = false;
    let intento = 0;

    const conectar = () => {
      if (cerrado) return;
      const ws = new WebSocket(construirUrlWebSocket(API_BASE));
      wsRef.current = ws;
      ws.onopen = () => {
        intento = 0;
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data || '{}')) as { evento?: string };
          if (msg.evento === 'turnos_actualizados') void sincronizarTurnos(sesion.token);
          else if (msg.evento === 'profesionales_actualizados') void sincronizarProfesionales(sesion.token);
        } catch {
          void sincronizarTodo(sesion.token, false);
        }
      };
      ws.onclose = () => {
        wsRef.current = null;
        if (cerrado) return;
        const delay = Math.min(1000 * 2 ** intento, 15000);
        intento += 1;
        reconexionRef.current = window.setTimeout(conectar, delay);
      };
      ws.onerror = () => ws.close();
    };

    conectar();
    return () => {
      cerrado = true;
      if (reconexionRef.current !== null) window.clearTimeout(reconexionRef.current);
      wsRef.current?.close();
    };
  }, [sesion?.token, sincronizarProfesionales, sincronizarTodo, sincronizarTurnos]);

  useEffect(() => {
    guardarRecordatoriosStorage(recordatoriosLocales);
  }, [recordatoriosLocales]);

  useEffect(() => {
    const id = window.setInterval(() => setAhoraTickMs(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  // Ficha consolidada por paciente
  const fichasPorPaciente = useMemo(() => {
    const mapa = new Map<string, FichaClinica>();
    for (const t of turnos) {
      if (!t.ficha_clinica) continue;
      const clave = obtenerClavePaciente(t.nombre, t.dni);
      if (clave) mapa.set(clave, t.ficha_clinica);
    }
    return mapa;
  }, [turnos]);

  // Recordatorios pendientes (2h)
  const recordatoriosPendientes = useMemo(
    () =>
      turnos.filter((t) => {
        if (t.estado !== 'Falta pagar' || t.recordatorio_no_pago_descartado) return false;
        const local = recordatoriosLocales[String(t.id)];
        if (local?.descartado) return false;
        const desdeMs = parsearTimestampMs(t.recordatorio_no_pago_desde) ?? local?.registradoEnMs;
        return desdeMs ? ahoraTickMs - desdeMs >= DOS_HORAS_MS : false;
      }),
    [ahoraTickMs, recordatoriosLocales, turnos]
  );

  // Handlers CRUD turnos
  const handleCrearTurno = useCallback(
    async (payload: TurnoPayload) => {
      if (!sesion?.token) return;
      const creado = await turnosService.crear(
        {
          ...payload,
          creado_por_id: sesion.id,
          creado_por_nombre: sesion.nombre,
        },
        sesion.token,
        cerrarSesion
      );
      if (payload.estado === 'Falta pagar') {
        setRecordatoriosLocales((prev) => ({
          ...prev,
          [String(creado.id)]: {
            turnoId: creado.id,
            registradoEnMs: Date.now(),
            descartado: false,
          },
        }));
      }
      setTurnos((prev) => [...prev, creado]);
      setFiltros((prev) => ({ ...prev, fecha: creado.fecha }));
      setMensajeExito('Turno agendado.');
    },
    [cerrarSesion, sesion]
  );

  const handleCambioRapido = useCallback(
    async (
      turno: Turno,
      patch: Partial<Pick<Turno, 'estado' | 'medio_pago' | 'aviso'>>
    ) => {
      if (!sesion?.token) return;
      const clave = `editar-turno-${turno.id}`;
      marcarOcupado(clave);
      try {
        const nextEstado = patch.estado ?? turno.estado;
        const payload = turnoToPayload(turno, {
          ...patch,
          recordatorio_no_pago_desde:
            nextEstado === 'Pago' ? null : turno.recordatorio_no_pago_desde ?? null,
          recordatorio_no_pago_descartado:
            nextEstado === 'Pago' ? false : Boolean(turno.recordatorio_no_pago_descartado),
        });
        const actualizado = await turnosService.actualizar(
          turno.id,
          payload,
          sesion.token,
          cerrarSesion
        );
        setTurnos((prev) => prev.map((t) => (t.id === turno.id ? actualizado : t)));
      } finally {
        liberarOcupado(clave);
      }
    },
    [cerrarSesion, liberarOcupado, marcarOcupado, sesion?.token]
  );

  const handleGuardarEdicion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!turnoEditando || !sesion?.token) return;
    const clave = `editar-turno-${turnoEditando.id}`;
    marcarOcupado(clave);
    try {
      const payload = turnoToPayload(turnoEditando, {
        recordatorio_no_pago_desde:
          turnoEditando.estado === 'Pago'
            ? null
            : turnoEditando.recordatorio_no_pago_desde ?? null,
        recordatorio_no_pago_descartado:
          turnoEditando.estado === 'Pago'
            ? false
            : Boolean(turnoEditando.recordatorio_no_pago_descartado),
      });
      const actualizado = await turnosService.actualizar(
        turnoEditando.id,
        payload,
        sesion.token,
        cerrarSesion
      );
      setTurnos((prev) => prev.map((t) => (t.id === actualizado.id ? actualizado : t)));
      setTurnoEditando(null);
      setMensajeExito('Turno actualizado.');
    } finally {
      liberarOcupado(clave);
    }
  };

  const handleEliminarTurno = useCallback(
    async (turno: Turno) => {
      if (!sesion?.token) return;
      const clave = `borrar-turno-${turno.id}`;
      marcarOcupado(clave);
      try {
        await turnosService.eliminar(turno.id, sesion.token, cerrarSesion);
        setTurnos((prev) => prev.filter((t) => t.id !== turno.id));
        setRecordatoriosLocales((prev) => {
          const next = { ...prev };
          delete next[String(turno.id)];
          return next;
        });
      } finally {
        liberarOcupado(clave);
      }
    },
    [cerrarSesion, liberarOcupado, marcarOcupado, sesion?.token]
  );

  const handleMarcarPagado = useCallback(
    async (turno: Turno) => {
      const clave = `pagar-turno-${turno.id}`;
      marcarOcupado(clave);
      try {
        await handleCambioRapido(turno, { estado: 'Pago' });
        setRecordatoriosLocales((prev) => {
          const next = { ...prev };
          delete next[String(turno.id)];
          return next;
        });
      } finally {
        liberarOcupado(clave);
      }
    },
    [handleCambioRapido, liberarOcupado, marcarOcupado]
  );

  const handleDescartarRecordatorio = useCallback(
    async (turnoId: number) => {
      if (!sesion?.token) return;
      const clave = `descartar-recordatorio-${turnoId}`;
      marcarOcupado(clave);
      try {
        const actualizado = await turnosService.descartarRecordatorio(
          turnoId,
          sesion.token,
          cerrarSesion
        );
        setTurnos((prev) => prev.map((t) => (t.id === turnoId ? actualizado : t)));
        setRecordatoriosLocales((prev) => {
          const k = String(turnoId);
          return prev[k] ? { ...prev, [k]: { ...prev[k], descartado: true } } : prev;
        });
      } finally {
        liberarOcupado(clave);
      }
    },
    [cerrarSesion, liberarOcupado, marcarOcupado, sesion?.token]
  );

  const handleGuardarFicha = async (ficha: FichaClinica) => {
    if (!turnoFicha || !sesion?.token) return;
    const clave = `ficha-turno-${turnoFicha.id}`;
    setErrorFicha(null);
    marcarOcupado(clave);
    try {
      await turnosService.guardarFicha(turnoFicha.id, ficha, sesion.token, cerrarSesion);
      await sincronizarTurnos(sesion.token);
      setTurnoFicha(null);
      setMensajeExito('Ficha odontológica guardada.');
    } catch (err) {
      setErrorFicha(err instanceof Error ? err.message : 'No se pudo guardar la ficha.');
    } finally {
      liberarOcupado(clave);
    }
  };

  const turnosFiltrados = useMemo(() => {
    const q = normalizarTexto(filtros.busqueda);
    return turnos.filter((t) => {
      if (filtros.fecha && t.fecha !== filtros.fecha) return false;
      if (filtros.profesional && t.profesional !== filtros.profesional) return false;
      if (filtros.estado && t.estado !== filtros.estado) return false;
      if (filtros.medioPago && t.medio_pago !== filtros.medioPago) return false;
      if (filtros.aviso && t.aviso !== filtros.aviso) return false;
      if (q) {
        const hayMatch =
          normalizarTexto(t.nombre).includes(q) ||
          normalizarTexto(t.dni).includes(q) ||
          normalizarTexto(t.prestacion).includes(q);
        if (!hayMatch) return false;
      }
      return true;
    });
  }, [filtros, turnos]);

  if (!sesion) {
    return (
      <AuthScreen
        onLoginSuccess={(nueva) => {
          guardarSesionStorage(nueva);
          setSesion(nueva);
        }}
      />
    );
  }

  const esAdmin = sesion.rol === 'admin';
  const claveFichaActual = turnoFicha
    ? obtenerClavePaciente(turnoFicha.nombre, turnoFicha.dni)
    : '';
  const fichaInicialModal = turnoFicha
    ? (claveFichaActual && fichasPorPaciente.get(claveFichaActual)) ||
      turnoFicha.ficha_clinica ||
      null
    : null;

  return (
    <div className="app-container">
      <header className="barra-superior-prof no-print">
        <span className="contador-turnos">
          {sesion.nombre} ({esAdmin ? 'Admin' : 'Recepción'})
        </span>
        <button
          type="button"
          className="btn-sm btn-secundario"
          disabled={cargandoDatos}
          onClick={() => void sincronizarTodo(sesion.token, true)}
        >
          {cargandoDatos ? 'Sincronizando...' : 'Actualizar'}
        </button>
        <button type="button" className="btn-sm btn-eliminar" onClick={cerrarSesion}>
          Cerrar sesión
        </button>
      </header>

      {errorSync && (
        <div className="mensaje-error no-print" role="alert">
          {errorSync}
        </div>
      )}
      {mensajeExito && (
        <div className="mensaje-exito no-print" role="status">
          {mensajeExito}
        </div>
      )}

      <RecordatoriosBanner
        turnos={recordatoriosPendientes}
        idsOcupados={idsOcupados}
        onMarcarPagado={(t) => void handleMarcarPagado(t)}
        onDescartar={(id) => void handleDescartarRecordatorio(id)}
      />

      <h1>Agenda Odontológica</h1>

      <TurnoForm
        turnos={turnos}
        profesionales={profesionales}
        fechaSeleccionada={fechaForm}
        horaSeleccionada={horaForm}
        onChangeFecha={(f) => {
          setFechaForm(f);
          setFiltros((prev) => ({ ...prev, fecha: f }));
        }}
        onChangeHora={setHoraForm}
        onCrearTurno={handleCrearTurno}
        permitirFechaPasada={permitirFechaPasada}
        onTogglePermitirFechaPasada={setPermitirFechaPasada}
      />

      <div className="seccion-turnos-header no-print">
        <h2>Turnos del día</h2>
        <span className="contador-turnos">{turnosFiltrados.length} turno(s)</span>
      </div>

      <AgendaFiltros
        filtros={filtros}
        profesionales={profesionales}
        onChange={(next) => {
          setFiltros(next);
          if (next.fecha) setFechaForm(next.fecha);
        }}
        onLimpiar={() =>
          setFiltros({
            fecha: hoyISO,
            profesional: '',
            busqueda: '',
            estado: '',
            medioPago: '',
            aviso: '',
            soloOcupados: false,
          })
        }
      />

      <AgendaFranjaTable
        franja="manana"
        fecha={filtros.fecha || hoyISO}
        turnos={turnosFiltrados}
        esAdmin={esAdmin}
        soloOcupados={filtros.soloOcupados}
        onAgendarSlot={(hora) => {
          setFechaForm(filtros.fecha || hoyISO);
          setHoraForm(hora);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onVerDetalle={setTurnoDetalle}
        onAbrirFicha={(t) => {
          setErrorFicha(null);
          setTurnoFicha(t);
        }}
        onEditarTurno={setTurnoEditando}
        onEliminarTurno={(t) => void handleEliminarTurno(t)}
        onCambioRapido={(t, patch) => void handleCambioRapido(t, patch)}
      />

      <AgendaFranjaTable
        franja="tarde"
        fecha={filtros.fecha || hoyISO}
        turnos={turnosFiltrados}
        esAdmin={esAdmin}
        soloOcupados={filtros.soloOcupados}
        onAgendarSlot={(hora) => {
          setFechaForm(filtros.fecha || hoyISO);
          setHoraForm(hora);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onVerDetalle={setTurnoDetalle}
        onAbrirFicha={(t) => {
          setErrorFicha(null);
          setTurnoFicha(t);
        }}
        onEditarTurno={setTurnoEditando}
        onEliminarTurno={(t) => void handleEliminarTurno(t)}
        onCambioRapido={(t, patch) => void handleCambioRapido(t, patch)}
      />

      {turnoDetalle && (
        <div className="modal-backdrop no-print" onClick={() => setTurnoDetalle(null)}>
          <div className="modal-contenido detalle-turno-modal" onClick={(e) => e.stopPropagation()}>
            <h3>Detalle del turno</h3>
            <div className="detalle-turno-lista">
              <div className="detalle-turno-item"><strong>Paciente:</strong><span>{turnoDetalle.nombre}</span></div>
              <div className="detalle-turno-item"><strong>DNI:</strong><span>{turnoDetalle.dni || '-'}</span></div>
              <div className="detalle-turno-item"><strong>Teléfono:</strong><span>{turnoDetalle.telefono || '-'}</span></div>
              <div className="detalle-turno-item"><strong>Profesional:</strong><span>{turnoDetalle.profesional}</span></div>
              <div className="detalle-turno-item"><strong>Prestación:</strong><span>{turnoDetalle.prestacion}</span></div>
              <div className="detalle-turno-item"><strong>Estado:</strong><span>{turnoDetalle.estado}</span></div>
              <div className="detalle-turno-item detalle-turno-observaciones">
                <strong>Observaciones:</strong>
                <span>{turnoDetalle.observaciones || 'Sin observaciones'}</span>
              </div>
            </div>
            <div className="modal-botones">
              <button type="button" className="btn-cancelar" onClick={() => setTurnoDetalle(null)}>
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {turnoEditando && (
        <div className="modal-backdrop no-print" onClick={() => setTurnoEditando(null)}>
          <form className="modal-contenido" onSubmit={(e) => void handleGuardarEdicion(e)} onClick={(e) => e.stopPropagation()}>
            <h3>Editar turno</h3>
            <div className="modal-campo">
              <label>Paciente</label>
              <input value={turnoEditando.nombre} onChange={(e) => setTurnoEditando({ ...turnoEditando, nombre: e.target.value })} required />
            </div>
            <div className="modal-campo">
              <label>Fecha</label>
              <input type="date" value={turnoEditando.fecha} onChange={(e) => setTurnoEditando({ ...turnoEditando, fecha: e.target.value })} required />
            </div>
            <div className="modal-campo">
              <label>Hora</label>
              <input type="time" value={turnoEditando.hora} onChange={(e) => setTurnoEditando({ ...turnoEditando, hora: e.target.value })} required />
            </div>
            <div className="modal-campo">
              <label>Prestación</label>
              <input value={turnoEditando.prestacion} onChange={(e) => setTurnoEditando({ ...turnoEditando, prestacion: e.target.value })} required />
            </div>
            <div className="modal-botones">
              <button type="button" className="btn-cancelar" onClick={() => setTurnoEditando(null)}>
                Cancelar
              </button>
              <button type="submit" className="btn-guardar">
                Guardar cambios
              </button>
            </div>
          </form>
        </div>
      )}

      {turnoFicha && (
        <FichaOdontologicaModal
          turno={turnoFicha}
          fichaInicial={fichaInicialModal}
          guardando={idsOcupados.has(`ficha-turno-${turnoFicha.id}`)}
          error={errorFicha}
          onGuardar={handleGuardarFicha}
          onCerrar={() => setTurnoFicha(null)}
        />
      )}
    </div>
  );
}

export default App;
