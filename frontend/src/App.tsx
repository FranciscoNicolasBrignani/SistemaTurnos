import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  API_BASE,
  AVISOS_TODOS,
  DOS_HORAS_MS,
  DURACIONES_OPCIONES,
  ESTADOS,
  INTERVALO_SYNC_HTTP_MS,
  MEDIOS_PAGO,
} from './constants/agenda';
import { AgendaFiltros, type FiltrosAgendaState } from './features/agenda/AgendaFiltros';
import { AgendaFranjaTable } from './features/agenda/AgendaFranjaTable';
import { TurnoForm } from './features/agenda/TurnoForm';
import { AdminInformesSection } from './features/admin/AdminInformesSection';
import { AdminUsuariosSection } from './features/auth/AdminUsuariosSection';
import { AuthScreen } from './features/auth/AuthScreen';
import { FichaOdontologicaModal } from './features/odontologia/FichaOdontologicaModal';
import { ProfesionalesSection } from './features/profesionales/ProfesionalesSection';
import { RecordatoriosBanner } from './features/recordatorios/RecordatoriosBanner';
import { ApiError } from './services/apiClient';
import { profesionalesService } from './services/profesionalesService';
import { turnosService } from './services/turnosService';
import type {
  AvisoTurno,
  EstadoTurno,
  FichaClinica,
  MedioPago,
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

const construirPatchPaciente = (editado: Turno): Partial<TurnoPayload> => {
  const tieneOs = Boolean(editado.tiene_obra_social);
  return {
    nombre: editado.nombre,
    telefono: editado.telefono,
    dni: editado.dni || '',
    fecha_nacimiento: editado.fecha_nacimiento || '',
    edad: calcularEdad(editado.fecha_nacimiento) ?? editado.edad ?? null,
    tiene_obra_social: tieneOs,
    obra_social: tieneOs ? editado.obra_social || null : null,
    plan: tieneOs ? editado.plan || null : null,
    nro_afiliado: tieneOs ? editado.nro_afiliado || null : null,
    direccion_obra_social: tieneOs ? editado.direccion_obra_social || null : null,
  };
};

const normalizarBusqueda = (valor: unknown): string =>
  normalizarTexto(String(valor ?? '')).replace(/[.\-]/g, '');

const coincideConPaciente = (
  turno: Turno,
  clavesObjetivo: Set<string>,
  dniObjetivo: string
): boolean => {
  if (dniObjetivo && normalizarBusqueda(turno.dni) === dniObjetivo) return true;
  const claveTurno = obtenerClavePaciente(turno.nombre, turno.dni);
  return Boolean(claveTurno && clavesObjetivo.has(claveTurno));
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
  const [syncInformesTick, setSyncInformesTick] = useState(0);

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
  const [claveOriginalEdicion, setClaveOriginalEdicion] = useState<{
    clave: string;
    dni: string;
  }>({ clave: '', dni: '' });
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
    setMensajeExito(null);
    setTurnoDetalle(null);
    setTurnoEditando(null);
    setClaveOriginalEdicion({ clave: '', dni: '' });
    setTurnoFicha(null);
    setSyncInformesTick(0);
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
        if (err instanceof ApiError && err.status === 401) return;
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
        const tokenActual = sesionRef.current?.token;
        if (!tokenActual) return;
        try {
          const msg = JSON.parse(String(ev.data || '{}')) as { evento?: string };
          if (msg.evento === 'turnos_actualizados') {
            void sincronizarTurnos(tokenActual);
            setSyncInformesTick((n) => n + 1);
          } else if (msg.evento === 'profesionales_actualizados') {
            void sincronizarProfesionales(tokenActual);
          }
        } catch {
          void sincronizarTodo(tokenActual, false);
          setSyncInformesTick((n) => n + 1);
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
      if (reconexionRef.current !== null) {
        window.clearTimeout(reconexionRef.current);
        reconexionRef.current = null;
      }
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
        const desdeMs =
          parsearTimestampMs(t.recordatorio_no_pago_desde) ?? local?.registradoEnMs;
        return desdeMs ? ahoraTickMs - desdeMs >= DOS_HORAS_MS : false;
      }),
    [ahoraTickMs, recordatoriosLocales, turnos]
  );

  const abrirModalEdicion = useCallback((turno: Turno) => {
    setClaveOriginalEdicion({
      clave: obtenerClavePaciente(turno.nombre, turno.dni),
      dni: normalizarBusqueda(turno.dni),
    });
    setTurnoEditando({ ...turno });
  }, []);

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
      setSyncInformesTick((n) => n + 1);
      setMensajeExito('Turno agendado.');
    },
    [cerrarSesion, sesion]
  );

  const handleGuardarEdicion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!turnoEditando || !sesion?.token) return;
    const clave = `editar-turno-${turnoEditando.id}`;
    marcarOcupado(clave);
    try {
      const tieneOs = Boolean(turnoEditando.tiene_obra_social);
      const payload = turnoToPayload(turnoEditando, {
        tiene_obra_social: tieneOs,
        obra_social: tieneOs ? turnoEditando.obra_social || null : null,
        plan: tieneOs ? turnoEditando.plan || null : null,
        nro_afiliado: tieneOs ? turnoEditando.nro_afiliado || null : null,
        direccion_obra_social: tieneOs
          ? turnoEditando.direccion_obra_social || null
          : null,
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

      // Propagar datos del paciente a todos sus otros turnos
      const clavesObjetivo = new Set<string>();
      if (claveOriginalEdicion.clave) clavesObjetivo.add(claveOriginalEdicion.clave);
      const claveNueva = obtenerClavePaciente(actualizado.nombre, actualizado.dni);
      if (claveNueva) clavesObjetivo.add(claveNueva);
      const dniObjetivo =
        normalizarBusqueda(actualizado.dni) || claveOriginalEdicion.dni;

      const patchPaciente = construirPatchPaciente(actualizado);
      const hermanos = turnos.filter(
        (t) =>
          t.id !== actualizado.id &&
          coincideConPaciente(t, clavesObjetivo, dniObjetivo)
      );

      let actualizadosExtra: Turno[] = [];
      if (hermanos.length > 0) {
        const resultados = await Promise.allSettled(
          hermanos.map((h) =>
            turnosService.actualizar(
              h.id,
              turnoToPayload(h, patchPaciente),
              sesion.token,
              cerrarSesion
            )
          )
        );
        actualizadosExtra = resultados
          .filter((r): r is PromiseFulfilledResult<Turno> => r.status === 'fulfilled')
          .map((r) => r.value);
      }

      const mapaActualizados = new Map<number, Turno>([
        [actualizado.id, actualizado],
        ...actualizadosExtra.map((t) => [t.id, t] as const),
      ]);

      setTurnos((prev) => prev.map((t) => mapaActualizados.get(t.id) ?? t));
      setSyncInformesTick((n) => n + 1);

      if (actualizado.estado === 'Pago') {
        setRecordatoriosLocales((prev) => {
          const next = { ...prev };
          delete next[String(actualizado.id)];
          return next;
        });
      }
      setTurnoEditando(null);
      setClaveOriginalEdicion({ clave: '', dni: '' });
      setMensajeExito(
        actualizadosExtra.length > 0
          ? `Turno actualizado y datos sincronizados en ${actualizadosExtra.length} turno(s) más.`
          : 'Turno actualizado.'
      );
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
        setSyncInformesTick((n) => n + 1);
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
      if (!sesion?.token) return;
      const clave = `pagar-turno-${turno.id}`;
      marcarOcupado(clave);
      try {
        const payload = turnoToPayload(turno, {
          estado: 'Pago',
          recordatorio_no_pago_desde: null,
          recordatorio_no_pago_descartado: false,
        });
        const actualizado = await turnosService.actualizar(
          turno.id,
          payload,
          sesion.token,
          cerrarSesion
        );
        setTurnos((prev) => prev.map((t) => (t.id === turno.id ? actualizado : t)));
        setSyncInformesTick((n) => n + 1);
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
        setSyncInformesTick((n) => n + 1);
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

      const clavePaciente = obtenerClavePaciente(turnoFicha.nombre, turnoFicha.dni);
      const dniPaciente = normalizarBusqueda(turnoFicha.dni);
      const clavesObjetivo = new Set<string>(clavePaciente ? [clavePaciente] : []);
      const hermanos = turnos.filter(
        (t) =>
          t.id !== turnoFicha.id &&
          coincideConPaciente(t, clavesObjetivo, dniPaciente)
      );

      if (hermanos.length > 0) {
        await Promise.allSettled(
          hermanos.map((h) =>
            turnosService.guardarFicha(h.id, ficha, sesion.token, cerrarSesion)
          )
        );
      }

      await sincronizarTurnos(sesion.token);
      setSyncInformesTick((n) => n + 1);
      setTurnoFicha(null);
      setMensajeExito('Ficha odontológica guardada.');
    } catch (err) {
      setErrorFicha(err instanceof Error ? err.message : 'No se pudo guardar la ficha.');
    } finally {
      liberarOcupado(clave);
    }
  };

  const turnosFiltrados = useMemo(() => {
    const q = normalizarBusqueda(filtros.busqueda);
    return turnos.filter((t) => {
      if (filtros.fecha && !q && t.fecha !== filtros.fecha) return false;
      if (filtros.profesional && t.profesional !== filtros.profesional) return false;
      if (filtros.estado && t.estado !== filtros.estado) return false;
      if (filtros.medioPago && t.medio_pago !== filtros.medioPago) return false;
      if (filtros.aviso && t.aviso !== filtros.aviso) return false;
      if (q) {
        const campos = [
          t.nombre,
          t.dni,
          t.prestacion,
          t.profesional,
          t.obra_social,
        ];
        const hayMatch = campos.some((c) => normalizarBusqueda(c).includes(q));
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
          onClick={() => {
            void sincronizarTodo(sesion.token, true);
            setSyncInformesTick((n) => n + 1);
          }}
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
        onEditarTurno={abrirModalEdicion}
        onEliminarTurno={(t) => void handleEliminarTurno(t)}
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
        onEditarTurno={abrirModalEdicion}
        onEliminarTurno={(t) => void handleEliminarTurno(t)}
      />

      <ProfesionalesSection
        token={sesion.token}
        esAdmin={esAdmin}
        profesionales={profesionales}
        onCerrarSesion={cerrarSesion}
        onActualizado={() => sincronizarProfesionales(sesion.token)}
      />

      {esAdmin && (
        <>
          <AdminInformesSection
            token={sesion.token}
            profesionales={profesionales}
            syncTick={syncInformesTick}
          />
          <AdminUsuariosSection
            token={sesion.token}
            currentUserId={sesion.id}
            onCerrarSesion={cerrarSesion}
          />
        </>
      )}

      {turnoDetalle && (
        <div className="modal-backdrop no-print" onClick={() => setTurnoDetalle(null)}>
          <div
            className="modal-contenido detalle-turno-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <h3>Detalle del turno</h3>
            <div className="detalle-turno-lista">
              <div className="detalle-turno-item">
                <strong>Paciente:</strong>
                <span>{turnoDetalle.nombre}</span>
              </div>
              <div className="detalle-turno-item">
                <strong>DNI:</strong>
                <span>{turnoDetalle.dni || '-'}</span>
              </div>
              <div className="detalle-turno-item">
                <strong>Teléfono:</strong>
                <span>{turnoDetalle.telefono || '-'}</span>
              </div>
              <div className="detalle-turno-item">
                <strong>Profesional:</strong>
                <span>{turnoDetalle.profesional}</span>
              </div>
              <div className="detalle-turno-item">
                <strong>Prestación:</strong>
                <span>{turnoDetalle.prestacion}</span>
              </div>
              <div className="detalle-turno-item">
                <strong>Estado:</strong>
                <span>{turnoDetalle.estado}</span>
              </div>
              <div className="detalle-turno-item">
                <strong>Medio de pago:</strong>
                <span>{turnoDetalle.medio_pago}</span>
              </div>
              <div className="detalle-turno-item">
                <strong>Aviso:</strong>
                <span>{turnoDetalle.aviso}</span>
              </div>
              {turnoDetalle.tiene_obra_social && (
                <div className="detalle-turno-item">
                  <strong>Obra social:</strong>
                  <span>
                    {turnoDetalle.obra_social || '-'}
                    {turnoDetalle.plan ? ` · Plan ${turnoDetalle.plan}` : ''}
                    {turnoDetalle.nro_afiliado ? ` · N° ${turnoDetalle.nro_afiliado}` : ''}
                  </span>
                </div>
              )}
              <div className="detalle-turno-item detalle-turno-observaciones">
                <strong>Observaciones:</strong>
                <span>{turnoDetalle.observaciones || 'Sin observaciones'}</span>
              </div>
            </div>
            <div className="modal-botones">
              <button
                type="button"
                className="btn-cancelar"
                onClick={() => setTurnoDetalle(null)}
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {turnoEditando && (
        <div className="modal-backdrop no-print" onClick={() => setTurnoEditando(null)}>
          <form
            className="modal-contenido"
            onSubmit={(e) => void handleGuardarEdicion(e)}
            onClick={(e) => e.stopPropagation()}
          >
            <h3>Editar turno</h3>
            <div className="modal-campo">
              <label>Paciente</label>
              <input
                value={turnoEditando.nombre}
                onChange={(e) =>
                  setTurnoEditando({ ...turnoEditando, nombre: e.target.value })
                }
                required
              />
            </div>
            <div className="modal-campo">
              <label>DNI</label>
              <input
                value={turnoEditando.dni || ''}
                onChange={(e) =>
                  setTurnoEditando({ ...turnoEditando, dni: e.target.value })
                }
              />
            </div>
            <div className="modal-campo">
              <label>Teléfono</label>
              <input
                value={turnoEditando.telefono || ''}
                onChange={(e) =>
                  setTurnoEditando({ ...turnoEditando, telefono: e.target.value })
                }
              />
            </div>
            <div className="modal-campo">
              <label>Fecha de nacimiento</label>
              <input
                type="date"
                value={turnoEditando.fecha_nacimiento || ''}
                onChange={(e) =>
                  setTurnoEditando({
                    ...turnoEditando,
                    fecha_nacimiento: e.target.value,
                  })
                }
              />
            </div>
            <div className="modal-campo">
              <label>Fecha</label>
              <input
                type="date"
                value={turnoEditando.fecha}
                onChange={(e) =>
                  setTurnoEditando({ ...turnoEditando, fecha: e.target.value })
                }
                required
              />
            </div>
            <div className="modal-campo">
              <label>Hora</label>
              <input
                type="time"
                step={900}
                value={turnoEditando.hora}
                onChange={(e) =>
                  setTurnoEditando({ ...turnoEditando, hora: e.target.value })
                }
                required
              />
            </div>
            <div className="modal-campo">
              <label>Duración</label>
              <select
                value={turnoEditando.duracion_minutos || 30}
                onChange={(e) =>
                  setTurnoEditando({
                    ...turnoEditando,
                    duracion_minutos: Number(e.target.value),
                  })
                }
              >
                {DURACIONES_OPCIONES.map((op) => (
                  <option key={op.minutos} value={op.minutos}>
                    {op.etiqueta}
                  </option>
                ))}
              </select>
            </div>
            <div className="modal-campo">
              <label>Profesional</label>
              <select
                value={turnoEditando.profesional}
                onChange={(e) =>
                  setTurnoEditando({ ...turnoEditando, profesional: e.target.value })
                }
                required
              >
                {profesionales.map((p) => (
                  <option key={p.id} value={p.nombre}>
                    {p.nombre}
                  </option>
                ))}
              </select>
            </div>
            <div className="modal-campo">
              <label>Prestación</label>
              <input
                value={turnoEditando.prestacion}
                onChange={(e) =>
                  setTurnoEditando({ ...turnoEditando, prestacion: e.target.value })
                }
                required
              />
            </div>
            <div className="modal-campo">
              <label>Valor consulta ($)</label>
              <input
                type="number"
                min={0}
                value={turnoEditando.valor}
                onChange={(e) =>
                  setTurnoEditando({
                    ...turnoEditando,
                    valor: Number(e.target.value) || 0,
                  })
                }
              />
            </div>
            {esAdmin && (
              <div className="modal-campo">
                <label>Pago profesional ($)</label>
                <input
                  type="number"
                  min={0}
                  value={turnoEditando.pago_profesional}
                  onChange={(e) =>
                    setTurnoEditando({
                      ...turnoEditando,
                      pago_profesional: Number(e.target.value) || 0,
                    })
                  }
                />
              </div>
            )}
            <div className="modal-campo">
              <label>Estado</label>
              <select
                value={turnoEditando.estado}
                onChange={(e) =>
                  setTurnoEditando({
                    ...turnoEditando,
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
            </div>
            <div className="modal-campo">
              <label>Medio de pago</label>
              <select
                value={turnoEditando.medio_pago}
                onChange={(e) =>
                  setTurnoEditando({
                    ...turnoEditando,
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
            </div>
            <div className="modal-campo">
              <label>Aviso</label>
              <select
                value={turnoEditando.aviso}
                onChange={(e) =>
                  setTurnoEditando({
                    ...turnoEditando,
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
            </div>
            <div className="modal-campo">
              <label>
                <input
                  type="checkbox"
                  checked={Boolean(turnoEditando.tiene_obra_social)}
                  onChange={(e) =>
                    setTurnoEditando({
                      ...turnoEditando,
                      tiene_obra_social: e.target.checked,
                    })
                  }
                />{' '}
                Obra social
              </label>
            </div>
            {turnoEditando.tiene_obra_social && (
              <>
                <div className="modal-campo">
                  <label>Obra social</label>
                  <input
                    value={turnoEditando.obra_social || ''}
                    onChange={(e) =>
                      setTurnoEditando({
                        ...turnoEditando,
                        obra_social: e.target.value,
                      })
                    }
                  />
                </div>
                <div className="modal-campo">
                  <label>Plan</label>
                  <input
                    value={turnoEditando.plan || ''}
                    onChange={(e) =>
                      setTurnoEditando({ ...turnoEditando, plan: e.target.value })
                    }
                  />
                </div>
                <div className="modal-campo">
                  <label>N° afiliado</label>
                  <input
                    value={turnoEditando.nro_afiliado || ''}
                    onChange={(e) =>
                      setTurnoEditando({
                        ...turnoEditando,
                        nro_afiliado: e.target.value,
                      })
                    }
                  />
                </div>
              </>
            )}
            <div className="modal-campo">
              <label>Observaciones</label>
              <textarea
                rows={2}
                value={turnoEditando.observaciones || ''}
                onChange={(e) =>
                  setTurnoEditando({
                    ...turnoEditando,
                    observaciones: e.target.value,
                  })
                }
              />
            </div>
            <div className="modal-botones">
              <button
                type="button"
                className="btn-cancelar"
                onClick={() => setTurnoEditando(null)}
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="btn-guardar"
                disabled={idsOcupados.has(`editar-turno-${turnoEditando.id}`)}
              >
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
