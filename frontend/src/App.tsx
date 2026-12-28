import React, { useCallback, useEffect, useMemo, useState } from 'react';
import './styles.css';

const MEDIOS_PAGO = [
  'Efectivo',
  'Debito',
  'Transferencia',
  'QR',
  'Tarjeta',
  'Fava',
] as const;

const ESTADOS = [
  'Pago',
  'Falta pagar',
  'Completar pago',
  'Reprogramar',
  'Turno libre',
  'Prevencion',
] as const;

const AVISOS_ALTA = ['Confirmado', 'Por confirmar'] as const;

const AVISOS_TODOS = [
  'Confirmado',
  'Por confirmar',
  'No responde',
  'Presupuesto',
  'Mandar seguimiento',
  'Seguimiento enviado',
  'Fava',
  'Consulta',
  'Mandar recordatorio',
  'Prox turno',
  'Recordatorio enviado',
  'Reagendado',
  'Confirmo',
  'Falto',
  'Reagendar',
] as const;

const DURACIONES_OPCIONES = [
  { minutos: 15, etiqueta: '15 minutos' },
  { minutos: 20, etiqueta: '20 minutos' },
  { minutos: 30, etiqueta: '30 minutos' },
  { minutos: 45, etiqueta: '45 minutos' },
  { minutos: 60, etiqueta: '1 hora' },
  { minutos: 90, etiqueta: '1 hora y media' },
  { minutos: 75, etiqueta: '1 hora y cuarto' },
  { minutos: 120, etiqueta: '2 horas' },
] as const;

const DIAS_SEMANA_CORTOS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'] as const;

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
] as const;

const SLOTS_MANANA = [
  '09:00',
  '09:30',
  '10:00',
  '10:30',
  '11:00',
  '11:30',
  '12:00',
  '12:30',
] as const;

const SLOTS_TARDE = [
  '13:00',
  '13:30',
  '14:00',
  '14:30',
  '15:00',
  '15:30',
  '16:00',
  '16:30',
  '17:00',
  '17:30',
  '18:00',
  '18:30',
] as const;

const DIENTES_ADULTOS_SUP_DER = ['18', '17', '16', '15', '14', '13', '12', '11'];
const DIENTES_ADULTOS_SUP_IZQ = ['21', '22', '23', '24', '25', '26', '27', '28'];
const DIENTES_ADULTOS_INF_DER = ['48', '47', '46', '45', '44', '43', '42', '41'];
const DIENTES_ADULTOS_INF_IZQ = ['31', '32', '33', '34', '35', '36', '37', '38'];

const DIENTES_NINOS_SUP_DER = ['55', '54', '53', '52', '51'];
const DIENTES_NINOS_SUP_IZQ = ['61', '62', '63', '64', '65'];
const DIENTES_NINOS_INF_DER = ['85', '84', '83', '82', '81'];
const DIENTES_NINOS_INF_IZQ = ['71', '72', '73', '74', '75'];

const RAW_API_URL =
  (import.meta as unknown as { env?: Record<string, string | undefined> }).env
    ?.VITE_API_URL || 'https://agenda-consultorio-api-9hcl.onrender.com';

const API_BASE = RAW_API_URL.replace(/\/+$/, '');
const DOS_HORAS_MS = 2 * 60 * 60 * 1000;
const INTERVALO_SYNC_HTTP_MS = 10000;
const STORAGE_RECORDATORIOS_KEY = 'recordatorios_falta_pago_v1';
const STORAGE_SESION_KEY = 'agenda_sesion_usuario_v1';

type MedioPago = (typeof MEDIOS_PAGO)[number];
type EstadoTurno = (typeof ESTADOS)[number];
type AvisoAlta = (typeof AVISOS_ALTA)[number];
type AvisoTurno = (typeof AVISOS_TODOS)[number];
type RolUsuario = 'admin' | 'recepcion';
type EstadoAprobacion = 'pendiente' | 'aprobado' | 'rechazado';
type CaraDiente = 'top' | 'bottom' | 'left' | 'right' | 'center';
type EstadoCara = '' | 'caries' | 'arreglado' | 'ausente';

interface FichaClinica {
  odontograma: Record<string, Partial<Record<CaraDiente, EstadoCara>>>;
  diagnostico: string;
  notas_doctor: string;
  matricula: string;
  fecha_ficha: string;
}

interface UsuarioSesion {
  id: number;
  nombre: string;
  email: string;
  rol: RolUsuario;
  token: string;
}

interface UsuarioSistema {
  id: number;
  nombre: string;
  email: string;
  rol: RolUsuario | string;
  estado_aprobacion?: EstadoAprobacion;
  creado_en?: string;
}

interface FranjaHoraria {
  desde: string;
  hasta: string;
}

type DisponibilidadPorFecha = Record<string, FranjaHoraria[]>;

interface Turno {
  id: number;
  nombre: string;
  telefono: string;
  fecha: string;
  hora: string;
  duracion_minutos: number;
  profesional: string;
  prestacion: string;
  valor: number;
  pago_profesional: number;
  medio_pago: MedioPago;
  estado: EstadoTurno;
  aviso: AvisoTurno;
  observaciones?: string;
  dni?: string;
  fecha_nacimiento?: string;
  edad?: number | null;
  tiene_obra_social?: boolean;
  obra_social?: string | null;
  plan?: string | null;
  nro_afiliado?: string | null;
  direccion_obra_social?: string | null;
  ficha_clinica?: FichaClinica | null;
  creado_por_id?: number | null;
  creado_por_nombre?: string | null;
  creado_en?: string | null;
  editado_por_nombre?: string | null;
}

interface Profesional {
  id: number;
  nombre: string;
  especialidad: string;
  telefono: string;
  disponibilidad_por_fecha: DisponibilidadPorFecha;
  dias_trabajo: string[];
}

interface RegistroRecordatorio {
  turnoId: number;
  registradoEnMs: number;
  descartado: boolean;
}

type FilaFranja =
  | {
      tipo: 'turno';
      key: string;
      ordenMin: number;
      turno: Turno;
    }
  | {
      tipo: 'slot';
      key: string;
      ordenMin: number;
      slot: string;
      ocupadoReal: boolean;
    };

const obtenerClavePaciente = (nombre?: string, dni?: string): string => {
  const dniLimpio = (dni || '').trim().toLowerCase();
  if (dniLimpio) return `dni:${dniLimpio}`;
  const nombreLimpio = (nombre || '').trim().toLowerCase();
  return nombreLimpio ? `nom:${nombreLimpio}` : '';
};

const formatearErrorApi = (detail: unknown, fallback: string): string => {
  if (typeof detail === 'string' && detail.trim()) {
    return detail;
  }
  if (Array.isArray(detail) && detail.length > 0) {
    const mensajes = detail
      .map((item) => {
        if (typeof item === 'string') return item;
        if (item && typeof item === 'object' && 'msg' in item) {
          const campo =
            'loc' in item && Array.isArray(item.loc)
              ? item.loc[item.loc.length - 1]
              : '';
          return campo ? `${String(campo)}: ${String(item.msg)}` : String(item.msg);
        }
        return '';
      })
      .filter(Boolean);
    if (mensajes.length > 0) return mensajes.join(' · ');
  }
  if (detail && typeof detail === 'object' && 'msg' in detail) {
    return String((detail as { msg?: unknown }).msg || fallback);
  }
  return fallback;
};

const slugClase = (texto: string): string =>
  texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const construirFechaISO = (anio: number, mes0: number, dia: number): string => {
  const m = String(mes0 + 1).padStart(2, '0');
  const d = String(dia).padStart(2, '0');
  return `${anio}-${m}-${d}`;
};

const obtenerHoyISO = (): string => {
  const hoy = new Date();
  return construirFechaISO(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
};

const horaAMinutos = (horaStr: string): number => {
  const [h, m] = horaStr.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
};

const minutosAHora = (totalMin: number): string => {
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};

const formatearRangoHorario = (horaInicio: string, duracionMin: number): string => {
  const inicioMin = horaAMinutos(horaInicio);
  const finMin = inicioMin + (duracionMin || 30);
  return `${horaInicio} - ${minutosAHora(finMin)} hs`;
};

const formatearDuracion = (duracionMin: number): string => {
  const mins = duracionMin || 30;
  const encontrada = DURACIONES_OPCIONES.find((op) => op.minutos === mins);
  if (encontrada) {
    return encontrada.etiqueta;
  }
  if (mins >= 60) {
    const horasNum = mins / 60;
    const horasFormateadas = Number.isInteger(horasNum)
      ? `${horasNum} ${horasNum === 1 ? 'hora' : 'horas'}`
      : `${horasNum.toLocaleString('es-AR', { maximumFractionDigits: 2 })} horas`;
    return `${mins} minutos (${horasFormateadas})`;
  }
  return `${mins} minutos`;
};

const formatearDuracionDetalle = (duracionMin: number): string => {
  const mins = duracionMin || 30;
  const etiqueta = formatearDuracion(mins);
  if (mins >= 60) {
    return `${mins} minutos (${etiqueta})`;
  }
  return etiqueta;
};

const formatearFecha = (fechaISO: string): string => {
  if (!fechaISO) return '';
  const partes = fechaISO.split('-');
  if (partes.length !== 3) return fechaISO;
  const [anio, mes, dia] = partes;
  return `${dia}/${mes}/${anio}`;
};

const calcularEdad = (fechaNac?: string): number | null => {
  if (!fechaNac) return null;
  const partes = fechaNac.split('-').map(Number);
  if (partes.length !== 3) return null;
  const [anio, mes, dia] = partes;
  if (!anio || !mes || !dia) return null;

  const hoy = new Date();
  let edad = hoy.getFullYear() - anio;
  const mesDif = hoy.getMonth() + 1 - mes;
  if (mesDif < 0 || (mesDif === 0 && hoy.getDate() < dia)) {
    edad--;
  }
  return edad >= 0 ? edad : null;
};

const formatearMoneda = (monto: number): string => {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0,
  }).format(Number.isFinite(monto) ? monto : 0);
};

const formatearFranjasDia = (franjas?: FranjaHoraria[]): string => {
  if (!franjas || franjas.length === 0) return 'Sin horario asignado';
  return franjas.map((f) => `${f.desde} a ${f.hasta} hs`).join(' · ');
};

const leerSesionStorage = (): UsuarioSesion | null => {
  try {
    const raw = window.localStorage.getItem(STORAGE_SESION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && parsed.token && parsed.nombre ? parsed : null;
  } catch {
    return null;
  }
};

const guardarSesionStorage = (sesion: UsuarioSesion | null) => {
  try {
    if (sesion) {
      window.localStorage.setItem(STORAGE_SESION_KEY, JSON.stringify(sesion));
    } else {
      window.localStorage.removeItem(STORAGE_SESION_KEY);
    }
  } catch (error) {
    console.error('Error al guardar sesión:', error);
  }
};

const leerRecordatoriosStorage = (): Record<string, RegistroRecordatorio> => {
  try {
    const raw = window.localStorage.getItem(STORAGE_RECORDATORIOS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

const guardarRecordatoriosStorage = (data: Record<string, RegistroRecordatorio>) => {
  try {
    window.localStorage.setItem(STORAGE_RECORDATORIOS_KEY, JSON.stringify(data));
  } catch (error) {
    console.error('No se pudieron guardar los recordatorios en localStorage:', error);
  }
};

const construirUrlWhatsApp = (telefonoRaw: string, turno: Turno): string => {
  const digitos = (telefonoRaw || '').replace(/\D+/g, '');
  const telefonoNormalizado = digitos.startsWith('549')
    ? digitos
    : digitos.startsWith('54')
      ? `549${digitos.slice(2)}`
      : digitos
        ? `549${digitos}`
        : '';

  const texto = `Hola ${turno.nombre}, te escribimos desde recepción por tu turno del ${formatearFecha(
    turno.fecha
  )} a las ${turno.hora} hs (${turno.prestacion || 'consulta'}). Vimos que figura pendiente de pago (${formatearMoneda(
    turno.valor
  )}). ¿Podés confirmarnos o enviarnos el comprobante?`;

  if (!telefonoNormalizado) {
    return `https://wa.me/?text=${encodeURIComponent(texto)}`;
  }
  return `https://wa.me/${telefonoNormalizado}?text=${encodeURIComponent(texto)}`;
};

const validarDisponibilidadPorFecha = (
  disp: DisponibilidadPorFecha
): string | null => {
  for (const [fechaISO, franjas] of Object.entries(disp)) {
    if (!franjas || franjas.length === 0) {
      return `El día ${formatearFecha(fechaISO)} no tiene franjas horarias cargadas.`;
    }
    for (const f of franjas) {
      const dMin = horaAMinutos(f.desde);
      const hMin = horaAMinutos(f.hasta);
      if (hMin <= dMin) {
        return `En el día ${formatearFecha(fechaISO)}, la hora de salida (${f.hasta}) debe ser mayor a la de inicio (${f.desde}).`;
      }
      if (dMin < 9 * 60 || hMin > 19 * 60) {
        return `En el día ${formatearFecha(fechaISO)}, los horarios deben estar entre las 09:00 y las 19:00.`;
      }
    }
  }
  return null;
};

const validarFechaYHora = (
  fechaStr: string,
  horaStr: string,
  duracionMin: number,
  profConfig?: Profesional
): string | null => {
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

  const inicioMin = horas * 60 + minutos;
  const finMin = inicioMin + (duracionMin || 30);
  const enManana = inicioMin >= 9 * 60 && inicioMin < 13 * 60;
  const enTarde = inicioMin >= 13 * 60 && inicioMin < 19 * 60;

  if (!enManana && !enTarde) {
    return 'El turno debe iniciar entre las 09:00 y las 13:00 (mañana) o entre las 13:00 y las 19:00 (tarde).';
  }

  if (enManana && finMin > 13 * 60) {
    return 'En el turno mañana la consulta no puede extenderse más allá de las 13:00.';
  }

  if (enTarde && finMin > 19 * 60) {
    return 'En el turno tarde la consulta no puede extenderse más allá de las 19:00 (cierre).';
  }

  if (profConfig) {
    const franjasDia = profConfig.disponibilidad_por_fecha?.[fechaStr];
    const tieneConfiguracion =
      Object.keys(profConfig.disponibilidad_por_fecha || {}).length > 0 ||
      profConfig.dias_trabajo.length > 0;

    if (tieneConfiguracion && (!franjasDia || franjasDia.length === 0)) {
      return `${profConfig.nombre} no tiene horarios asignados para el día ${formatearFecha(fechaStr)}.`;
    }

    if (franjasDia && franjasDia.length > 0) {
      const entraEnAlgunaFranja = franjasDia.some((f) => {
        const dMin = horaAMinutos(f.desde);
        const hMin = horaAMinutos(f.hasta);
        return inicioMin >= dMin && finMin <= hMin;
      });

      if (!entraEnAlgunaFranja) {
        return `${profConfig.nombre} el ${formatearFecha(fechaStr)} está disponible de: ${formatearFranjasDia(franjasDia)}.`;
      }
    }
  }

  return null;
};

function App() {
  const hoyDate = useMemo(() => new Date(), []);
  const hoyISO = useMemo(() => obtenerHoyISO(), []);

  // Autenticación y sesión
  const [sesion, setSesion] = useState<UsuarioSesion | null>(() => leerSesionStorage());
  const [modoAuth, setModoAuth] = useState<'login' | 'register'>('login');
  const [authNombre, setAuthNombre] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authAviso, setAuthAviso] = useState<string | null>(null);
  const [cargandoAuth, setCargandoAuth] = useState(false);

  const esAdmin = sesion?.rol === 'admin';

  // Gestión de usuarios (exclusiva admin)
  const [usuariosAdmin, setUsuariosAdmin] = useState<UsuarioSistema[]>([]);
  const [cargandoUsuariosAdmin, setCargandoUsuariosAdmin] = useState(false);

  const [turnos, setTurnos] = useState<Turno[]>([]);
  const [profesionales, setProfesionales] = useState<Profesional[]>([]);
  const [syncActiva, setSyncActiva] = useState(false);

  const [mensajeAccion, setMensajeAccion] = useState<string>('');
  const [idsOcupados, setIdsOcupados] = useState<Set<string>>(new Set());

  const [registrosRecordatorio, setRegistrosRecordatorio] = useState<
    Record<string, RegistroRecordatorio>
  >(() => leerRecordatoriosStorage());
  const [ahoraTickMs, setAhoraTickMs] = useState<number>(() => Date.now());

  // Formulario de nuevo turno
  const [nombre, setNombre] = useState('');
  const [telefono, setTelefono] = useState('');
  const [profesional, setProfesional] = useState('');
  const [prestacion, setPrestacion] = useState('');
  const [duracionMinutos, setDuracionMinutos] = useState<number>(30);
  const [valor, setValor] = useState<string>('');
  const [pagoProfesional, setPagoProfesional] = useState<string>('');
  const [medioPago, setMedioPago] = useState<MedioPago>('Efectivo');
  const [estado, setEstado] = useState<EstadoTurno>('Falta pagar');
  const [aviso, setAviso] = useState<AvisoAlta>('Por confirmar');
  const [observaciones, setObservaciones] = useState('');
  const [fecha, setFecha] = useState<string>(hoyISO);
  const [hora, setHora] = useState<string>('09:00');
  const [dni, setDni] = useState('');
  const [fechaNacimiento, setFechaNacimiento] = useState('');
  const [tieneObraSocial, setTieneObraSocial] = useState(false);
  const [obraSocial, setObraSocial] = useState('');
  const [plan, setPlan] = useState('');
  const [nroAfiliado, setNroAfiliado] = useState('');
  const [direccionObraSocial, setDireccionObraSocial] = useState('');

  const edadCalculadaNuevo = useMemo(
    () => calcularEdad(fechaNacimiento),
    [fechaNacimiento]
  );

  // Profesional
  const [mostrarFormProfesional, setMostrarFormProfesional] = useState(false);
  const [profNombre, setProfNombre] = useState('');
  const [profEspecialidad, setProfEspecialidad] = useState('');
  const [profTelefono, setProfTelefono] = useState('');
  const [dispPorFecha, setDispPorFecha] = useState<DisponibilidadPorFecha>({
    [hoyISO]: [{ desde: '09:00', hasta: '13:30' }],
  });
  const [fechaActivaEdicion, setFechaActivaEdicion] = useState<string>(hoyISO);
  const [nuevaDesde, setNuevaDesde] = useState('09:00');
  const [nuevaHasta, setNuevaHasta] = useState('13:00');
  const [editandoProfId, setEditandoProfId] = useState<number | null>(null);
  const [mesCalendario, setMesCalendario] = useState<{ anio: number; mes0: number }>({
    anio: hoyDate.getFullYear(),
    mes0: hoyDate.getMonth(),
  });

  const [profesionalCalendarioId, setProfesionalCalendarioId] = useState<number | null>(
    null
  );
  const [fechaConsultadaProf, setFechaConsultadaProf] = useState<string | null>(null);
  const [mesVistaProf, setMesVistaProf] = useState<{ anio: number; mes0: number }>({
    anio: hoyDate.getFullYear(),
    mes0: hoyDate.getMonth(),
  });

  // Filtros de agenda
  const [filtroPaciente, setFiltroPaciente] = useState<string>('');
  const [fechaTabla, setFechaTabla] = useState<string>(hoyISO);
  const [profesionalTabla, setProfesionalTabla] = useState<string>('TODOS');
  const [verTodasFechasProfesional, setVerTodasFechasProfesional] = useState<boolean>(false);
  const [filtroMedioPago, setFiltroMedioPago] = useState<string>('TODOS');
  const [filtroEstado, setFiltroEstado] = useState<string>('TODOS');
  const [filtroAviso, setFiltroAviso] = useState<string>('TODOS');
  const [filtroRecepcionista, setFiltroRecepcionista] = useState<string>('TODOS');

  const [modalAbierto, setModalAbierto] = useState(false);
  const [turnoEditando, setTurnoEditando] = useState<Turno | null>(null);
  const [turnoViendoDetalle, setTurnoViendoDetalle] = useState<Turno | null>(null);

  // Modal Ficha Odontológica (Dental Axis)
  const [turnoFicha, setTurnoFicha] = useState<Turno | null>(null);
  const [fichaDraft, setFichaDraft] = useState<FichaClinica>({
    odontograma: {},
    diagnostico: '',
    notas_doctor: '',
    matricula: '',
    fecha_ficha: hoyISO,
  });

  const [mensajeError, setMensajeError] = useState<string | null>(null);
  const [mensajeExito, setMensajeExito] = useState<string | null>(null);

  const marcarOcupado = useCallback((clave: string, mensaje: string) => {
    setMensajeAccion(mensaje);
    setIdsOcupados((prev) => {
      const next = new Set(prev);
      next.add(clave);
      return next;
    });
  }, []);

  const liberarOcupado = useCallback((clave: string) => {
    setIdsOcupados((prev) => {
      const next = new Set(prev);
      next.delete(clave);
      setMensajeAccion((actual) => (next.size === 0 ? '' : actual));
      return next;
    });
  }, []);

  const authHeaders = useMemo((): Record<string, string> => {
    return sesion?.token ? { Authorization: `Bearer ${sesion.token}` } : {};
  }, [sesion]);

  const cerrarSesion = useCallback(() => {
    guardarSesionStorage(null);
    setSesion(null);
    setTurnos([]);
    setProfesionales([]);
    setUsuariosAdmin([]);
    setFiltroPaciente('');
    setVerTodasFechasProfesional(false);
    setFiltroRecepcionista('TODOS');
    setAuthError(null);
    setMensajeAccion('');
    setIdsOcupados(new Set());
  }, []);

  const obtenerTurnos = useCallback(
    async (tokenOverride?: string): Promise<Turno[]> => {
      const token = tokenOverride || sesion?.token;
      if (!token) return [];
      try {
        const response = await fetch(`${API_BASE}/turnos`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (response.status === 401) {
          cerrarSesion();
          return [];
        }
        const data = await response.json();
        const lista = Array.isArray(data) ? data : [];
        setTurnos(lista);
        return lista;
      } catch (error) {
        console.error('Error con la carga de turnos', error);
        return [];
      }
    },
    [sesion?.token, cerrarSesion]
  );

  const obtenerProfesionales = useCallback(
    async (tokenOverride?: string) => {
      const token = tokenOverride || sesion?.token;
      if (!token) return;
      try {
        const response = await fetch(`${API_BASE}/profesionales`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (response.status === 401) {
          cerrarSesion();
          return;
        }
        const data = await response.json();
        setProfesionales(Array.isArray(data) ? data : []);
      } catch (error) {
        console.error('Error con la carga de profesionales', error);
      }
    },
    [sesion?.token, cerrarSesion]
  );

  const obtenerUsuariosAdmin = useCallback(
    async (tokenOverride?: string, rolOverride?: RolUsuario) => {
      const token = tokenOverride || sesion?.token;
      const rolActual = rolOverride || sesion?.rol;
      if (!token || rolActual !== 'admin') return;
      setCargandoUsuariosAdmin(true);
      try {
        const response = await fetch(`${API_BASE}/admin/usuarios`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (response.status === 401) {
          cerrarSesion();
          return;
        }
        const data = await response.json().catch(() => []);
        if (response.ok && Array.isArray(data)) {
          setUsuariosAdmin(data);
        }
      } catch (error) {
        console.error('Error al cargar usuarios para administración:', error);
      } finally {
        setCargandoUsuariosAdmin(false);
      }
    },
    [sesion?.token, sesion?.rol, cerrarSesion]
  );

  useEffect(() => {
    if (!sesion?.token) return;
    obtenerTurnos(sesion.token);
    obtenerProfesionales(sesion.token);
    if (sesion.rol === 'admin') {
      obtenerUsuariosAdmin(sesion.token, sesion.rol);
    }
  }, [sesion?.token, sesion?.rol, obtenerTurnos, obtenerProfesionales, obtenerUsuariosAdmin]);

  useEffect(() => {
    if (!sesion?.token) {
      setSyncActiva(false);
      return;
    }

    setSyncActiva(true);
    const intervaloSync = window.setInterval(() => {
      obtenerTurnos(sesion.token);
      obtenerProfesionales(sesion.token);
      if (sesion.rol === 'admin') {
        obtenerUsuariosAdmin(sesion.token, sesion.rol);
      }
    }, INTERVALO_SYNC_HTTP_MS);

    return () => {
      window.clearInterval(intervaloSync);
      setSyncActiva(false);
    };
  }, [
    sesion?.token,
    sesion?.rol,
    obtenerTurnos,
    obtenerProfesionales,
    obtenerUsuariosAdmin,
  ]);

  useEffect(() => {
    guardarRecordatoriosStorage(registrosRecordatorio);
  }, [registrosRecordatorio]);

  useEffect(() => {
    const intervalo = window.setInterval(() => {
      setAhoraTickMs(Date.now());
    }, 30000);
    return () => window.clearInterval(intervalo);
  }, []);

  useEffect(() => {
    if (!mensajeExito) return;
    const timer = window.setTimeout(() => {
      setMensajeExito(null);
    }, 4000);
    return () => window.clearTimeout(timer);
  }, [mensajeExito]);

  // Mapa consolidado de ficha única por paciente
  const fichasPorPaciente = useMemo(() => {
    const mapa = new Map<string, FichaClinica>();

    const ordenados = [...turnos].sort((a, b) => {
      const cmpFecha = a.fecha.localeCompare(b.fecha);
      if (cmpFecha !== 0) return cmpFecha;
      const cmpHora = (a.hora || '').localeCompare(b.hora || '');
      if (cmpHora !== 0) return cmpHora;
      return a.id - b.id;
    });

    for (const t of ordenados) {
      if (!t.ficha_clinica) continue;
      const clave = obtenerClavePaciente(t.nombre, t.dni);
      if (!clave) continue;
      const prev = mapa.get(clave);
      mapa.set(clave, prev ? { ...prev, ...t.ficha_clinica } : t.ficha_clinica);
    }

    return mapa;
  }, [turnos]);

  const obtenerFichaPaciente = useCallback(
    (turno: Turno): FichaClinica | null => {
      const clave = obtenerClavePaciente(turno.nombre, turno.dni);
      return (clave && fichasPorPaciente.get(clave)) || turno.ficha_clinica || null;
    },
    [fichasPorPaciente]
  );

  const abrirFichaClinica = (turno: Turno) => {
    setMensajeError(null);
    setTurnoFicha(turno);
    const fichaBase = obtenerFichaPaciente(turno);
    setFichaDraft(
      fichaBase
        ? {
            odontograma: { ...(fichaBase.odontograma || {}) },
            diagnostico: fichaBase.diagnostico || '',
            notas_doctor: fichaBase.notas_doctor || '',
            matricula: fichaBase.matricula || '',
            fecha_ficha: fichaBase.fecha_ficha || turno.fecha || hoyISO,
          }
        : {
            odontograma: {},
            diagnostico: '',
            notas_doctor: '',
            matricula: '',
            fecha_ficha: turno.fecha || hoyISO,
          }
    );
  };

  const alternarCaraDiente = (pieza: string, cara: CaraDiente) => {
    const orden: EstadoCara[] = ['', 'caries', 'arreglado', 'ausente'];
    setFichaDraft((prev) => {
      const actualPieza = prev.odontograma[pieza] || {};
      const actualEstado = actualPieza[cara] || '';
      const siguiente = orden[(orden.indexOf(actualEstado) + 1) % orden.length];
      return {
        ...prev,
        odontograma: {
          ...prev.odontograma,
          [pieza]: { ...actualPieza, [cara]: siguiente },
        },
      };
    });
  };

  const guardarFichaClinica = async () => {
    if (!turnoFicha) return;
    const clave = `ficha-turno-${turnoFicha.id}`;
    if (idsOcupados.has(clave)) return;

    setMensajeError(null);
    marcarOcupado(clave, `Guardando ficha odontológica de ${turnoFicha.nombre}...`);
    try {
      const response = await fetch(`${API_BASE}/turnos/${turnoFicha.id}/ficha`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify(fichaDraft),
      });
      if (response.ok) {
        const clavePaciente = obtenerClavePaciente(turnoFicha.nombre, turnoFicha.dni);
        if (clavePaciente) {
          setTurnos((prev) =>
            prev.map((t) =>
              obtenerClavePaciente(t.nombre, t.dni) === clavePaciente
                ? { ...t, ficha_clinica: { ...fichaDraft } }
                : t
            )
          );
        }
        setMensajeExito(`Ficha odontológica de ${turnoFicha.nombre} guardada.`);
        setTurnoFicha(null);
        await obtenerTurnos();
      } else {
        const errData = await response.json().catch(() => null);
        setMensajeError(
          formatearErrorApi(errData?.detail, 'No se pudo guardar la ficha.')
        );
      }
    } catch {
      setMensajeError('No se pudo conectar con el servidor.');
    } finally {
      liberarOcupado(clave);
    }
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cargandoAuth) return;
    setAuthError(null);
    setAuthAviso(null);
    setCargandoAuth(true);

    const url =
      modoAuth === 'login' ? `${API_BASE}/auth/login` : `${API_BASE}/auth/register`;

    const usuarioIngresado = authEmail.trim();
    const payload =
      modoAuth === 'login'
        ? { username: usuarioIngresado, password: authPassword }
        : {
            nombre: authNombre.trim(),
            email: usuarioIngresado,
            password: authPassword,
            rol: 'recepcion',
          };

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await response.json().catch(() => null);

      if (!response.ok) {
        setAuthError(
          formatearErrorApi(
            data?.detail,
            'No se pudo iniciar sesión o registrar. Revisá los datos.'
          )
        );
        setCargandoAuth(false);
        return;
      }

      if (modoAuth === 'register') {
        setAuthAviso(
          data?.message ||
            'Solicitud enviada. El administrador debe aprobar tu cuenta antes de iniciar sesión.'
        );
        setAuthPassword('');
        setAuthNombre('');
        setModoAuth('login');
        setCargandoAuth(false);
        return;
      }

      if (!data?.access_token) {
        setAuthError(
          data?.message ||
            'Tu cuenta aún no tiene acceso habilitado. Consultá con el administrador.'
        );
        setCargandoAuth(false);
        return;
      }

      const nuevaSesion: UsuarioSesion = {
        id: data.usuario?.id ?? 0,
        nombre: data.usuario?.nombre ?? (authNombre.trim() || usuarioIngresado),
        email: data.usuario?.email ?? usuarioIngresado,
        rol: data.usuario?.rol === 'admin' ? 'admin' : 'recepcion',
        token: data.access_token,
      };

      guardarSesionStorage(nuevaSesion);
      setSesion(nuevaSesion);
      setAuthPassword('');
      setAuthNombre('');
    } catch (error) {
      console.error('Error en autenticación:', error);
      setAuthError('No se pudo conectar con el servidor.');
    } finally {
      setCargandoAuth(false);
    }
  };

  const gestionarUsuarioAdmin = async (
    userId: number,
    accion: 'aprobar' | 'rechazar' | 'eliminar'
  ) => {
    const claveOp = `${accion}-usuario-${userId}`;
    if (idsOcupados.has(claveOp)) return;

    setMensajeError(null);
    setMensajeExito(null);

    const etiquetaAccion =
      accion === 'aprobar'
        ? 'Aprobando usuario...'
        : accion === 'rechazar'
          ? 'Rechazando usuario...'
          : 'Eliminando usuario...';
    marcarOcupado(claveOp, etiquetaAccion);

    const url =
      accion === 'eliminar'
        ? `${API_BASE}/admin/usuarios/${userId}`
        : `${API_BASE}/admin/usuarios/${userId}/${accion}`;
    const method = accion === 'eliminar' ? 'DELETE' : 'POST';

    try {
      const response = await fetch(url, {
        method,
        headers: { ...authHeaders },
      });
      const data = await response.json().catch(() => null);

      if (!response.ok) {
        setMensajeError(
          formatearErrorApi(
            data?.detail,
            'No se pudo actualizar el estado del usuario.'
          )
        );
        return;
      }

      setMensajeExito(
        accion === 'aprobar'
          ? 'Usuario aprobado. Ya puede iniciar sesión.'
          : accion === 'rechazar'
            ? 'Solicitud de usuario rechazada.'
            : 'Usuario eliminado.'
      );
      await obtenerUsuariosAdmin();
    } catch (error) {
      console.error('Error al gestionar usuario:', error);
      setMensajeError('No se pudo conectar con el servidor.');
    } finally {
      liberarOcupado(claveOp);
    }
  };

  const registrarRecordatorioNoPago = (turnoId: number, registradoEnMs = Date.now()) => {
    setRegistrosRecordatorio((prev) => ({
      ...prev,
      [String(turnoId)]: {
        turnoId,
        registradoEnMs,
        descartado: false,
      },
    }));
  };

  const eliminarRecordatorioTurno = (turnoId: number) => {
    setRegistrosRecordatorio((prev) => {
      const copia = { ...prev };
      delete copia[String(turnoId)];
      return copia;
    });
  };

  const descartarRecordatorioTurno = (turnoId: number) => {
    setRegistrosRecordatorio((prev) => {
      const actual = prev[String(turnoId)];
      if (!actual) return prev;
      return {
        ...prev,
        [String(turnoId)]: {
          ...actual,
          descartado: true,
        },
      };
    });
  };

  const recordatoriosPendientes2Horas = useMemo(() => {
    return turnos.filter((t) => {
      if (t.estado !== 'Falta pagar') return false;
      const reg = registrosRecordatorio[String(t.id)];
      if (!reg || reg.descartado) return false;
      return ahoraTickMs - reg.registradoEnMs >= DOS_HORAS_MS;
    });
  }, [turnos, registrosRecordatorio, ahoraTickMs]);

  const marcarTurnoComoPagadoRapido = async (turno: Turno) => {
    const clavePago = `pagar-turno-${turno.id}`;
    if (idsOcupados.has(clavePago)) return;

    setMensajeError(null);
    setMensajeExito(null);
    marcarOcupado(clavePago, `Marcando turno de ${turno.nombre} como pagado...`);

    const tieneOS = Boolean(turno.tiene_obra_social);
    const fechaNacActual = turno.fecha_nacimiento || '';
    const edadActual = calcularEdad(fechaNacActual) ?? turno.edad ?? null;

    const payload = {
      nombre: turno.nombre,
      telefono: turno.telefono,
      dni: turno.dni || '',
      fecha_nacimiento: fechaNacActual,
      edad: edadActual,
      fecha: turno.fecha,
      hora: turno.hora,
      duracion_minutos: turno.duracion_minutos || 30,
      profesional: turno.profesional,
      prestacion: turno.prestacion,
      valor: turno.valor,
      pago_profesional: turno.pago_profesional,
      medio_pago: turno.medio_pago,
      estado: 'Pago' as EstadoTurno,
      aviso: turno.aviso,
      tiene_obra_social: tieneOS,
      obra_social: tieneOS ? turno.obra_social?.trim() || null : null,
      plan: tieneOS ? turno.plan?.trim() || null : null,
      nro_afiliado: tieneOS ? turno.nro_afiliado?.trim() || null : null,
      direccion_obra_social: tieneOS
        ? turno.direccion_obra_social?.trim() || null
        : null,
      observaciones: turno.observaciones || '',
    };

    try {
      const response = await fetch(`${API_BASE}/turnos/${turno.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify(payload),
      });
      if (response.ok) {
        eliminarRecordatorioTurno(turno.id);
        setMensajeExito(`Turno de ${turno.nombre} marcado como Pago.`);
        obtenerTurnos();
      } else {
        const errData = await response.json().catch(() => null);
        setMensajeError(
          formatearErrorApi(errData?.detail, 'No se pudo actualizar el estado del turno.')
        );
      }
    } catch (error) {
      console.error('Error al actualizar estado a Pago:', error);
      setMensajeError('No se pudo conectar con el servidor.');
    } finally {
      liberarOcupado(clavePago);
    }
  };

  const profesionalesRegistradosNombres = useMemo(() => {
    return profesionales
      .map((p) => p.nombre?.trim())
      .filter((n): n is string => Boolean(n))
      .sort((a, b) => a.localeCompare(b, 'es'));
  }, [profesionales]);

  const profesionalesFiltroUnicos = useMemo(() => {
    const setProfs = new Set<string>(profesionalesRegistradosNombres);
    turnos.forEach((t) => {
      if (t.profesional?.trim()) setProfs.add(t.profesional.trim());
    });
    return Array.from(setProfs).sort((a, b) => a.localeCompare(b, 'es'));
  }, [profesionalesRegistradosNombres, turnos]);

  const recepcionistasUnicas = useMemo(() => {
    const setUsers = new Set<string>();
    turnos.forEach((t) => {
      if (t.creado_por_nombre?.trim()) {
        setUsers.add(t.creado_por_nombre.trim());
      }
    });
    return Array.from(setUsers).sort((a, b) => a.localeCompare(b, 'es'));
  }, [turnos]);

  const pacientesHistorial = useMemo(() => {
    const mapa = new Map<
      string,
      { clave: string; nombre: string; dni: string; cantidad: number }
    >();
    turnos.forEach((t) => {
      const nombreLimpio = (t.nombre || '').trim();
      const dniLimpio = (t.dni || '').trim();
      const clave = obtenerClavePaciente(nombreLimpio, dniLimpio);
      if (!clave) return;
      const actual = mapa.get(clave);
      if (actual) {
        actual.cantidad += 1;
      } else {
        mapa.set(clave, {
          clave,
          nombre: nombreLimpio || 'Sin nombre',
          dni: dniLimpio,
          cantidad: 1,
        });
      }
    });
    return Array.from(mapa.values()).sort((a, b) =>
      a.nombre.localeCompare(b.nombre, 'es')
    );
  }, [turnos]);

  const filtroPacienteClave = filtroPaciente.trim().toLowerCase();
  const modoHistorialPaciente = filtroPacienteClave.length > 0;

  const pacienteSeleccionadoHistorial = useMemo(
    () =>
      pacientesHistorial.find(
        (p) => p.clave.toLowerCase() === filtroPacienteClave
      ),
    [pacientesHistorial, filtroPacienteClave]
  );

  const tituloPacienteHistorial = pacienteSeleccionadoHistorial
    ? pacienteSeleccionadoHistorial.dni
      ? `${pacienteSeleccionadoHistorial.nombre} (${pacienteSeleccionadoHistorial.dni})`
      : pacienteSeleccionadoHistorial.nombre
    : filtroPaciente.trim();

  const turnosHistorialPaciente = useMemo(() => {
    if (!modoHistorialPaciente) return [];
    return turnos
      .filter((t) => {
        const claveTurno = obtenerClavePaciente(t.nombre, t.dni);
        const coincidePaciente = claveTurno === filtroPacienteClave;
        const mismoProf =
          profesionalTabla === 'TODOS' ||
          t.profesional.trim().toLowerCase() === profesionalTabla.toLowerCase();
        const coincideMedio =
          filtroMedioPago === 'TODOS' || t.medio_pago === filtroMedioPago;
        const coincideEstado =
          filtroEstado === 'TODOS' || t.estado === filtroEstado;
        const coincideAviso = filtroAviso === 'TODOS' || t.aviso === filtroAviso;
        const coincideRecepcionista =
          !esAdmin ||
          filtroRecepcionista === 'TODOS' ||
          (t.creado_por_nombre || '').trim().toLowerCase() ===
            filtroRecepcionista.toLowerCase();
        return (
          coincidePaciente &&
          mismoProf &&
          coincideMedio &&
          coincideEstado &&
          coincideAviso &&
          coincideRecepcionista
        );
      })
      .sort((a, b) => {
        const cmpFecha = b.fecha.localeCompare(a.fecha);
        if (cmpFecha !== 0) return cmpFecha;
        return b.hora.localeCompare(a.hora);
      });
  }, [
    modoHistorialPaciente,
    filtroPacienteClave,
    turnos,
    profesionalTabla,
    filtroMedioPago,
    filtroEstado,
    filtroAviso,
    esAdmin,
    filtroRecepcionista,
  ]);

  const modoHistorialProfesional =
    !modoHistorialPaciente &&
    verTodasFechasProfesional &&
    profesionalTabla !== 'TODOS';

  const turnosHistorialProfesional = useMemo(() => {
    if (!modoHistorialProfesional) return [];
    return turnos
      .filter((t) => {
        const mismoProf =
          t.profesional.trim().toLowerCase() === profesionalTabla.toLowerCase();
        const coincideMedio =
          filtroMedioPago === 'TODOS' || t.medio_pago === filtroMedioPago;
        const coincideEstado =
          filtroEstado === 'TODOS' || t.estado === filtroEstado;
        const coincideAviso = filtroAviso === 'TODOS' || t.aviso === filtroAviso;
        const coincideRecepcionista =
          !esAdmin ||
          filtroRecepcionista === 'TODOS' ||
          (t.creado_por_nombre || '').trim().toLowerCase() ===
            filtroRecepcionista.toLowerCase();
        return (
          mismoProf &&
          coincideMedio &&
          coincideEstado &&
          coincideAviso &&
          coincideRecepcionista
        );
      })
      .sort((a, b) => {
        const cmpFecha = b.fecha.localeCompare(a.fecha);
        if (cmpFecha !== 0) return cmpFecha;
        return b.hora.localeCompare(a.hora);
      });
  }, [
    modoHistorialProfesional,
    turnos,
    profesionalTabla,
    filtroMedioPago,
    filtroEstado,
    filtroAviso,
    esAdmin,
    filtroRecepcionista,
  ]);

  const buscarProfesionalRegistrado = (nombreProf: string): Profesional | undefined => {
    const limpio = nombreProf.trim().toLowerCase();
    if (!limpio) return undefined;
    return profesionales.find((p) => p.nombre.trim().toLowerCase() === limpio);
  };

  const validarProfesionalRegistrado = (nombreProf: string): string | null => {
    if (profesionales.length === 0) {
      return 'Primero debés cargar un profesional en el sistema para poder agendar un turno.';
    }
    if (!nombreProf.trim() || !buscarProfesionalRegistrado(nombreProf)) {
      return 'No podés agendar un turno sin antes cargar y seleccionar un profesional registrado en el sistema.';
    }
    return null;
  };

  const profesionalSeleccionadoObj = useMemo(
    () => buscarProfesionalRegistrado(profesional),
    [profesionales, profesional]
  );

  const profesionalFiltradoObj = useMemo(() => {
    if (profesionalTabla === 'TODOS') return undefined;
    return buscarProfesionalRegistrado(profesionalTabla);
  }, [profesionales, profesionalTabla]);

  const profTieneFranjaEnRango = (
    prof: Profesional,
    inicioMin: number,
    finMin: number
  ): boolean => {
    const franjasDia = prof.disponibilidad_por_fecha?.[fechaTabla];
    if (!franjasDia || franjasDia.length === 0) return false;

    return franjasDia.some((f) => {
      const dMin = horaAMinutos(f.desde);
      const hMin = horaAMinutos(f.hasta);
      return inicioMin >= dMin && finMin <= hMin;
    });
  };

  const obtenerNombresDisponiblesEnRango = (
    inicioMin: number,
    finMin: number
  ): string[] => {
    if (profesionalTabla !== 'TODOS') {
      if (
        profesionalFiltradoObj &&
        profTieneFranjaEnRango(profesionalFiltradoObj, inicioMin, finMin)
      ) {
        return [profesionalTabla];
      }
      return [];
    }

    return profesionales
      .filter((p) => profTieneFranjaEnRango(p, inicioMin, finMin))
      .map((p) => p.nombre.trim())
      .filter((n): n is string => Boolean(n));
  };

  const renderCeldaProfesionalSlot = (slot: string) => {
    const inicioMin = horaAMinutos(slot);
    const finMin = inicioMin + 30;
    const disponibles = obtenerNombresDisponiblesEnRango(inicioMin, finMin);

    if (disponibles.length > 0) {
      return (
        <span className="prof-disponible-nombre">{disponibles.join(', ')}</span>
      );
    }

    return <span className="celda-sin-asignar">(sin asignar)</span>;
  };

  const renderCeldaProfesionalTurno = (turno: Turno) => {
    const inicioMin = horaAMinutos(turno.hora);
    const finMin = inicioMin + (turno.duracion_minutos || 30);

    if (profesionalTabla === 'TODOS') {
      if (turno.profesional?.trim()) {
        return (
          <span className="prof-disponible-nombre">{turno.profesional.trim()}</span>
        );
      }
      const disponibles = obtenerNombresDisponiblesEnRango(inicioMin, finMin);
      if (disponibles.length > 0) {
        return (
          <span className="prof-disponible-nombre">{disponibles.join(', ')}</span>
        );
      }
      return <span className="celda-sin-asignar">(sin asignar)</span>;
    }

    const disponibles = obtenerNombresDisponiblesEnRango(inicioMin, finMin);
    if (disponibles.length > 0) {
      return (
        <span className="prof-disponible-nombre">
          {turno.profesional || profesionalTabla}
        </span>
      );
    }

    return <span className="celda-sin-asignar">(sin asignar)</span>;
  };

  const franjasFechaActiva = useMemo(
    () => dispPorFecha[fechaActivaEdicion] || [],
    [dispPorFecha, fechaActivaEdicion]
  );

  const seleccionarDiaEnEditor = (fechaISO: string) => {
    setFechaActivaEdicion(fechaISO);
    const franjasExistentes = dispPorFecha[fechaISO];
    if (franjasExistentes && franjasExistentes.length > 0) {
      const ultima = franjasExistentes[franjasExistentes.length - 1];
      setNuevaDesde(ultima.hasta);
      setNuevaHasta('19:00');
    } else {
      setNuevaDesde('09:00');
      setNuevaHasta('13:30');
    }
  };

  const agregarFranjaAFechaActiva = () => {
    setMensajeError(null);
    const dMin = horaAMinutos(nuevaDesde);
    const hMin = horaAMinutos(nuevaHasta);

    if (hMin <= dMin) {
      setMensajeError('La hora de salida debe ser posterior a la hora de inicio.');
      return;
    }
    if (dMin < 9 * 60 || hMin > 19 * 60) {
      setMensajeError('El horario debe estar entre las 09:00 y las 19:00.');
      return;
    }

    setDispPorFecha((prev) => {
      const actual = prev[fechaActivaEdicion] || [];
      const combinadas = [...actual, { desde: nuevaDesde, hasta: nuevaHasta }].sort(
        (a, b) => horaAMinutos(a.desde) - horaAMinutos(b.desde)
      );
      return {
        ...prev,
        [fechaActivaEdicion]: combinadas,
      };
    });
  };

  const actualizarFranjaEnFecha = (
    fechaISO: string,
    indice: number,
    campo: 'desde' | 'hasta',
    valorHora: string
  ) => {
    setDispPorFecha((prev) => {
      const actual = [...(prev[fechaISO] || [])];
      if (!actual[indice]) return prev;
      actual[indice] = { ...actual[indice], [campo]: valorHora };
      return {
        ...prev,
        [fechaISO]: actual,
      };
    });
  };

  const eliminarFranjaDeFecha = (fechaISO: string, indice: number) => {
    setDispPorFecha((prev) => {
      const actual = [...(prev[fechaISO] || [])];
      actual.splice(indice, 1);
      const copia = { ...prev };
      if (actual.length === 0) {
        delete copia[fechaISO];
      } else {
        copia[fechaISO] = actual;
      }
      return copia;
    });
  };

  const seleccionarHabilesDelMes = () => {
    const { anio, mes0 } = mesCalendario;
    setDispPorFecha((prev) => {
      const copia = { ...prev };
      const totalDias = new Date(anio, mes0 + 1, 0).getDate();
      for (let dia = 1; dia <= totalDias; dia++) {
        const d = new Date(anio, mes0, dia);
        const diaSemana = d.getDay();
        if (diaSemana >= 1 && diaSemana <= 5) {
          const fISO = construirFechaISO(anio, mes0, dia);
          if (!copia[fISO] || copia[fISO].length === 0) {
            copia[fISO] = [{ desde: '09:00', hasta: '13:30' }];
          }
        }
      }
      return copia;
    });
  };

  const limpiarDiasDelMes = () => {
    const prefijoMes = `${mesCalendario.anio}-${String(mesCalendario.mes0 + 1).padStart(2, '0')}-`;
    setDispPorFecha((prev) => {
      const copia: DisponibilidadPorFecha = {};
      for (const [k, v] of Object.entries(prev)) {
        if (!k.startsWith(prefijoMes)) {
          copia[k] = v;
        }
      }
      return copia;
    });
  };

  const cambiarMesCalendario = (delta: number) => {
    setMesCalendario((prev) => {
      const nuevaFecha = new Date(prev.anio, prev.mes0 + delta, 1);
      return { anio: nuevaFecha.getFullYear(), mes0: nuevaFecha.getMonth() };
    });
  };

  const limpiarFormularioProfesional = () => {
    setEditandoProfId(null);
    setProfNombre('');
    setProfEspecialidad('');
    setProfTelefono('');
    setDispPorFecha({ [hoyISO]: [{ desde: '09:00', hasta: '13:30' }] });
    setFechaActivaEdicion(hoyISO);
    setNuevaDesde('09:00');
    setNuevaHasta('13:30');
  };

  const empezarEditarProfesional = (prof: Profesional) => {
    setMensajeError(null);
    setMensajeExito(null);
    setMostrarFormProfesional(true);
    setEditandoProfId(prof.id);
    setProfNombre(prof.nombre);
    setProfEspecialidad(prof.especialidad || '');
    setProfTelefono(prof.telefono || '');

    const mapaInicial: DisponibilidadPorFecha = {};
    if (
      prof.disponibilidad_por_fecha &&
      Object.keys(prof.disponibilidad_por_fecha).length > 0
    ) {
      for (const [f, franjas] of Object.entries(prof.disponibilidad_por_fecha)) {
        mapaInicial[f] = [...franjas];
      }
    } else if (prof.dias_trabajo && prof.dias_trabajo.length > 0) {
      for (const f of prof.dias_trabajo) {
        mapaInicial[f] = [{ desde: '09:00', hasta: '13:30' }];
      }
    }

    setDispPorFecha(mapaInicial);
    const fechasOrdenadas = Object.keys(mapaInicial).sort();
    const primeraFecha = fechasOrdenadas[0] || hoyISO;
    setFechaActivaEdicion(primeraFecha);

    const [a, m] = primeraFecha.split('-').map(Number);
    if (a && m) {
      setMesCalendario({ anio: a, mes0: m - 1 });
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const guardarProfesional = async (e: React.FormEvent) => {
    e.preventDefault();
    const claveProf = editandoProfId
      ? `editar-profesional-${editandoProfId}`
      : 'crear-profesional';
    if (idsOcupados.has(claveProf)) return;

    setMensajeError(null);
    setMensajeExito(null);

    if (!profNombre.trim()) {
      setMensajeError('Debes ingresar el nombre del profesional.');
      return;
    }

    const errorDisp = validarDisponibilidadPorFecha(dispPorFecha);
    if (errorDisp) {
      setMensajeError(errorDisp);
      return;
    }

    marcarOcupado(
      claveProf,
      editandoProfId ? 'Actualizando profesional...' : 'Agregando profesional...'
    );

    const diasOrdenados = Object.keys(dispPorFecha).sort();

    const payload = {
      nombre: profNombre.trim(),
      especialidad: profEspecialidad.trim(),
      telefono: profTelefono.trim(),
      disponibilidad_por_fecha: dispPorFecha,
      dias_trabajo: diasOrdenados,
    };

    const url = editandoProfId
      ? `${API_BASE}/profesionales/${editandoProfId}`
      : `${API_BASE}/profesionales`;
    const method = editandoProfId ? 'PUT' : 'POST';

    try {
      const response = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify(payload),
      });

      if (response.ok) {
        const guardado: Profesional = await response.json();
        setProfesional(guardado.nombre);
        setMensajeExito(
          editandoProfId
            ? 'Datos y horarios por día del profesional actualizados.'
            : 'Profesional guardado correctamente.'
        );
        limpiarFormularioProfesional();
        setMostrarFormProfesional(false);
        obtenerProfesionales();
      } else {
        const errData = await response.json().catch(() => null);
        setMensajeError(
          formatearErrorApi(errData?.detail, 'No se pudo guardar el profesional.')
        );
      }
    } catch (error) {
      console.error('Error al guardar profesional:', error);
      setMensajeError('No se pudo conectar con el servidor.');
    } finally {
      liberarOcupado(claveProf);
    }
  };

  const eliminarProfesional = async (id: number) => {
    const claveBorrarProf = `borrar-profesional-${id}`;
    if (idsOcupados.has(claveBorrarProf)) return;

    setMensajeError(null);
    setMensajeExito(null);
    marcarOcupado(claveBorrarProf, 'Eliminando profesional...');

    try {
      const response = await fetch(`${API_BASE}/profesionales/${id}`, {
        method: 'DELETE',
        headers: { ...authHeaders },
      });
      if (response.ok) {
        if (editandoProfId === id) {
          limpiarFormularioProfesional();
          setMostrarFormProfesional(false);
        }
        if (profesionalCalendarioId === id) {
          setProfesionalCalendarioId(null);
          setFechaConsultadaProf(null);
        }
        setMensajeExito('Profesional eliminado.');
        obtenerProfesionales();
      } else {
        const errData = await response.json().catch(() => null);
        setMensajeError(
          formatearErrorApi(errData?.detail, 'No se pudo eliminar el profesional.')
        );
      }
    } catch (error) {
      console.error('Error al eliminar profesional:', error);
      setMensajeError('No se pudo conectar con el servidor.');
    } finally {
      liberarOcupado(claveBorrarProf);
    }
  };

  const celdasCalendario = useMemo(() => {
    const { anio, mes0 } = mesCalendario;
    const primerDia = new Date(anio, mes0, 1);
    const offsetInicio = (primerDia.getDay() + 6) % 7;
    const totalDias = new Date(anio, mes0 + 1, 0).getDate();

    const celdas: Array<{ dia: number | null; fechaISO: string | null }> = [];
    for (let i = 0; i < offsetInicio; i++) {
      celdas.push({ dia: null, fechaISO: null });
    }
    for (let d = 1; d <= totalDias; d++) {
      celdas.push({
        dia: d,
        fechaISO: construirFechaISO(anio, mes0, d),
      });
    }
    return celdas;
  }, [mesCalendario]);

  const celdasVistaProf = useMemo(() => {
    const { anio, mes0 } = mesVistaProf;
    const primerDia = new Date(anio, mes0, 1);
    const offsetInicio = (primerDia.getDay() + 6) % 7;
    const totalDias = new Date(anio, mes0 + 1, 0).getDate();

    const celdas: Array<{ dia: number | null; fechaISO: string | null }> = [];
    for (let i = 0; i < offsetInicio; i++) {
      celdas.push({ dia: null, fechaISO: null });
    }
    for (let d = 1; d <= totalDias; d++) {
      celdas.push({
        dia: d,
        fechaISO: construirFechaISO(anio, mes0, d),
      });
    }
    return celdas;
  }, [mesVistaProf]);

  const profesionalViendoCalendario = useMemo(
    () => profesionales.find((p) => p.id === profesionalCalendarioId) || null,
    [profesionales, profesionalCalendarioId]
  );

  const abrirCalendarioProfesional = (prof: Profesional) => {
    if (profesionalCalendarioId === prof.id) {
      setProfesionalCalendarioId(null);
      setFechaConsultadaProf(null);
      return;
    }

    setProfesionalCalendarioId(prof.id);
    const fechasDisp = Object.keys(prof.disponibilidad_por_fecha || {}).sort();
    const primera = fechasDisp[0] || prof.dias_trabajo[0] || null;
    setFechaConsultadaProf(primera);

    if (primera) {
      const [a, m] = primera.split('-').map(Number);
      if (a && m) {
        setMesVistaProf({ anio: a, mes0: m - 1 });
        return;
      }
    }
    setMesVistaProf({ anio: hoyDate.getFullYear(), mes0: hoyDate.getMonth() });
  };

  const turnosDelDia = useMemo(() => {
    return turnos.filter((t) => {
      const mismaFecha = t.fecha === fechaTabla;
      const mismoProf =
        profesionalTabla === 'TODOS' ||
        t.profesional.trim().toLowerCase() === profesionalTabla.toLowerCase();
      const coincideMedio =
        filtroMedioPago === 'TODOS' || t.medio_pago === filtroMedioPago;
      const coincideEstado =
        filtroEstado === 'TODOS' || t.estado === filtroEstado;
      const coincideAviso = filtroAviso === 'TODOS' || t.aviso === filtroAviso;
      const coincideRecepcionista =
        !esAdmin ||
        filtroRecepcionista === 'TODOS' ||
        (t.creado_por_nombre || '').trim().toLowerCase() ===
          filtroRecepcionista.toLowerCase();
      return (
        mismaFecha &&
        mismoProf &&
        coincideMedio &&
        coincideEstado &&
        coincideAviso &&
        coincideRecepcionista
      );
    });
  }, [
    turnos,
    fechaTabla,
    profesionalTabla,
    filtroMedioPago,
    filtroEstado,
    filtroAviso,
    esAdmin,
    filtroRecepcionista,
  ]);

  const turnosOcupadosBase = useMemo(() => {
    return turnos.filter((t) => {
      const mismaFecha = t.fecha === fechaTabla;
      const mismoProf =
        profesionalTabla === 'TODOS' ||
        t.profesional.trim().toLowerCase() === profesionalTabla.toLowerCase();
      return mismaFecha && mismoProf;
    });
  }, [turnos, fechaTabla, profesionalTabla]);

  const eliminarTurno = async (id: number) => {
    const claveBorrar = `borrar-turno-${id}`;
    if (idsOcupados.has(claveBorrar)) return;

    setMensajeError(null);
    setMensajeExito(null);
    marcarOcupado(claveBorrar, 'Eliminando turno...');

    try {
      const response = await fetch(`${API_BASE}/turnos/${id}`, {
        method: 'DELETE',
        headers: { ...authHeaders },
      });
      if (response.ok) {
        eliminarRecordatorioTurno(id);
        setMensajeExito('Turno eliminado correctamente.');
        obtenerTurnos();
      } else {
        const errData = await response.json().catch(() => null);
        setMensajeError(
          formatearErrorApi(errData?.detail, 'No se pudo eliminar el turno.')
        );
      }
    } catch (error) {
      console.error('Error al eliminar el turno', error);
      setMensajeError('No se pudo conectar con el servidor.');
    } finally {
      liberarOcupado(claveBorrar);
    }
  };

  const editarTurno = async (id: number) => {
    if (!turnoEditando) return;
    const claveEditar = `editar-turno-${id}`;
    if (idsOcupados.has(claveEditar)) return;

    setMensajeError(null);
    setMensajeExito(null);

    const errorProf = validarProfesionalRegistrado(turnoEditando.profesional);
    if (errorProf) {
      setMensajeError(errorProf);
      return;
    }

    const dur = Number(turnoEditando.duracion_minutos) || 30;
    const profObj = buscarProfesionalRegistrado(turnoEditando.profesional);
    const errorValidacion = validarFechaYHora(
      turnoEditando.fecha,
      turnoEditando.hora,
      dur,
      profObj
    );
    if (errorValidacion) {
      setMensajeError(errorValidacion);
      return;
    }

    marcarOcupado(claveEditar, 'Guardando cambios del turno...');

    const tieneOS = Boolean(turnoEditando.tiene_obra_social);
    const fechaNacEdit = (turnoEditando.fecha_nacimiento || '').trim();
    const edadEdit = calcularEdad(fechaNacEdit) ?? turnoEditando.edad ?? null;

    const turnoActualizado = {
      nombre: turnoEditando.nombre,
      telefono: turnoEditando.telefono,
      dni: turnoEditando.dni || '',
      fecha_nacimiento: fechaNacEdit,
      edad: edadEdit,
      fecha: turnoEditando.fecha,
      hora: turnoEditando.hora,
      duracion_minutos: dur,
      profesional: turnoEditando.profesional,
      prestacion: turnoEditando.prestacion,
      valor: turnoEditando.valor,
      pago_profesional: turnoEditando.pago_profesional,
      medio_pago: turnoEditando.medio_pago,
      estado: turnoEditando.estado,
      aviso: turnoEditando.aviso,
      tiene_obra_social: tieneOS,
      obra_social: tieneOS ? turnoEditando.obra_social?.trim() || null : null,
      plan: tieneOS ? turnoEditando.plan?.trim() || null : null,
      nro_afiliado: tieneOS ? turnoEditando.nro_afiliado?.trim() || null : null,
      direccion_obra_social: tieneOS
        ? turnoEditando.direccion_obra_social?.trim() || null
        : null,
      observaciones: turnoEditando.observaciones || '',
    };

    try {
      const response = await fetch(`${API_BASE}/turnos/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify(turnoActualizado),
      });

      if (response.ok) {
        if (turnoEditando.estado === 'Pago') {
          eliminarRecordatorioTurno(id);
        } else if (
          turnoEditando.estado === 'Falta pagar' &&
          !registrosRecordatorio[String(id)]
        ) {
          registrarRecordatorioNoPago(id);
        }

        setModalAbierto(false);
        setTurnoEditando(null);
        setMensajeError(null);
        setMensajeExito('Turno actualizado correctamente.');
        obtenerTurnos();
      } else {
        const errData = await response.json().catch(() => null);
        setMensajeError(
          formatearErrorApi(errData?.detail, 'No se pudo editar el turno.')
        );
      }
    } catch (error) {
      console.error('Error al editar el turno', error);
      setMensajeError('No se pudo conectar con el servidor.');
    } finally {
      liberarOcupado(claveEditar);
    }
  };

  const abrirEditor = (turno: Turno) => {
    setMensajeError(null);
    setMensajeExito(null);
    setTurnoEditando({
      ...turno,
      duracion_minutos: turno.duracion_minutos || 30,
      fecha_nacimiento: turno.fecha_nacimiento || '',
      edad: calcularEdad(turno.fecha_nacimiento) ?? turno.edad ?? null,
      direccion_obra_social: turno.direccion_obra_social || '',
      observaciones: turno.observaciones || '',
    });
    setModalAbierto(true);
  };

  const seleccionarSlotLibre = (slotHora: string) => {
    setFiltroPaciente('');
    setVerTodasFechasProfesional(false);
    setFecha(fechaTabla);
    setHora(slotHora);
    if (profesionalTabla !== 'TODOS') {
      const profValido = buscarProfesionalRegistrado(profesionalTabla);
      if (profValido) {
        setProfesional(profValido.nombre);
      }
    }
    setMensajeError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const claveCrear = 'crear-turno';
    if (idsOcupados.has(claveCrear)) return;

    setMensajeError(null);
    setMensajeExito(null);

    const errorProf = validarProfesionalRegistrado(profesional);
    if (errorProf) {
      setMensajeError(errorProf);
      return;
    }

    const dur = Number(duracionMinutos) || 30;
    const errorValidacion = validarFechaYHora(
      fecha,
      hora,
      dur,
      profesionalSeleccionadoObj
    );
    if (errorValidacion) {
      setMensajeError(errorValidacion);
      return;
    }

    marcarOcupado(claveCrear, 'Guardando turno...');

    const nuevoTurno = {
      nombre,
      telefono,
      fecha,
      hora,
      duracion_minutos: dur,
      profesional: profesionalSeleccionadoObj
        ? profesionalSeleccionadoObj.nombre
        : profesional.trim(),
      prestacion,
      valor: Number(valor) || 0,
      pago_profesional: Number(pagoProfesional) || 0,
      medio_pago: medioPago,
      estado,
      aviso,
      observaciones: observaciones.trim(),
      dni,
      fecha_nacimiento: fechaNacimiento,
      edad: edadCalculadaNuevo,
      tiene_obra_social: tieneObraSocial,
      obra_social: tieneObraSocial ? obraSocial.trim() || null : null,
      plan: tieneObraSocial ? plan.trim() || null : null,
      nro_afiliado: tieneObraSocial ? nroAfiliado.trim() || null : null,
      direccion_obra_social: tieneObraSocial
        ? direccionObraSocial.trim() || null
        : null,
      creado_por_id: sesion?.id ?? null,
      creado_por_nombre: sesion?.nombre ?? null,
    };

    const momentoRegistroMs = Date.now();

    try {
      const response = await fetch(`${API_BASE}/turnos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify(nuevoTurno),
      });

      if (response.ok) {
        const creadoData = await response.json().catch(() => null);
        const turnosFrescos = await obtenerTurnos();

        if (estado === 'Falta pagar') {
          let idCreado: number | undefined =
            typeof creadoData?.id === 'number' ? creadoData.id : undefined;
          if (!idCreado) {
            const coincidente = turnosFrescos.find(
              (t) =>
                t.fecha === nuevoTurno.fecha &&
                t.hora === nuevoTurno.hora &&
                t.nombre.trim().toLowerCase() === nuevoTurno.nombre.trim().toLowerCase()
            );
            idCreado = coincidente?.id;
          }
          if (typeof idCreado === 'number') {
            registrarRecordatorioNoPago(idCreado, momentoRegistroMs);
          }
        }

        setFechaTabla(fecha);
        setNombre('');
        setTelefono('');
        setDuracionMinutos(30);
        setPrestacion('');
        setValor('');
        setPagoProfesional('');
        setMedioPago('Efectivo');
        setEstado('Falta pagar');
        setAviso('Por confirmar');
        setObservaciones('');
        setMensajeError(null);
        setMensajeExito('Turno agendado correctamente.');
        setDni('');
        setFechaNacimiento('');
        setTieneObraSocial(false);
        setObraSocial('');
        setPlan('');
        setNroAfiliado('');
        setDireccionObraSocial('');
      } else {
        const errData = await response.json().catch(() => null);
        setMensajeError(
          formatearErrorApi(errData?.detail, 'No se pudo agendar el turno.')
        );
      }
    } catch (error) {
      console.error('Error al guardar el turno: ', error);
      setMensajeError('No se pudo conectar con el servidor.');
    } finally {
      liberarOcupado(claveCrear);
    }
  };

  const limpiarFiltros = () => {
    setFiltroPaciente('');
    setVerTodasFechasProfesional(false);
    setProfesionalTabla('TODOS');
    setFiltroMedioPago('TODOS');
    setFiltroEstado('TODOS');
    setFiltroAviso('TODOS');
    setFiltroRecepcionista('TODOS');
  };

  const hayFiltrosActivos =
    modoHistorialPaciente ||
    modoHistorialProfesional ||
    profesionalTabla !== 'TODOS' ||
    filtroMedioPago !== 'TODOS' ||
    filtroEstado !== 'TODOS' ||
    filtroAviso !== 'TODOS' ||
    (esAdmin && filtroRecepcionista !== 'TODOS');

  const construirFilasFranja = (
    slots: readonly string[],
    inicioFranjaMin: number,
    finFranjaMin: number,
    prefijo: string
  ): FilaFranja[] => {
    const filas: FilaFranja[] = [];

    const turnosDeFranja = turnosDelDia.filter((t) => {
      const inicio = horaAMinutos(t.hora);
      return inicio >= inicioFranjaMin && inicio < finFranjaMin;
    });

    for (const turno of turnosDeFranja) {
      const tInicio = horaAMinutos(turno.hora);
      const tFin = tInicio + (turno.duracion_minutos || 30);

      filas.push({
        tipo: 'turno',
        key: `${prefijo}-turno-${turno.id}`,
        ordenMin: tInicio,
        turno,
      });

      if (tFin < finFranjaMin && tFin % 30 !== 0) {
        const horaSiguiente = minutosAHora(tFin);
        const ocupadoSiguiente = turnosOcupadosBase.some((t) => {
          const exInicio = horaAMinutos(t.hora);
          const exFin = exInicio + (t.duracion_minutos || 30);
          return tFin >= exInicio && tFin < exFin;
        });

        if (!ocupadoSiguiente) {
          filas.push({
            tipo: 'slot',
            key: `${prefijo}-fin-turno-${turno.id}-${horaSiguiente}`,
            ordenMin: tFin,
            slot: horaSiguiente,
            ocupadoReal: false,
          });
        }
      }
    }

    for (const slot of slots) {
      const slotMin = horaAMinutos(slot);
      const slotFinMin = slotMin + 30;

      const cubiertoPorTurnoVisible = turnosDeFranja.some((t) => {
        const tInicio = horaAMinutos(t.hora);
        const tFin = tInicio + (t.duracion_minutos || 30);
        return slotMin < tFin && slotFinMin > tInicio;
      });

      if (cubiertoPorTurnoVisible) {
        continue;
      }

      const ocupadoReal = turnosOcupadosBase.some((t) => {
        const tInicio = horaAMinutos(t.hora);
        const tFin = tInicio + (t.duracion_minutos || 30);
        return slotMin < tFin && slotFinMin > tInicio;
      });

      filas.push({
        tipo: 'slot',
        key: `${prefijo}-slot-${slot}`,
        ordenMin: slotMin,
        slot,
        ocupadoReal,
      });
    }

    return filas.sort((a, b) => {
      if (a.ordenMin !== b.ordenMin) return a.ordenMin - b.ordenMin;
      if (a.tipo === b.tipo) return 0;
      return a.tipo === 'turno' ? -1 : 1;
    });
  };

  const filasManana = useMemo(
    () => construirFilasFranja(SLOTS_MANANA, 9 * 60, 13 * 60, 'manana'),
    [turnosDelDia, turnosOcupadosBase]
  );

  const filasTarde = useMemo(
    () => construirFilasFranja(SLOTS_TARDE, 13 * 60, 19 * 60, 'tarde'),
    [turnosDelDia, turnosOcupadosBase]
  );

  const guardandoTurnoNuevo = idsOcupados.has('crear-turno');
  const guardandoEdicionTurno =
    turnoEditando !== null && idsOcupados.has(`editar-turno-${turnoEditando.id}`);
  const guardandoFicha =
    turnoFicha !== null && idsOcupados.has(`ficha-turno-${turnoFicha.id}`);
  const guardandoProfesional =
    idsOcupados.has('crear-profesional') ||
    (editandoProfId !== null && idsOcupados.has(`editar-profesional-${editandoProfId}`));

  const claseMensajeError = `mensaje-error ${
    mensajeError?.includes('ya pasó') ? 'mensaje-fecha-pasada' : ''
  }`;

  const pendientesAdminCount = useMemo(
    () => usuariosAdmin.filter((u) => u.estado_aprobacion === 'pendiente').length,
    [usuariosAdmin]
  );

  const fichasDelHistorial = useMemo(() => {
    const vistas = new Set<string>();
    const resultado: Array<{ clave: string; turno: Turno; ficha: FichaClinica }> = [];

    for (const t of turnosHistorialPaciente) {
      const clave = obtenerClavePaciente(t.nombre, t.dni) || `turno-${t.id}`;
      if (vistas.has(clave)) continue;
      const ficha = obtenerFichaPaciente(t);
      if (!ficha) continue;
      vistas.add(clave);
      resultado.push({ clave, turno: t, ficha });
    }

    return resultado;
  }, [turnosHistorialPaciente, obtenerFichaPaciente]);

  const renderDiente = (pieza: string) => {
    const estadoPieza = fichaDraft.odontograma[pieza] || {};
    const colorCara = (c: CaraDiente) => {
      const st = estadoPieza[c];
      if (st === 'caries') return '#e53935';
      if (st === 'arreglado') return '#1e88e5';
      if (st === 'ausente') return '#616161';
      return '#ffffff';
    };

    return (
      <div key={pieza} className="diente-item">
        <span className="diente-num">{pieza}</span>
        <svg viewBox="0 0 40 40" className="diente-svg">
          <polygon
            points="0,0 40,0 30,10 10,10"
            fill={colorCara('top')}
            stroke="#333"
            strokeWidth="1"
            onClick={() => alternarCaraDiente(pieza, 'top')}
          />
          <polygon
            points="0,40 40,40 30,30 10,30"
            fill={colorCara('bottom')}
            stroke="#333"
            strokeWidth="1"
            onClick={() => alternarCaraDiente(pieza, 'bottom')}
          />
          <polygon
            points="0,0 10,10 10,30 0,40"
            fill={colorCara('left')}
            stroke="#333"
            strokeWidth="1"
            onClick={() => alternarCaraDiente(pieza, 'left')}
          />
          <polygon
            points="40,0 30,10 30,30 40,40"
            fill={colorCara('right')}
            stroke="#333"
            strokeWidth="1"
            onClick={() => alternarCaraDiente(pieza, 'right')}
          />
          <rect
            x="10"
            y="10"
            width="20"
            height="20"
            fill={colorCara('center')}
            stroke="#333"
            strokeWidth="1"
            onClick={() => alternarCaraDiente(pieza, 'center')}
          />
        </svg>
      </div>
    );
  };

  if (!sesion) {
    return (
      <div className="app-container">
        <section className="seccion-profesionales">
          <div className="seccion-turnos-header">
            <h2>
              {modoAuth === 'login'
                ? 'Iniciar sesión en la agenda'
                : 'Solicitar acceso a la agenda'}
            </h2>
          </div>

          <form onSubmit={handleAuthSubmit} className="formulario">
            {modoAuth === 'register' && (
              <div className="campo">
                <label htmlFor="authNombre">Nombre y apellido</label>
                <input
                  id="authNombre"
                  type="text"
                  placeholder="Ej: Lucía Fernández"
                  value={authNombre}
                  onChange={(e) => setAuthNombre(e.target.value)}
                  disabled={cargandoAuth}
                  required
                />
              </div>
            )}

            <div className="campo">
              <label htmlFor="authEmail">
                {modoAuth === 'login' ? 'Usuario o correo electrónico' : 'Correo electrónico'}
              </label>
              <input
                id="authEmail"
                type={modoAuth === 'login' ? 'text' : 'email'}
                placeholder={
                  modoAuth === 'login'
                    ? 'admin o recepcion@clinica.com'
                    : 'recepcion@clinica.com'
                }
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                disabled={cargandoAuth}
                required
              />
            </div>

            <div className="campo">
              <label htmlFor="authPassword">Contraseña</label>
              <input
                id="authPassword"
                type="password"
                placeholder="Ingresá tu contraseña"
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                disabled={cargandoAuth}
                required
              />
            </div>

            {authAviso && (
              <div className="mensaje-exito" role="status">
                {authAviso}
              </div>
            )}

            {authError && (
              <div className="mensaje-error" role="alert">
                {authError}
              </div>
            )}

            <button type="submit" className="btn_reservar" disabled={cargandoAuth}>
              {cargandoAuth
                ? 'Procesando...'
                : modoAuth === 'login'
                  ? 'Ingresar'
                  : 'Enviar solicitud'}
            </button>
          </form>

          <div className="prof-acciones-form">
            <button
              type="button"
              className="btn-sm btn-secundario"
              disabled={cargandoAuth}
              onClick={() => {
                setAuthError(null);
                setAuthAviso(null);
                setModoAuth(modoAuth === 'login' ? 'register' : 'login');
              }}
            >
              {modoAuth === 'login'
                ? '¿No tenés cuenta? Solicitá aprobación'
                : '¿Ya tenés cuenta aprobada? Iniciá sesión'}
            </button>
          </div>
        </section>
      </div>
    );
  }

  const renderTablaFranja = (
    titulo: string,
    subtitulo: string,
    filas: FilaFranja[]
  ) => (
    <div className="franja-bloque">
      <div className="franja-header">
        <h3>{titulo}</h3>
        <span className="franja-subtitulo">{subtitulo}</span>
      </div>

      <div className="tabla-wrapper">
        <table className="tabla-turnos">
          <thead>
            <tr>
              <th>Profesional</th>
              <th>Horario</th>
              <th>Paciente</th>
              <th>Asunto</th>
              <th>Aviso</th>
              <th>Pago</th>
              {esAdmin && <th>Anotado por</th>}
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((fila) => {
              if (fila.tipo === 'turno') {
                const { turno } = fila;
                const estaPagado = turno.estado === 'Pago';
                const tieneFicha = Boolean(obtenerFichaPaciente(turno));
                const ocupadaFilaTurno =
                  idsOcupados.has(`borrar-turno-${turno.id}`) ||
                  idsOcupados.has(`editar-turno-${turno.id}`) ||
                  idsOcupados.has(`ficha-turno-${turno.id}`);

                return (
                  <tr
                    key={fila.key}
                    className={`fila-ocupada fila-estado-${slugClase(turno.estado)}`}
                  >
                    <td>{renderCeldaProfesionalTurno(turno)}</td>
                    <td className="celda-horario">
                      {formatearRangoHorario(turno.hora, turno.duracion_minutos)}
                    </td>
                    <td className="celda-paciente">{turno.nombre}</td>
                    <td>
                      {turno.prestacion || '-'}{' '}
                      <span className="duracion-tag">
                        ({formatearDuracion(turno.duracion_minutos)})
                      </span>
                    </td>
                    <td>
                      <span className={`badge aviso-${slugClase(turno.aviso)}`}>
                        {turno.aviso}
                      </span>
                    </td>
                    <td>
                      <span
                        className={`badge ${
                          estaPagado ? 'estado-pago' : 'estado-falta-pagar'
                        }`}
                      >
                        {estaPagado
                          ? `Pagó (${formatearMoneda(turno.valor)})`
                          : `No pagó · ${turno.estado}`}
                      </span>
                    </td>
                    {esAdmin && (
                      <td>{turno.creado_por_nombre || 'Sin registro'}</td>
                    )}
                    <td className="celda-acciones">
                      <div className="celda-acciones-inner">
                        <button
                          type="button"
                          className="btn-agendar-slot btn-sm"
                          disabled={ocupadaFilaTurno}
                          onClick={() => abrirFichaClinica(turno)}
                        >
                          {tieneFicha ? 'Ficha ✓' : 'Ficha'}
                        </button>
                        <button
                          type="button"
                          className="btn-ver-calendario btn-sm"
                          disabled={ocupadaFilaTurno}
                          onClick={() => setTurnoViendoDetalle(turno)}
                        >
                          Ver turno
                        </button>
                        <button
                          type="button"
                          className="btn-editar btn-sm"
                          disabled={ocupadaFilaTurno}
                          onClick={() => abrirEditor(turno)}
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          className="btn-eliminar btn-sm"
                          disabled={ocupadaFilaTurno}
                          onClick={() => eliminarTurno(turno.id)}
                        >
                          {idsOcupados.has(`borrar-turno-${turno.id}`)
                            ? 'Eliminando...'
                            : 'Eliminar'}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              }

              const { slot, ocupadoReal } = fila;
              const colSpanOcupado = esAdmin ? 7 : 6;
              const colSpanLibre = esAdmin ? 5 : 4;

              if (ocupadoReal) {
                return (
                  <tr key={fila.key} className="fila-ocupada">
                    <td>{renderCeldaProfesionalSlot(slot)}</td>
                    <td className="celda-horario">{slot} hs</td>
                    <td colSpan={colSpanOcupado} className="celda-vacia-filtro">
                      Ocupado (no coincide con los filtros activos)
                    </td>
                  </tr>
                );
              }

              return (
                <tr key={fila.key} className="fila-libre">
                  <td>{renderCeldaProfesionalSlot(slot)}</td>
                  <td className="celda-horario">{slot} hs</td>
                  <td colSpan={colSpanLibre} className="celda-libre-texto">
                    <span className="badge badge-libre">Disponible</span>
                  </td>
                  <td className="celda-acciones">
                    <div className="celda-acciones-inner">
                      <button
                        type="button"
                        className="btn-agendar-slot btn-sm"
                        disabled={guardandoTurnoNuevo}
                        onClick={() => seleccionarSlotLibre(slot)}
                      >
                        Agendar
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );

  return (
    <div className="app-container">
      {/* CABECERA DE SESIÓN */}
      <div className="barra-superior-prof">
        <span>
          Sesión activa: <strong>{sesion.nombre}</strong> ({sesion.rol}) ·{' '}
          <small>{syncActiva ? 'Sincronización activa' : 'Sin sesión'}</small>
        </span>
        <button
          type="button"
          className="btn-cancelar btn-sm"
          disabled={idsOcupados.size > 0}
          onClick={cerrarSesion}
        >
          Cerrar sesión
        </button>
      </div>

      {mensajeAccion && (
        <div className="mensaje-exito" role="status">
          {mensajeAccion}
        </div>
      )}

      {recordatoriosPendientes2Horas.length > 0 && (
        <section className="recordatorio-whatsapp-banner" role="alert">
          <div className="recordatorio-whatsapp-header">
            <h3>
              Recordatorio de WhatsApp ({recordatoriosPendientes2Horas.length})
            </h3>
            <span className="recordatorio-whatsapp-subtitulo">
              Turnos registrados hace 2 horas o más en estado &ldquo;Falta pagar&rdquo;
            </span>
          </div>

          <div className="recordatorio-whatsapp-lista">
            {recordatoriosPendientes2Horas.map((turno) => {
              const pagandoTurno = idsOcupados.has(`pagar-turno-${turno.id}`);
              return (
                <div key={turno.id} className="recordatorio-whatsapp-item">
                  <div className="recordatorio-whatsapp-info">
                    <strong>{turno.nombre}</strong> · Tel: {turno.telefono || 'Sin teléfono'}
                    <div>
                      Turno: {formatearFecha(turno.fecha)} a las {turno.hora} hs ({turno.profesional}) ·{' '}
                      {formatearMoneda(turno.valor)}
                    </div>
                  </div>
                  <div className="recordatorio-whatsapp-acciones">
                    <a
                      href={construirUrlWhatsApp(turno.telefono, turno)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn_reservar btn-sm"
                    >
                      Enviar WhatsApp
                    </a>
                    <button
                      type="button"
                      className="btn-editar btn-sm"
                      disabled={pagandoTurno}
                      onClick={() => marcarTurnoComoPagadoRapido(turno)}
                    >
                      {pagandoTurno ? 'Guardando...' : 'Marcar Pago'}
                    </button>
                    <button
                      type="button"
                      className="btn-cancelar btn-sm"
                      disabled={pagandoTurno}
                      onClick={() => descartarRecordatorioTurno(turno.id)}
                    >
                      Descartar
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <div className="barra-superior-prof">
        <button
          type="button"
          className="btn_reservar"
          disabled={guardandoProfesional}
          onClick={() => {
            setMensajeError(null);
            if (mostrarFormProfesional) {
              limpiarFormularioProfesional();
              setMostrarFormProfesional(false);
            } else {
              setMostrarFormProfesional(true);
            }
          }}
        >
          {mostrarFormProfesional
            ? 'Cerrar carga de profesional'
            : '+ Cargar un nuevo profesional'}
        </button>
      </div>

      {esAdmin && (
        <section className="seccion-profesionales">
          <div className="seccion-turnos-header">
            <h2>
              Solicitudes de acceso y usuarios{' '}
              {pendientesAdminCount > 0 && (
                <span className="contador-turnos">
                  {pendientesAdminCount} pendiente(s)
                </span>
              )}
            </h2>
            <button
              type="button"
              className="btn-sm btn-secundario"
              disabled={cargandoUsuariosAdmin || idsOcupados.size > 0}
              onClick={() => obtenerUsuariosAdmin()}
            >
              {cargandoUsuariosAdmin ? 'Actualizando...' : 'Actualizar lista'}
            </button>
          </div>

          <div className="tabla-wrapper">
            <table className="tabla-turnos">
              <thead>
                <tr>
                  <th>Nombre</th>
                  <th>Correo</th>
                  <th>Rol</th>
                  <th>Estado</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {usuariosAdmin.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="celda-vacia-filtro">
                      {cargandoUsuariosAdmin
                        ? 'Cargando usuarios...'
                        : 'No hay usuarios registrados para mostrar.'}
                    </td>
                  </tr>
                ) : (
                  usuariosAdmin.map((u) => {
                    const estadoUsr = u.estado_aprobacion || 'aprobado';
                    const esMiCuenta = u.id === sesion.id;
                    const ocupadaFilaUsr =
                      idsOcupados.has(`aprobar-usuario-${u.id}`) ||
                      idsOcupados.has(`rechazar-usuario-${u.id}`) ||
                      idsOcupados.has(`eliminar-usuario-${u.id}`);

                    return (
                      <tr key={u.id}>
                        <td className="celda-paciente">{u.nombre}</td>
                        <td>{u.email}</td>
                        <td>{u.rol}</td>
                        <td>
                          <span
                            className={`badge ${
                              estadoUsr === 'aprobado'
                                ? 'estado-pago'
                                : 'estado-falta-pagar'
                            }`}
                          >
                            {estadoUsr}
                          </span>
                        </td>
                        <td className="celda-acciones">
                          <div className="celda-acciones-inner">
                            {estadoUsr !== 'aprobado' && (
                              <button
                                type="button"
                                className="btn-agendar-slot btn-sm"
                                disabled={ocupadaFilaUsr}
                                onClick={() => gestionarUsuarioAdmin(u.id, 'aprobar')}
                              >
                                {idsOcupados.has(`aprobar-usuario-${u.id}`)
                                  ? 'Aprobando...'
                                  : 'Aprobar'}
                              </button>
                            )}
                            {estadoUsr !== 'rechazado' && !esMiCuenta && (
                              <button
                                type="button"
                                className="btn-editar btn-sm"
                                disabled={ocupadaFilaUsr}
                                onClick={() => gestionarUsuarioAdmin(u.id, 'rechazar')}
                              >
                                {idsOcupados.has(`rechazar-usuario-${u.id}`)
                                  ? 'Rechazando...'
                                  : 'Rechazar'}
                              </button>
                            )}
                            {!esMiCuenta && (
                              <button
                                type="button"
                                className="btn-eliminar btn-sm"
                                disabled={ocupadaFilaUsr}
                                onClick={() => gestionarUsuarioAdmin(u.id, 'eliminar')}
                              >
                                {idsOcupados.has(`eliminar-usuario-${u.id}`)
                                  ? 'Eliminando...'
                                  : 'Eliminar'}
                              </button>
                            )}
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
      )}

      {mostrarFormProfesional && (
        <section className="seccion-profesionales">
          <div className="seccion-turnos-header">
            <h2>
              {editandoProfId
                ? 'Editar profesional y horarios por día'
                : 'Cargar un nuevo profesional'}
            </h2>
          </div>

          <form onSubmit={guardarProfesional} className="formulario prof-formulario">
            <div className="campo">
              <label htmlFor="profNombre">Nombre del profesional</label>
              <input
                id="profNombre"
                type="text"
                placeholder="Ej: Dra. Mariana López"
                value={profNombre}
                onChange={(e) => setProfNombre(e.target.value)}
                disabled={guardandoProfesional}
                required
              />
            </div>

            <div className="campo">
              <label htmlFor="profEspecialidad">Especialidad</label>
              <input
                id="profEspecialidad"
                type="text"
                placeholder="Ej: Ortodoncia, Clínica"
                value={profEspecialidad}
                onChange={(e) => setProfEspecialidad(e.target.value)}
                disabled={guardandoProfesional}
              />
            </div>

            <div className="campo">
              <label htmlFor="profTelefono">Teléfono</label>
              <input
                id="profTelefono"
                type="text"
                placeholder="Ej: 223 456-7890"
                value={profTelefono}
                onChange={(e) => setProfTelefono(e.target.value)}
                disabled={guardandoProfesional}
              />
            </div>

            <div className="calendario-contenedor">
              <div className="calendario-top">
                <span className="calendario-titulo">
                  Elegí un día en el calendario ({Object.keys(dispPorFecha).length}{' '}
                  día(s) con horario)
                </span>
                <div className="calendario-controles">
                  <button
                    type="button"
                    className="btn-sm btn-secundario"
                    disabled={guardandoProfesional}
                    onClick={() => cambiarMesCalendario(-1)}
                  >
                    ‹ Mes anterior
                  </button>
                  <strong className="calendario-mes-label">
                    {MESES_ES[mesCalendario.mes0]} {mesCalendario.anio}
                  </strong>
                  <button
                    type="button"
                    className="btn-sm btn-secundario"
                    disabled={guardandoProfesional}
                    onClick={() => cambiarMesCalendario(1)}
                  >
                    Mes siguiente ›
                  </button>
                </div>
                <div className="calendario-atajos">
                  <button
                    type="button"
                    className="btn-sm btn-agendar-slot"
                    disabled={guardandoProfesional}
                    onClick={seleccionarHabilesDelMes}
                  >
                    Marcar Lun–Vie del mes
                  </button>
                  <button
                    type="button"
                    className="btn-sm btn-limpiar-filtros"
                    disabled={guardandoProfesional}
                    onClick={limpiarDiasDelMes}
                  >
                    Limpiar mes
                  </button>
                </div>
              </div>

              <div className="calendario-grilla">
                {DIAS_SEMANA_CORTOS.map((d) => (
                  <div key={d} className="calendario-dia-encabezado">
                    {d}
                  </div>
                ))}

                {celdasCalendario.map((celda, idx) => {
                  if (!celda.dia || !celda.fechaISO) {
                    return <div key={`vacio-${idx}`} className="calendario-celda vacia" />;
                  }

                  const tieneHorario = Boolean(
                    dispPorFecha[celda.fechaISO] &&
                      dispPorFecha[celda.fechaISO].length > 0
                  );
                  const esDiaActivo = fechaActivaEdicion === celda.fechaISO;

                  return (
                    <button
                      key={celda.fechaISO}
                      type="button"
                      disabled={guardandoProfesional}
                      className={`calendario-celda dia-btn ${
                        tieneHorario ? 'seleccionado' : ''
                      } ${esDiaActivo ? 'dia-activo-editor' : ''}`}
                      onClick={() => seleccionarDiaEnEditor(celda.fechaISO!)}
                    >
                      {celda.dia}
                    </button>
                  );
                })}
              </div>

              <div className="panel-franjas-dia">
                <div className="panel-franjas-header">
                  <strong>
                    Horarios del día {formatearFecha(fechaActivaEdicion)}
                  </strong>
                </div>

                {franjasFechaActiva.length > 0 ? (
                  <div className="lista-franjas-dia">
                    {franjasFechaActiva.map((franja, i) => (
                      <div key={`${fechaActivaEdicion}-${i}`} className="fila-franja-item">
                        <span className="franja-etiqueta">Bloque {i + 1}:</span>
                        <input
                          type="time"
                          value={franja.desde}
                          disabled={guardandoProfesional}
                          onChange={(e) =>
                            actualizarFranjaEnFecha(
                              fechaActivaEdicion,
                              i,
                              'desde',
                              e.target.value
                            )
                          }
                        />
                        <span>a</span>
                        <input
                          type="time"
                          value={franja.hasta}
                          disabled={guardandoProfesional}
                          onChange={(e) =>
                            actualizarFranjaEnFecha(
                              fechaActivaEdicion,
                              i,
                              'hasta',
                              e.target.value
                            )
                          }
                        />
                        <button
                          type="button"
                          className="btn-eliminar btn-sm"
                          disabled={guardandoProfesional}
                          onClick={() => eliminarFranjaDeFecha(fechaActivaEdicion, i)}
                        >
                          Quitar
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="texto-sin-franjas">
                    Este día todavía no tiene horarios. Agregá uno abajo.
                  </p>
                )}

                <div className="agregar-franja-barra">
                  <label>Desde:</label>
                  <input
                    type="time"
                    value={nuevaDesde}
                    disabled={guardandoProfesional}
                    onChange={(e) => setNuevaDesde(e.target.value)}
                  />
                  <label>Hasta:</label>
                  <input
                    type="time"
                    value={nuevaHasta}
                    disabled={guardandoProfesional}
                    onChange={(e) => setNuevaHasta(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn-sm btn-agendar-slot"
                    disabled={guardandoProfesional}
                    onClick={agregarFranjaAFechaActiva}
                  >
                    + Agregar horario a este día
                  </button>
                </div>
              </div>
            </div>

            <div className="prof-acciones-form">
              <button
                type="submit"
                className="btn_reservar"
                disabled={guardandoProfesional}
              >
                {guardandoProfesional
                  ? 'Guardando...'
                  : editandoProfId
                    ? 'Actualizar Profesional'
                    : 'Guardar Profesional'}
              </button>
              <button
                type="button"
                className="btn-cancelar"
                disabled={guardandoProfesional}
                onClick={() => {
                  limpiarFormularioProfesional();
                  setMostrarFormProfesional(false);
                }}
              >
                Cancelar
              </button>
            </div>
          </form>
        </section>
      )}

      {/* AGENDAR TURNO */}
      <h1>Agendar un nuevo turno</h1>

      <form onSubmit={handleSubmit} className="formulario">
        <div className="campo">
          <label htmlFor="nombre">Paciente (Nombre completo)</label>
          <input
            id="nombre"
            type="text"
            placeholder="Ej: Nicolás Pérez"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            disabled={guardandoTurnoNuevo}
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
            disabled={guardandoTurnoNuevo}
            required
          />
        </div>

        <div className="campo">
          <label htmlFor="fecha">Fecha</label>
          <input
            id="fecha"
            type="date"
            value={fecha}
            disabled={guardandoTurnoNuevo}
            onChange={(e) => {
              const nuevaFecha = e.target.value;
              setFecha(nuevaFecha);
              setFechaTabla(nuevaFecha);
              if (mensajeError) setMensajeError(null);
            }}
            required
          />
        </div>

        <div className="campo">
          <label htmlFor="horario">Horario de inicio</label>
          <input
            id="horario"
            type="time"
            value={hora}
            disabled={guardandoTurnoNuevo}
            onChange={(e) => {
              setHora(e.target.value);
              if (mensajeError) setMensajeError(null);
            }}
            required
          />
        </div>

        <div className="campo">
          <label htmlFor="profesional">Profesional</label>
          <select
            id="profesional"
            value={profesional}
            onChange={(e) => {
              setProfesional(e.target.value);
              if (mensajeError) setMensajeError(null);
            }}
            disabled={profesionalesRegistradosNombres.length === 0 || guardandoTurnoNuevo}
            required
          >
            {profesionalesRegistradosNombres.length === 0 ? (
              <option value="">Primero cargá un profesional en el sistema</option>
            ) : (
              <>
                <option value="">Seleccioná un profesional registrado</option>
                {profesionalesRegistradosNombres.map((prof) => (
                  <option key={prof} value={prof}>
                    {prof}
                  </option>
                ))}
              </>
            )}
          </select>
          {profesionalesRegistradosNombres.length === 0 ? (
            <small className="ayuda-disponibilidad">
              Usá el botón &ldquo;+ Cargar un nuevo profesional&rdquo; arriba para darlo de alta.
            </small>
          ) : (
            profesionalSeleccionadoObj && (
              <small className="ayuda-disponibilidad">
                {formatearFecha(fecha)}:{' '}
                {formatearFranjasDia(
                  profesionalSeleccionadoObj.disponibilidad_por_fecha?.[fecha]
                )}
              </small>
            )
          )}
        </div>

        <div className="campo">
          <label htmlFor="prestacion">Asunto (motivo de consulta)</label>
          <input
            id="prestacion"
            type="text"
            placeholder="Ej: Limpieza, Consulta, Control"
            value={prestacion}
            onChange={(e) => setPrestacion(e.target.value)}
            disabled={guardandoTurnoNuevo}
            required
          />
        </div>

        <div className="campo">
          <label htmlFor="duracion">Duración de la consulta</label>
          <select
            id="duracion"
            value={duracionMinutos}
            disabled={guardandoTurnoNuevo}
            onChange={(e) => setDuracionMinutos(Number(e.target.value))}
          >
            {DURACIONES_OPCIONES.map((op) => (
              <option key={op.minutos} value={op.minutos}>
                {op.etiqueta}
              </option>
            ))}
          </select>
        </div>

        <div className="campo">
          <label htmlFor="valor">Valor de la consulta ($)</label>
          <input
            id="valor"
            type="number"
            min="0"
            step="0.01"
            placeholder="0"
            value={valor}
            disabled={guardandoTurnoNuevo}
            onChange={(e) => setValor(e.target.value)}
          />
        </div>

        <div className="campo">
          <label htmlFor="pagoProfesional">Pago al profesional ($)</label>
          <input
            id="pagoProfesional"
            type="number"
            min="0"
            step="0.01"
            placeholder="0 (sin pagar aún)"
            value={pagoProfesional}
            disabled={guardandoTurnoNuevo}
            onChange={(e) => setPagoProfesional(e.target.value)}
          />
        </div>

        <div className="campo">
          <label htmlFor="medioPago">Medio de pago</label>
          <select
            id="medioPago"
            className={`select-coloreado select-pago-${slugClase(medioPago)}`}
            value={medioPago}
            disabled={guardandoTurnoNuevo}
            onChange={(e) => setMedioPago(e.target.value as MedioPago)}
          >
            {MEDIOS_PAGO.map((opcion) => (
              <option key={opcion} value={opcion}>
                {opcion}
              </option>
            ))}
          </select>
        </div>

        <div className="campo">
          <label htmlFor="estado">Estado / Pago</label>
          <select
            id="estado"
            className={`select-coloreado select-estado-${slugClase(estado)}`}
            value={estado}
            disabled={guardandoTurnoNuevo}
            onChange={(e) => setEstado(e.target.value as EstadoTurno)}
          >
            {ESTADOS.map((opcion) => (
              <option key={opcion} value={opcion}>
                {opcion}
              </option>
            ))}
          </select>
        </div>

        <div className="campo">
          <label htmlFor="aviso">Aviso</label>
          <select
            id="aviso"
            className={`select-coloreado select-aviso-${slugClase(aviso)}`}
            value={aviso}
            disabled={guardandoTurnoNuevo}
            onChange={(e) => setAviso(e.target.value as AvisoAlta)}
          >
            {AVISOS_ALTA.map((opcion) => (
              <option key={opcion} value={opcion}>
                {opcion}
              </option>
            ))}
          </select>
        </div>

        <div className="campo">
          <label htmlFor="dni">DNI</label>
          <input
            id="dni"
            type="text"
            placeholder="Ej: 35123456"
            value={dni}
            disabled={guardandoTurnoNuevo}
            onChange={(e) => setDni(e.target.value)}
            required
          />
        </div>

        <div className="campo">
          <label htmlFor="fechaNacimiento">Fecha de nacimiento del cliente</label>
          <input
            id="fechaNacimiento"
            type="date"
            max={hoyISO}
            value={fechaNacimiento}
            disabled={guardandoTurnoNuevo}
            onChange={(e) => setFechaNacimiento(e.target.value)}
          />
        </div>

        <div className="campo">
          <label htmlFor="edadCliente">Edad del cliente</label>
          <input
            id="edadCliente"
            type="text"
            readOnly
            value={edadCalculadaNuevo !== null ? `${edadCalculadaNuevo} años` : '-'}
          />
        </div>

        <div className="campo campo-checkbox">
          <label htmlFor="tieneObraSocial">
            <input
              id="tieneObraSocial"
              type="checkbox"
              checked={tieneObraSocial}
              disabled={guardandoTurnoNuevo}
              onChange={(e) => {
                const checked = e.target.checked;
                setTieneObraSocial(checked);
                if (!checked) {
                  setObraSocial('');
                  setPlan('');
                  setNroAfiliado('');
                  setDireccionObraSocial('');
                }
              }}
            />
            Tiene obra social
          </label>
        </div>

        {tieneObraSocial && (
          <>
            <div className="campo">
              <label htmlFor="obraSocial">Nombre de la obra social</label>
              <input
                id="obraSocial"
                type="text"
                placeholder="Ej: OSDE"
                value={obraSocial}
                disabled={guardandoTurnoNuevo}
                onChange={(e) => setObraSocial(e.target.value)}
                required
              />
            </div>

            <div className="campo">
              <label htmlFor="plan">Plan</label>
              <input
                id="plan"
                type="text"
                placeholder="Ej: 210"
                value={plan}
                disabled={guardandoTurnoNuevo}
                onChange={(e) => setPlan(e.target.value)}
                required
              />
            </div>

            <div className="campo">
              <label htmlFor="nroAfiliado">N° de afiliado</label>
              <input
                id="nroAfiliado"
                type="text"
                placeholder="Ej: 123456789/01"
                value={nroAfiliado}
                disabled={guardandoTurnoNuevo}
                onChange={(e) => setNroAfiliado(e.target.value)}
                required
              />
            </div>

            <div className="campo">
              <label htmlFor="direccionObraSocial">Dirección de la obra social</label>
              <input
                id="direccionObraSocial"
                type="text"
                placeholder="Ej: Av. Colón 2450, piso 2"
                value={direccionObraSocial}
                disabled={guardandoTurnoNuevo}
                onChange={(e) => setDireccionObraSocial(e.target.value)}
              />
            </div>
          </>
        )}

        <div className="campo campo-observaciones">
          <label htmlFor="observaciones">Observaciones</label>
          <textarea
            id="observaciones"
            rows={3}
            placeholder="Notas adicionales para recepción o el profesional..."
            value={observaciones}
            disabled={guardandoTurnoNuevo}
            onChange={(e) => setObservaciones(e.target.value)}
          />
        </div>

        <div className="preview-badges">
          <span className="preview-label">Vista previa:</span>
          <span className={`badge estado-${slugClase(estado)}`}>{estado}</span>
          <span className={`badge pago-${slugClase(medioPago)}`}>{medioPago}</span>
          <span className={`badge aviso-${slugClase(aviso)}`}>{aviso}</span>
          <span className="badge badge-duracion">
            {formatearDuracion(duracionMinutos)}
          </span>
        </div>

        <button
          type="submit"
          className="btn_reservar"
          disabled={profesionalesRegistradosNombres.length === 0 || guardandoTurnoNuevo}
        >
          {guardandoTurnoNuevo ? 'Guardando turno...' : 'Reservar Turno'}
        </button>
      </form>

      {!modalAbierto && !turnoViendoDetalle && !turnoFicha && mensajeError && (
        <div className={claseMensajeError} role="alert">
          {mensajeError}
        </div>
      )}

      {!modalAbierto && !turnoViendoDetalle && !turnoFicha && mensajeExito && (
        <div className="mensaje-exito" role="status">
          {mensajeExito}
        </div>
      )}

      <div className="seccion-turnos-header">
        <h2>
          {modoHistorialPaciente
            ? `Historial del paciente: "${tituloPacienteHistorial}" (todas las fechas)`
            : modoHistorialProfesional
              ? `Todos los turnos de ${profesionalTabla} (todas las fechas)`
              : `Agenda por Turno (${formatearFecha(fechaTabla)})`}
        </h2>
        <span className="contador-turnos">
          {modoHistorialPaciente
            ? `${turnosHistorialPaciente.length} turno(s) encontrado(s)`
            : modoHistorialProfesional
              ? `${turnosHistorialProfesional.length} turno(s) encontrado(s)`
              : `${turnosDelDia.length} turno(s) asignado(s)`}
        </span>
      </div>

      <div className="filtros-panel filtros-panel-4">
        <div className="filtro-campo">
          <label htmlFor="filtroPaciente">Paciente (todas las fechas)</label>
          <select
            id="filtroPaciente"
            value={filtroPaciente}
            onChange={(e) => setFiltroPaciente(e.target.value)}
          >
            <option value="">Todos los pacientes (por fecha)</option>
            {pacientesHistorial.map((p) => (
              <option key={p.clave} value={p.clave}>
                {p.dni ? `${p.nombre} (${p.dni})` : p.nombre}
              </option>
            ))}
          </select>
        </div>

        <div className="filtro-campo">
          <label htmlFor="fechaTabla">Fecha de agenda</label>
          <input
            id="fechaTabla"
            type="date"
            value={fechaTabla}
            disabled={modoHistorialPaciente || modoHistorialProfesional}
            onChange={(e) => setFechaTabla(e.target.value)}
          />
        </div>

        <div className="filtro-campo">
          <label htmlFor="profesionalTabla">Profesional</label>
          <select
            id="profesionalTabla"
            value={profesionalTabla}
            onChange={(e) => {
              const val = e.target.value;
              setProfesionalTabla(val);
              if (val === 'TODOS') {
                setVerTodasFechasProfesional(false);
              }
            }}
          >
            <option value="TODOS">Todos los profesionales</option>
            {profesionalesFiltroUnicos.map((prof) => (
              <option key={prof} value={prof}>
                {prof}
              </option>
            ))}
          </select>
        </div>

        <div className="filtro-campo campo-checkbox">
          <label htmlFor="verTodasFechasProf">
            <input
              id="verTodasFechasProf"
              type="checkbox"
              disabled={modoHistorialPaciente || profesionalTabla === 'TODOS'}
              checked={verTodasFechasProfesional}
              onChange={(e) => setVerTodasFechasProfesional(e.target.checked)}
            />
            Todas las fechas del profesional
          </label>
        </div>

        <div className="filtro-campo">
          <label htmlFor="filtroMedioPago">Medio de pago</label>
          <select
            id="filtroMedioPago"
            value={filtroMedioPago}
            onChange={(e) => setFiltroMedioPago(e.target.value)}
          >
            <option value="TODOS">Todos los medios</option>
            {MEDIOS_PAGO.map((opcion) => (
              <option key={opcion} value={opcion}>
                {opcion}
              </option>
            ))}
          </select>
        </div>

        <div className="filtro-campo">
          <label htmlFor="filtroEstado">Estado</label>
          <select
            id="filtroEstado"
            value={filtroEstado}
            onChange={(e) => setFiltroEstado(e.target.value)}
          >
            <option value="TODOS">Todos los estados</option>
            {ESTADOS.map((opcion) => (
              <option key={opcion} value={opcion}>
                {opcion}
              </option>
            ))}
          </select>
        </div>

        <div className="filtro-campo">
          <label htmlFor="filtroAviso">Aviso</label>
          <select
            id="filtroAviso"
            value={filtroAviso}
            onChange={(e) => setFiltroAviso(e.target.value)}
          >
            <option value="TODOS">Todos los avisos</option>
            {AVISOS_TODOS.map((opcion) => (
              <option key={opcion} value={opcion}>
                {opcion}
              </option>
            ))}
          </select>
        </div>

        {esAdmin && (
          <div className="filtro-campo">
            <label htmlFor="filtroRecepcionista">Anotado por</label>
            <select
              id="filtroRecepcionista"
              value={filtroRecepcionista}
              onChange={(e) => setFiltroRecepcionista(e.target.value)}
            >
              <option value="TODOS">Todos los usuarios</option>
              {recepcionistasUnicas.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </div>
        )}

        {hayFiltrosActivos && (
          <div className="filtro-acciones">
            <button
              type="button"
              className="btn-limpiar-filtros"
              onClick={limpiarFiltros}
            >
              Limpiar filtros
            </button>
          </div>
        )}
      </div>

      {modoHistorialPaciente ? (
        <section className="seccion-profesionales">
          <div className="seccion-turnos-header">
            <h3>Ficha odontológica consolidada del paciente</h3>
            <span className="contador-turnos">
              {fichasDelHistorial.length} ficha(s)
            </span>
          </div>

          {fichasDelHistorial.length === 0 ? (
            <p className="texto-sin-franjas">
              Este paciente no tiene fichas odontológicas guardadas todavía.
            </p>
          ) : (
            <div className="historial-fichas-grid">
              {fichasDelHistorial.map(({ clave, turno: t, ficha }) => {
                const piezasMarcadas = Object.entries(
                  ficha.odontograma || {}
                ).filter(([, caras]) =>
                  Object.values(caras || {}).some((st) => Boolean(st))
                ).length;

                return (
                  <div key={`ficha-${clave}`} className="historial-ficha-card">
                    <div className="historial-ficha-top">
                      <div>
                        <strong>
                          {formatearFecha(ficha.fecha_ficha || t.fecha)}
                        </strong>{' '}
                        · {t.profesional}
                      </div>
                      <button
                        type="button"
                        className="btn-agendar-slot btn-sm"
                        onClick={() => abrirFichaClinica(t)}
                      >
                        Abrir / Imprimir ficha
                      </button>
                    </div>
                    <div className="historial-ficha-meta">
                      <span>
                        <strong>Piezas marcadas:</strong> {piezasMarcadas}
                      </span>
                      {ficha.matricula && (
                        <span>
                          <strong>Matrícula:</strong> {ficha.matricula}
                        </span>
                      )}
                    </div>
                    <p>
                      <strong>Diagnóstico:</strong>{' '}
                      {ficha.diagnostico?.trim() || 'Sin diagnóstico'}
                    </p>
                    <p>
                      <strong>Notas:</strong>{' '}
                      {ficha.notas_doctor?.trim() || 'Sin notas'}
                    </p>
                  </div>
                );
              })}
            </div>
          )}

          <div className="seccion-turnos-header">
            <h3>Todos los turnos del paciente</h3>
          </div>

          <div className="tabla-wrapper">
            <table className="tabla-turnos">
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Horario</th>
                  <th>Profesional</th>
                  <th>Asunto</th>
                  <th>Aviso</th>
                  <th>Pago</th>
                  <th>Ficha</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {turnosHistorialPaciente.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="celda-vacia-filtro">
                      No hay turnos para ese paciente con los filtros actuales.
                    </td>
                  </tr>
                ) : (
                  turnosHistorialPaciente.map((turno) => {
                    const estaPagado = turno.estado === 'Pago';
                    const tieneFicha = Boolean(obtenerFichaPaciente(turno));
                    const ocupadaFilaTurno =
                      idsOcupados.has(`borrar-turno-${turno.id}`) ||
                      idsOcupados.has(`editar-turno-${turno.id}`) ||
                      idsOcupados.has(`ficha-turno-${turno.id}`);

                    return (
                      <tr
                        key={`hist-${turno.id}`}
                        className={`fila-ocupada fila-estado-${slugClase(turno.estado)}`}
                      >
                        <td className="celda-horario">
                          {formatearFecha(turno.fecha)}
                        </td>
                        <td className="celda-horario">
                          {formatearRangoHorario(
                            turno.hora,
                            turno.duracion_minutos
                          )}
                        </td>
                        <td>{turno.profesional}</td>
                        <td>{turno.prestacion || '-'}</td>
                        <td>
                          <span className={`badge aviso-${slugClase(turno.aviso)}`}>
                            {turno.aviso}
                          </span>
                        </td>
                        <td>
                          <span
                            className={`badge ${
                              estaPagado ? 'estado-pago' : 'estado-falta-pagar'
                            }`}
                          >
                            {estaPagado
                              ? `Pagó (${formatearMoneda(turno.valor)})`
                              : `No pagó · ${turno.estado}`}
                          </span>
                        </td>
                        <td>
                          <button
                            type="button"
                            className="btn-agendar-slot btn-sm"
                            disabled={ocupadaFilaTurno}
                            onClick={() => abrirFichaClinica(turno)}
                          >
                            {tieneFicha ? 'Ver / Editar ✓' : 'Cargar ficha'}
                          </button>
                        </td>
                        <td className="celda-acciones">
                          <div className="celda-acciones-inner">
                            <button
                              type="button"
                              className="btn-ver-calendario btn-sm"
                              disabled={ocupadaFilaTurno}
                              onClick={() => setTurnoViendoDetalle(turno)}
                            >
                              Ver turno
                            </button>
                            <button
                              type="button"
                              className="btn-editar btn-sm"
                              disabled={ocupadaFilaTurno}
                              onClick={() => abrirEditor(turno)}
                            >
                              Editar
                            </button>
                            <button
                              type="button"
                              className="btn-eliminar btn-sm"
                              disabled={ocupadaFilaTurno}
                              onClick={() => eliminarTurno(turno.id)}
                            >
                              Eliminar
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
      ) : modoHistorialProfesional ? (
        <section className="seccion-profesionales">
          <div className="tabla-wrapper">
            <table className="tabla-turnos">
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Horario</th>
                  <th>Paciente</th>
                  <th>Asunto</th>
                  <th>Aviso</th>
                  <th>Pago</th>
                  <th>Ficha</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {turnosHistorialProfesional.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="celda-vacia-filtro">
                      No hay turnos para ese profesional con los filtros actuales.
                    </td>
                  </tr>
                ) : (
                  turnosHistorialProfesional.map((turno) => {
                    const estaPagado = turno.estado === 'Pago';
                    const tieneFicha = Boolean(obtenerFichaPaciente(turno));
                    const ocupadaFilaTurno =
                      idsOcupados.has(`borrar-turno-${turno.id}`) ||
                      idsOcupados.has(`editar-turno-${turno.id}`) ||
                      idsOcupados.has(`ficha-turno-${turno.id}`);

                    return (
                      <tr
                        key={`prof-hist-${turno.id}`}
                        className={`fila-ocupada fila-estado-${slugClase(turno.estado)}`}
                      >
                        <td className="celda-horario">
                          {formatearFecha(turno.fecha)}
                        </td>
                        <td className="celda-horario">
                          {formatearRangoHorario(
                            turno.hora,
                            turno.duracion_minutos
                          )}
                        </td>
                        <td className="celda-paciente">{turno.nombre}</td>
                        <td>{turno.prestacion || '-'}</td>
                        <td>
                          <span className={`badge aviso-${slugClase(turno.aviso)}`}>
                            {turno.aviso}
                          </span>
                        </td>
                        <td>
                          <span
                            className={`badge ${
                              estaPagado ? 'estado-pago' : 'estado-falta-pagar'
                            }`}
                          >
                            {estaPagado
                              ? `Pagó (${formatearMoneda(turno.valor)})`
                              : `No pagó · ${turno.estado}`}
                          </span>
                        </td>
                        <td>
                          <button
                            type="button"
                            className="btn-agendar-slot btn-sm"
                            disabled={ocupadaFilaTurno}
                            onClick={() => abrirFichaClinica(turno)}
                          >
                            {tieneFicha ? 'Ver / Editar ✓' : 'Cargar ficha'}
                          </button>
                        </td>
                        <td className="celda-acciones">
                          <div className="celda-acciones-inner">
                            <button
                              type="button"
                              className="btn-ver-calendario btn-sm"
                              disabled={ocupadaFilaTurno}
                              onClick={() => setTurnoViendoDetalle(turno)}
                            >
                              Ver turno
                            </button>
                            <button
                              type="button"
                              className="btn-editar btn-sm"
                              disabled={ocupadaFilaTurno}
                              onClick={() => abrirEditor(turno)}
                            >
                              Editar
                            </button>
                            <button
                              type="button"
                              className="btn-eliminar btn-sm"
                              disabled={ocupadaFilaTurno}
                              onClick={() => eliminarTurno(turno.id)}
                            >
                              Eliminar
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
      ) : (
        <>
          {renderTablaFranja('Turno Mañana', '09:00 a 12:30 (hasta las 13:00)', filasManana)}
          {renderTablaFranja('Turno Tarde', '13:00 a 18:30 (cierre a las 19:00)', filasTarde)}
        </>
      )}

      {profesionales.length > 0 && (
        <section className="seccion-profesionales">
          <div className="seccion-turnos-header">
            <h2>Profesionales registrados</h2>
            <span className="contador-turnos">
              {profesionales.length} profesional(es)
            </span>
          </div>
          <div className="tabla-wrapper">
            <table className="tabla-turnos">
              <thead>
                <tr>
                  <th>Profesional</th>
                  <th>Especialidad</th>
                  <th>Teléfono</th>
                  <th>Días asignados</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {profesionales.map((p) => {
                  const cantDias = Object.keys(p.disponibilidad_por_fecha || {}).length;
                  const ocupadaFilaProf =
                    idsOcupados.has(`borrar-profesional-${p.id}`) ||
                    idsOcupados.has(`editar-profesional-${p.id}`);

                  return (
                    <tr key={p.id}>
                      <td className="celda-paciente">{p.nombre}</td>
                      <td>{p.especialidad || '-'}</td>
                      <td>{p.telefono || '-'}</td>
                      <td>
                        <button
                          type="button"
                          className="btn-sm btn-ver-calendario"
                          onClick={() => abrirCalendarioProfesional(p)}
                        >
                          {profesionalCalendarioId === p.id
                            ? 'Ocultar calendario'
                            : `Ver calendario (${cantDias})`}
                        </button>
                      </td>
                      <td className="celda-acciones">
                        <div className="celda-acciones-inner">
                          <button
                            type="button"
                            className="btn-editar btn-sm"
                            disabled={ocupadaFilaProf}
                            onClick={() => empezarEditarProfesional(p)}
                          >
                            Editar
                          </button>
                          <button
                            type="button"
                            className="btn-eliminar btn-sm"
                            disabled={ocupadaFilaProf}
                            onClick={() => eliminarProfesional(p.id)}
                          >
                            {idsOcupados.has(`borrar-profesional-${p.id}`)
                              ? 'Eliminando...'
                              : 'Eliminar'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {profesionalViendoCalendario && (
            <div className="calendario-contenedor calendario-vista-prof">
              <div className="calendario-top">
                <span className="calendario-titulo">
                  Días de trabajo de{' '}
                  <strong>{profesionalViendoCalendario.nombre}</strong>
                </span>
                <div className="calendario-controles">
                  <button
                    type="button"
                    className="btn-sm btn-secundario"
                    onClick={() =>
                      setMesVistaProf((prev) => {
                        const f = new Date(prev.anio, prev.mes0 - 1, 1);
                        return { anio: f.getFullYear(), mes0: f.getMonth() };
                      })
                    }
                  >
                    ‹ Mes anterior
                  </button>
                  <strong className="calendario-mes-label">
                    {MESES_ES[mesVistaProf.mes0]} {mesVistaProf.anio}
                  </strong>
                  <button
                    type="button"
                    className="btn-sm btn-secundario"
                    onClick={() =>
                      setMesVistaProf((prev) => {
                        const f = new Date(prev.anio, prev.mes0 + 1, 1);
                        return { anio: f.getFullYear(), mes0: f.getMonth() };
                      })
                    }
                  >
                    Mes siguiente ›
                  </button>
                </div>
                <button
                  type="button"
                  className="btn-sm btn-limpiar-filtros"
                  onClick={() => {
                    setProfesionalCalendarioId(null);
                    setFechaConsultadaProf(null);
                  }}
                >
                  Cerrar
                </button>
              </div>

              <div className="calendario-grilla">
                {DIAS_SEMANA_CORTOS.map((d) => (
                  <div key={d} className="calendario-dia-encabezado">
                    {d}
                  </div>
                ))}

                {celdasVistaProf.map((celda, idx) => {
                  if (!celda.dia || !celda.fechaISO) {
                    return (
                      <div
                        key={`vista-vacio-${idx}`}
                        className="calendario-celda vacia"
                      />
                    );
                  }

                  const franjasDia =
                    profesionalViendoCalendario.disponibilidad_por_fecha?.[
                      celda.fechaISO
                    ];
                  const trabajaEseDia = Boolean(franjasDia && franjasDia.length > 0);
                  const esSeleccionado = fechaConsultadaProf === celda.fechaISO;

                  return (
                    <button
                      key={celda.fechaISO}
                      type="button"
                      className={`calendario-celda dia-lectura ${
                        trabajaEseDia ? 'dia-trabaja-verde' : ''
                      } ${esSeleccionado ? 'dia-activo-editor' : ''}`}
                      onClick={() => setFechaConsultadaProf(celda.fechaISO!)}
                    >
                      {celda.dia}
                    </button>
                  );
                })}
              </div>

              {fechaConsultadaProf && (
                <div className="detalle-dia-consulta">
                  <strong>{formatearFecha(fechaConsultadaProf)}:</strong>{' '}
                  {formatearFranjasDia(
                    profesionalViendoCalendario.disponibilidad_por_fecha?.[
                      fechaConsultadaProf
                    ]
                  )}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* MODAL VER TURNO */}
      {turnoViendoDetalle && (
        <div className="modal-overlay">
          <div className="modal-content detalle-turno-modal">
            <h3>Detalle del Turno</h3>
            <div className="detalle-turno-lista">
              <div className="detalle-turno-item">
                <strong>Nombre del paciente:</strong>
                <span>{turnoViendoDetalle.nombre}</span>
              </div>
              <div className="detalle-turno-item">
                <strong>Teléfono:</strong>
                <span>{turnoViendoDetalle.telefono || '-'}</span>
              </div>
              <div className="detalle-turno-item">
                <strong>Fecha del turno:</strong>
                <span>{formatearFecha(turnoViendoDetalle.fecha)}</span>
              </div>
              <div className="detalle-turno-item">
                <strong>Horario del turno:</strong>
                <span>
                  {formatearRangoHorario(
                    turnoViendoDetalle.hora,
                    turnoViendoDetalle.duracion_minutos
                  )}
                </span>
              </div>
              <div className="detalle-turno-item">
                <strong>Profesional:</strong>
                <span>{turnoViendoDetalle.profesional || '-'}</span>
              </div>
              <div className="detalle-turno-item">
                <strong>Asunto (motivo de consulta):</strong>
                <span>{turnoViendoDetalle.prestacion || '-'}</span>
              </div>
              <div className="detalle-turno-item">
                <strong>Duración de la consulta:</strong>
                <span>
                  {formatearDuracionDetalle(turnoViendoDetalle.duracion_minutos)}
                </span>
              </div>
              <div className="detalle-turno-item">
                <strong>Valor de la consulta ($):</strong>
                <span>{formatearMoneda(turnoViendoDetalle.valor)}</span>
              </div>
              <div className="detalle-turno-item">
                <strong>Pago al profesional ($):</strong>
                <span>{formatearMoneda(turnoViendoDetalle.pago_profesional)}</span>
              </div>
              <div className="detalle-turno-item">
                <strong>Medio de pago:</strong>
                <span>
                  {turnoViendoDetalle.estado === 'Pago'
                    ? turnoViendoDetalle.medio_pago
                    : 'No pagó'}
                </span>
              </div>
              <div className="detalle-turno-item">
                <strong>Estado / pago:</strong>
                <span>{turnoViendoDetalle.estado}</span>
              </div>
              <div className="detalle-turno-item">
                <strong>Aviso:</strong>
                <span>{turnoViendoDetalle.aviso}</span>
              </div>
              {esAdmin && (
                <>
                  <div className="detalle-turno-item">
                    <strong>Anotado por:</strong>
                    <span>{turnoViendoDetalle.creado_por_nombre || 'Sin registro'}</span>
                  </div>
                  {turnoViendoDetalle.editado_por_nombre && (
                    <div className="detalle-turno-item">
                      <strong>Última edición por:</strong>
                      <span>{turnoViendoDetalle.editado_por_nombre}</span>
                    </div>
                  )}
                </>
              )}
              <div className="detalle-turno-item detalle-turno-observaciones">
                <strong>Observaciones:</strong>
                <span>
                  {turnoViendoDetalle.observaciones?.trim()
                    ? turnoViendoDetalle.observaciones
                    : 'Sin observaciones'}
                </span>
              </div>
              <div className="detalle-turno-item">
                <strong>DNI:</strong>
                <span>{turnoViendoDetalle.dni?.trim() || '-'}</span>
              </div>
              <div className="detalle-turno-item">
                <strong>Fecha de nacimiento:</strong>
                <span>
                  {turnoViendoDetalle.fecha_nacimiento
                    ? formatearFecha(turnoViendoDetalle.fecha_nacimiento)
                    : '-'}
                </span>
              </div>
              <div className="detalle-turno-item">
                <strong>Edad del cliente:</strong>
                <span>
                  {(() => {
                    const ed =
                      calcularEdad(turnoViendoDetalle.fecha_nacimiento) ??
                      turnoViendoDetalle.edad;
                    return ed !== null && ed !== undefined ? `${ed} años` : '-';
                  })()}
                </span>
              </div>
              <div className="detalle-turno-item">
                <strong>Obra social:</strong>
                <span>{turnoViendoDetalle.tiene_obra_social ? 'Sí' : 'No'}</span>
              </div>
              {turnoViendoDetalle.tiene_obra_social && (
                <>
                  <div className="detalle-turno-item">
                    <strong>Nombre de la obra social:</strong>
                    <span>{turnoViendoDetalle.obra_social?.trim() || '-'}</span>
                  </div>
                  <div className="detalle-turno-item">
                    <strong>Plan:</strong>
                    <span>{turnoViendoDetalle.plan?.trim() || '-'}</span>
                  </div>
                  <div className="detalle-turno-item">
                    <strong>N° de afiliado:</strong>
                    <span>{turnoViendoDetalle.nro_afiliado?.trim() || '-'}</span>
                  </div>
                  <div className="detalle-turno-item">
                    <strong>Dirección de la obra social:</strong>
                    <span>
                      {turnoViendoDetalle.direccion_obra_social?.trim() || '-'}
                    </span>
                  </div>
                </>
              )}
            </div>

            <div className="modal-botones">
              <button
                type="button"
                className="btn-agendar-slot"
                onClick={() => {
                  const actual = turnoViendoDetalle;
                  setTurnoViendoDetalle(null);
                  abrirFichaClinica(actual);
                }}
              >
                Abrir ficha
              </button>
              <button
                type="button"
                className="btn-editar"
                onClick={() => {
                  const actual = turnoViendoDetalle;
                  setTurnoViendoDetalle(null);
                  abrirEditor(actual);
                }}
              >
                Editar turno
              </button>
              <button
                type="button"
                className="btn-cancelar"
                onClick={() => setTurnoViendoDetalle(null)}
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL EDITAR TURNO */}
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
                <label>Paciente</label>
                <input
                  type="text"
                  value={turnoEditando.nombre}
                  disabled={guardandoEdicionTurno}
                  onChange={(e) =>
                    setTurnoEditando({ ...turnoEditando, nombre: e.target.value })
                  }
                  required
                />
              </div>
              <div className="modal-campo">
                <label>DNI</label>
                <input
                  type="text"
                  placeholder="Ej: 35123456"
                  value={turnoEditando.dni || ''}
                  disabled={guardandoEdicionTurno}
                  onChange={(e) =>
                    setTurnoEditando({ ...turnoEditando, dni: e.target.value })
                  }
                />
              </div>
              <div className="modal-campo">
                <label>Fecha de nacimiento del cliente</label>
                <input
                  type="date"
                  max={hoyISO}
                  value={turnoEditando.fecha_nacimiento || ''}
                  disabled={guardandoEdicionTurno}
                  onChange={(e) => {
                    const fNac = e.target.value;
                    setTurnoEditando({
                      ...turnoEditando,
                      fecha_nacimiento: fNac,
                      edad: calcularEdad(fNac),
                    });
                  }}
                />
              </div>
              <div className="modal-campo">
                <label>Edad del cliente</label>
                <input
                  type="text"
                  readOnly
                  value={(() => {
                    const ed =
                      calcularEdad(turnoEditando.fecha_nacimiento) ??
                      turnoEditando.edad;
                    return ed !== null && ed !== undefined ? `${ed} años` : '-';
                  })()}
                />
              </div>
              <div className="modal-campo">
                <label>Teléfono</label>
                <input
                  type="text"
                  value={turnoEditando.telefono}
                  disabled={guardandoEdicionTurno}
                  onChange={(e) =>
                    setTurnoEditando({ ...turnoEditando, telefono: e.target.value })
                  }
                  required
                />
              </div>
              <div className="modal-campo">
                <label>Fecha</label>
                <input
                  type="date"
                  value={turnoEditando.fecha}
                  disabled={guardandoEdicionTurno}
                  onChange={(e) => {
                    setTurnoEditando({ ...turnoEditando, fecha: e.target.value });
                    if (mensajeError) setMensajeError(null);
                  }}
                  required
                />
              </div>
              <div className="modal-campo">
                <label>Hora de inicio</label>
                <input
                  type="time"
                  value={turnoEditando.hora}
                  disabled={guardandoEdicionTurno}
                  onChange={(e) => {
                    setTurnoEditando({ ...turnoEditando, hora: e.target.value });
                    if (mensajeError) setMensajeError(null);
                  }}
                  required
                />
              </div>
              <div className="modal-campo">
                <label>Duración</label>
                <select
                  value={turnoEditando.duracion_minutos || 30}
                  disabled={guardandoEdicionTurno}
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
                  disabled={guardandoEdicionTurno}
                  onChange={(e) => {
                    setTurnoEditando({
                      ...turnoEditando,
                      profesional: e.target.value,
                    });
                    if (mensajeError) setMensajeError(null);
                  }}
                  required
                >
                  <option value="">Seleccioná un profesional registrado</option>
                  {profesionalesRegistradosNombres.map((prof) => (
                    <option key={prof} value={prof}>
                      {prof}
                    </option>
                  ))}
                </select>
              </div>
              <div className="modal-campo">
                <label>Asunto (prestación)</label>
                <input
                  type="text"
                  value={turnoEditando.prestacion}
                  disabled={guardandoEdicionTurno}
                  onChange={(e) =>
                    setTurnoEditando({ ...turnoEditando, prestacion: e.target.value })
                  }
                  required
                />
              </div>
              <div className="modal-campo">
                <label>Valor de la consulta ($)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={turnoEditando.valor}
                  disabled={guardandoEdicionTurno}
                  onChange={(e) =>
                    setTurnoEditando({
                      ...turnoEditando,
                      valor: Number(e.target.value),
                    })
                  }
                />
              </div>
              <div className="modal-campo">
                <label>Pago al profesional ($)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={turnoEditando.pago_profesional}
                  disabled={guardandoEdicionTurno}
                  onChange={(e) =>
                    setTurnoEditando({
                      ...turnoEditando,
                      pago_profesional: Number(e.target.value),
                    })
                  }
                />
              </div>
              <div className="modal-campo">
                <label>Medio de pago</label>
                <select
                  className={`select-coloreado select-pago-${slugClase(
                    turnoEditando.medio_pago
                  )}`}
                  value={turnoEditando.medio_pago}
                  disabled={guardandoEdicionTurno}
                  onChange={(e) =>
                    setTurnoEditando({
                      ...turnoEditando,
                      medio_pago: e.target.value as MedioPago,
                    })
                  }
                >
                  {MEDIOS_PAGO.map((opcion) => (
                    <option key={opcion} value={opcion}>
                      {opcion}
                    </option>
                  ))}
                </select>
              </div>
              <div className="modal-campo">
                <label>Estado</label>
                <select
                  className={`select-coloreado select-estado-${slugClase(
                    turnoEditando.estado
                  )}`}
                  value={turnoEditando.estado}
                  disabled={guardandoEdicionTurno}
                  onChange={(e) =>
                    setTurnoEditando({
                      ...turnoEditando,
                      estado: e.target.value as EstadoTurno,
                    })
                  }
                >
                  {ESTADOS.map((opcion) => (
                    <option key={opcion} value={opcion}>
                      {opcion}
                    </option>
                  ))}
                </select>
              </div>
              <div className="modal-campo">
                <label>Aviso</label>
                <select
                  className={`select-coloreado select-aviso-${slugClase(
                    turnoEditando.aviso
                  )}`}
                  value={turnoEditando.aviso}
                  disabled={guardandoEdicionTurno}
                  onChange={(e) =>
                    setTurnoEditando({
                      ...turnoEditando,
                      aviso: e.target.value as AvisoTurno,
                    })
                  }
                >
                  {AVISOS_TODOS.map((opcion) => (
                    <option key={opcion} value={opcion}>
                      {opcion}
                    </option>
                  ))}
                </select>
              </div>

              <div className="modal-campo campo-checkbox">
                <label htmlFor="editar-tiene-obra-social">
                  <input
                    id="editar-tiene-obra-social"
                    type="checkbox"
                    checked={Boolean(turnoEditando.tiene_obra_social)}
                    disabled={guardandoEdicionTurno}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setTurnoEditando({
                        ...turnoEditando,
                        tiene_obra_social: checked,
                        obra_social: checked ? turnoEditando.obra_social ?? '' : null,
                        plan: checked ? turnoEditando.plan ?? '' : null,
                        nro_afiliado: checked ? turnoEditando.nro_afiliado ?? '' : null,
                        direccion_obra_social: checked
                          ? turnoEditando.direccion_obra_social ?? ''
                          : null,
                      });
                    }}
                  />
                  Tiene obra social
                </label>
              </div>

              {turnoEditando.tiene_obra_social && (
                <div className="grupo-obra-social">
                  <div className="modal-campo">
                    <label>Nombre de la obra social</label>
                    <input
                      type="text"
                      placeholder="Ej: OSDE"
                      value={turnoEditando.obra_social || ''}
                      disabled={guardandoEdicionTurno}
                      onChange={(e) =>
                        setTurnoEditando({
                          ...turnoEditando,
                          obra_social: e.target.value,
                        })
                      }
                      required
                    />
                  </div>
                  <div className="modal-campo">
                    <label>Plan</label>
                    <input
                      type="text"
                      placeholder="Ej: 210"
                      value={turnoEditando.plan || ''}
                      disabled={guardandoEdicionTurno}
                      onChange={(e) =>
                        setTurnoEditando({
                          ...turnoEditando,
                          plan: e.target.value,
                        })
                      }
                    />
                  </div>
                  <div className="modal-campo">
                    <label>N° de afiliado</label>
                    <input
                      type="text"
                      placeholder="Ej: 123456789/01"
                      value={turnoEditando.nro_afiliado || ''}
                      disabled={guardandoEdicionTurno}
                      onChange={(e) =>
                        setTurnoEditando({
                          ...turnoEditando,
                          nro_afiliado: e.target.value,
                        })
                      }
                    />
                  </div>
                  <div className="modal-campo">
                    <label>Dirección de la obra social</label>
                    <input
                      type="text"
                      placeholder="Ej: Av. Colón 2450, piso 2"
                      value={turnoEditando.direccion_obra_social || ''}
                      disabled={guardandoEdicionTurno}
                      onChange={(e) =>
                        setTurnoEditando({
                          ...turnoEditando,
                          direccion_obra_social: e.target.value,
                        })
                      }
                    />
                  </div>
                </div>
              )}

              <div className="modal-campo">
                <label>Observaciones</label>
                <textarea
                  rows={3}
                  value={turnoEditando.observaciones || ''}
                  disabled={guardandoEdicionTurno}
                  onChange={(e) =>
                    setTurnoEditando({
                      ...turnoEditando,
                      observaciones: e.target.value,
                    })
                  }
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
                  disabled={guardandoEdicionTurno}
                  onClick={() => {
                    setModalAbierto(false);
                    setTurnoEditando(null);
                    setMensajeError(null);
                  }}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="btn-guardar"
                  disabled={guardandoEdicionTurno}
                >
                  {guardandoEdicionTurno ? 'Guardando...' : 'Guardar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL FICHA ODONTOLÓGICA (DENTAL AXIS) */}
      {turnoFicha && (
        <div className="modal-overlay">
          <div className="modal-content ficha-modal">
            <div className="ficha-header">
              <div>
                <h3>DENTAL AXIS · Ficha Odontológica</h3>
                <small>Dirección: Moreno 3324 · Teléfono: 2236970201</small>
              </div>
              <button
                type="button"
                className="btn-sm btn-secundario"
                onClick={() => window.print()}
              >
                Imprimir / PDF
              </button>
            </div>

            <div className="ficha-datos-paciente">
              <div>
                <strong>Paciente:</strong> {turnoFicha.nombre}
              </div>
              <div>
                <strong>DNI:</strong> {turnoFicha.dni || '-'}
              </div>
              <div>
                <strong>Obra Social / Prepaga:</strong>{' '}
                {turnoFicha.tiene_obra_social
                  ? turnoFicha.obra_social || '-'
                  : 'Particular'}
              </div>
              <div>
                <strong>N° Afiliado:</strong>{' '}
                {turnoFicha.tiene_obra_social
                  ? turnoFicha.nro_afiliado || '-'
                  : '-'}
              </div>
            </div>

            <h4>ODONTOGRAMA</h4>
            <p className="ficha-leyenda">
              Tocá cada cara del diente para alternar: <strong>Blanco</strong> (sano) ·{' '}
              <span style={{ color: '#e53935' }}>Rojo</span> (caries) ·{' '}
              <span style={{ color: '#1e88e5' }}>Azul</span> (arreglado) ·{' '}
              <span style={{ color: '#616161' }}>Gris</span> (ausente)
            </p>

            <div className="odontograma-bloque">
              <div className="odontograma-fila">
                <div className="cuadrante">
                  {DIENTES_ADULTOS_SUP_DER.map(renderDiente)}
                </div>
                <div className="cuadrante">
                  {DIENTES_ADULTOS_SUP_IZQ.map(renderDiente)}
                </div>
              </div>
              <div className="odontograma-fila">
                <div className="cuadrante">
                  {DIENTES_ADULTOS_INF_DER.map(renderDiente)}
                </div>
                <div className="cuadrante">
                  {DIENTES_ADULTOS_INF_IZQ.map(renderDiente)}
                </div>
              </div>
              <div className="odontograma-fila">
                <div className="cuadrante">
                  {DIENTES_NINOS_SUP_DER.map(renderDiente)}
                </div>
                <div className="cuadrante">
                  {DIENTES_NINOS_SUP_IZQ.map(renderDiente)}
                </div>
              </div>
              <div className="odontograma-fila">
                <div className="cuadrante">
                  {DIENTES_NINOS_INF_DER.map(renderDiente)}
                </div>
                <div className="cuadrante">
                  {DIENTES_NINOS_INF_IZQ.map(renderDiente)}
                </div>
              </div>
            </div>

            <div className="modal-campo">
              <label>Diagnóstico</label>
              <textarea
                rows={3}
                value={fichaDraft.diagnostico}
                disabled={guardandoFicha}
                onChange={(e) =>
                  setFichaDraft({ ...fichaDraft, diagnostico: e.target.value })
                }
              />
            </div>

            <div className="ficha-datos-paciente">
              <div className="modal-campo">
                <label>Dr (a):</label>
                <input type="text" readOnly value={turnoFicha.profesional} />
              </div>
              <div className="modal-campo">
                <label>Fecha:</label>
                <input
                  type="date"
                  value={fichaDraft.fecha_ficha}
                  disabled={guardandoFicha}
                  onChange={(e) =>
                    setFichaDraft({ ...fichaDraft, fecha_ficha: e.target.value })
                  }
                />
              </div>
            </div>

            <div className="modal-campo">
              <label>Notas del Doctor(a):</label>
              <textarea
                rows={3}
                value={fichaDraft.notas_doctor}
                disabled={guardandoFicha}
                onChange={(e) =>
                  setFichaDraft({ ...fichaDraft, notas_doctor: e.target.value })
                }
              />
            </div>

            <div className="modal-campo">
              <label>M.N. / M.P. del profesional</label>
              <input
                type="text"
                placeholder="Ej: M.P. 12345"
                value={fichaDraft.matricula}
                disabled={guardandoFicha}
                onChange={(e) =>
                  setFichaDraft({ ...fichaDraft, matricula: e.target.value })
                }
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
                disabled={guardandoFicha}
                onClick={() => setTurnoFicha(null)}
              >
                Cerrar
              </button>
              <button
                type="button"
                className="btn-guardar"
                disabled={guardandoFicha}
                onClick={guardarFichaClinica}
              >
                {guardandoFicha ? 'Guardando...' : 'Guardar Ficha'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
