import React, { useMemo, useState } from 'react';
import {
  AVISOS_ALTA,
  AVISOS_TODOS,
  DURACIONES_OPCIONES,
  ESTADOS,
  MEDIOS_PAGO,
} from '../../constants/agenda';
import type {
  AvisoTurno,
  EstadoTurno,
  MedioPago,
  Profesional,
  Turno,
  TurnoPayload,
} from '../../types';
import {
  calcularEdad,
  formatearDuracion,
  obtenerHoyISO,
  validarFechaYHora,
} from '../../utils/fechaHora';
import { normalizarDni, normalizarTexto, slugClase } from '../../utils/formato';

interface TurnoFormProps {
  turnos: Turno[];
  profesionales: Profesional[];
  fechaSeleccionada: string;
  horaSeleccionada: string;
  onChangeFecha: (fecha: string) => void;
  onChangeHora: (hora: string) => void;
  onCrearTurno: (payload: TurnoPayload) => Promise<void>;
  permitirFechaPasada?: boolean;
  onTogglePermitirFechaPasada?: (permitir: boolean) => void;
}

export const TurnoForm: React.FC<TurnoFormProps> = ({
  turnos,
  profesionales,
  fechaSeleccionada,
  horaSeleccionada,
  onChangeFecha,
  onChangeHora,
  onCrearTurno,
  permitirFechaPasada = false,
  onTogglePermitirFechaPasada,
}) => {
  const [nombre, setNombre] = useState('');
  const [telefono, setTelefono] = useState('');
  const [duracionMinutos, setDuracionMinutos] = useState<number>(30);
  const [profesional, setProfesional] = useState('');
  const [prestacion, setPrestacion] = useState('');
  const [valor, setValor] = useState<string>('0');
  const [pagoProfesional, setPagoProfesional] = useState<string>('0');
  const [medioPago, setMedioPago] = useState<MedioPago>('Efectivo');
  const [estado, setEstado] = useState<EstadoTurno>('Falta pagar');
  const [aviso, setAviso] = useState<AvisoTurno>('Por confirmar');
  const [observaciones, setObservaciones] = useState('');
  const [dni, setDni] = useState('');
  const [fechaNacimiento, setFechaNacimiento] = useState('');
  const [tieneObraSocial, setTieneObraSocial] = useState(false);
  const [obraSocial, setObraSocial] = useState('');
  const [plan, setPlan] = useState('');
  const [nroAfiliado, setNroAfiliado] = useState('');
  const [direccionObraSocial, setDireccionObraSocial] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [exito, setExito] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const edadCalculada = useMemo(
    () => calcularEdad(fechaNacimiento),
    [fechaNacimiento]
  );

  const sugerenciasPacientes = useMemo(() => {
    const query = normalizarTexto(nombre || dni);
    if (!query || query.length < 2) return [];
    const dniQuery = normalizarDni(dni);
    const vistos = new Set<string>();
    const resultado: Turno[] = [];

    for (let i = turnos.length - 1; i >= 0; i--) {
      const t = turnos[i];
      const clave = normalizarDni(t.dni) || normalizarTexto(t.nombre);
      if (!clave || vistos.has(clave)) continue;

      const coincideNombre =
        nombre.trim().length >= 2 &&
        normalizarTexto(t.nombre).includes(normalizarTexto(nombre));
      const coincideDni =
        dniQuery.length >= 3 && normalizarDni(t.dni).includes(dniQuery);

      if (coincideNombre || coincideDni) {
        vistos.add(clave);
        resultado.push(t);
      }
      if (resultado.length >= 5) break;
    }
    return resultado;
  }, [dni, nombre, turnos]);

  const aplicarPacienteExistente = (paciente: Turno) => {
    setNombre(paciente.nombre);
    setTelefono(paciente.telefono || '');
    setDni(paciente.dni || '');
    setFechaNacimiento(paciente.fecha_nacimiento || '');
    const tieneOs = Boolean(paciente.tiene_obra_social);
    setTieneObraSocial(tieneOs);
    setObraSocial(tieneOs ? paciente.obra_social || '' : '');
    setPlan(tieneOs ? paciente.plan || '' : '');
    setNroAfiliado(tieneOs ? paciente.nro_afiliado || '' : '');
    setDireccionObraSocial(tieneOs ? paciente.direccion_obra_social || '' : '');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (enviando) return;
    setError(null);
    setExito(null);

    if (!nombre.trim()) {
      setError('Completá el nombre y apellido del paciente.');
      return;
    }
    if (!profesional.trim()) {
      setError('Seleccioná o ingresá un profesional.');
      return;
    }
    if (!prestacion.trim()) {
      setError('Indicá la prestación o motivo de consulta.');
      return;
    }

    const profConfig = profesionales.find(
      (p) => normalizarTexto(p.nombre) === normalizarTexto(profesional)
    );
    const validacionHorario = validarFechaYHora(
      fechaSeleccionada,
      horaSeleccionada,
      duracionMinutos,
      profConfig,
      permitirFechaPasada
    );
    if (validacionHorario) {
      setError(validacionHorario);
      return;
    }

    setEnviando(true);
    try {
      const payload: TurnoPayload = {
        nombre: nombre.trim(),
        telefono: telefono.trim(),
        fecha: fechaSeleccionada,
        hora: horaSeleccionada,
        duracion_minutos: duracionMinutos,
        profesional: profesional.trim(),
        prestacion: prestacion.trim(),
        valor: Number(valor) || 0,
        pago_profesional: Number(pagoProfesional) || 0,
        medio_pago: medioPago,
        estado,
        aviso,
        observaciones: observaciones.trim(),
        dni: dni.trim(),
        fecha_nacimiento: fechaNacimiento.trim(),
        edad: edadCalculada,
        tiene_obra_social: tieneObraSocial,
        obra_social: tieneObraSocial ? obraSocial.trim() || null : null,
        plan: tieneObraSocial ? plan.trim() || null : null,
        nro_afiliado: tieneObraSocial ? nroAfiliado.trim() || null : null,
        direccion_obra_social: tieneObraSocial
          ? direccionObraSocial.trim() || null
          : null,
      };

      await onCrearTurno(payload);
      setExito('Turno agendado correctamente.');
      setNombre('');
      setTelefono('');
      setPrestacion('');
      setObservaciones('');
      setDni('');
      setFechaNacimiento('');
      setTieneObraSocial(false);
      setObraSocial('');
      setPlan('');
      setNroAfiliado('');
      setDireccionObraSocial('');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo guardar el turno.'
      );
    } finally {
      setEnviando(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="formulario">
      <div className="campo">
        <label htmlFor="turnoNombre">Paciente (nombre y apellido)</label>
        <input
          id="turnoNombre"
          type="text"
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          placeholder="Ej: Martín Gómez"
          required
        />
        {sugerenciasPacientes.length > 0 && (
          <div className="preview-badges">
            <span className="preview-label">Autocompletar:</span>
            {sugerenciasPacientes.map((p) => (
              <button
                key={p.id}
                type="button"
                className="btn-sm btn-secundario"
                onClick={() => aplicarPacienteExistente(p)}
              >
                {p.nombre} {p.dni ? `(DNI ${p.dni})` : ''}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="campo">
        <label htmlFor="turnoTelefono">Teléfono / WhatsApp</label>
        <input
          id="turnoTelefono"
          type="tel"
          value={telefono}
          onChange={(e) => setTelefono(e.target.value)}
          placeholder="Ej: 2235123456"
        />
      </div>

      <div className="campo">
        <label htmlFor="turnoDni">DNI</label>
        <input
          id="turnoDni"
          type="text"
          value={dni}
          onChange={(e) => setDni(e.target.value)}
          placeholder="Sin puntos"
        />
      </div>

      <div className="campo">
        <label htmlFor="turnoFechaNac">
          Fecha de nacimiento
          {edadCalculada !== null ? ` · ${edadCalculada} años` : ''}
        </label>
        <input
          id="turnoFechaNac"
          type="date"
          max={obtenerHoyISO()}
          value={fechaNacimiento}
          onChange={(e) => setFechaNacimiento(e.target.value)}
        />
      </div>

      <div className="campo">
        <label htmlFor="turnoFecha">Fecha del turno</label>
        <input
          id="turnoFecha"
          type="date"
          value={fechaSeleccionada}
          onChange={(e) => onChangeFecha(e.target.value)}
          required
        />
      </div>

      <div className="campo">
        <label htmlFor="turnoHora">Horario</label>
        <input
          id="turnoHora"
          type="time"
          step={900}
          value={horaSeleccionada}
          onChange={(e) => onChangeHora(e.target.value)}
          required
        />
      </div>

      <div className="campo">
        <label htmlFor="turnoDuracion">Duración</label>
        <select
          id="turnoDuracion"
          value={duracionMinutos}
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
        <label htmlFor="turnoProfesional">Profesional</label>
        <select
          id="turnoProfesional"
          value={profesional}
          onChange={(e) => setProfesional(e.target.value)}
          required
        >
          <option value="">Seleccionar profesional...</option>
          {profesionales.map((p) => (
            <option key={p.id} value={p.nombre}>
              {p.nombre} {p.especialidad ? `(${p.especialidad})` : ''}
            </option>
          ))}
        </select>
      </div>

      <div className="campo">
        <label htmlFor="turnoPrestacion">Prestación</label>
        <input
          id="turnoPrestacion"
          type="text"
          value={prestacion}
          onChange={(e) => setPrestacion(e.target.value)}
          placeholder="Ej: Limpieza, Ortodoncia, Consulta"
          required
        />
      </div>

      <div className="campo">
        <label htmlFor="turnoValor">Valor consulta ($)</label>
        <input
          id="turnoValor"
          type="number"
          min={0}
          step="100"
          value={valor}
          onChange={(e) => setValor(e.target.value)}
        />
      </div>

      <div className="campo">
        <label htmlFor="turnoPagoProf">Pago profesional ($)</label>
        <input
          id="turnoPagoProf"
          type="number"
          min={0}
          step="100"
          value={pagoProfesional}
          onChange={(e) => setPagoProfesional(e.target.value)}
        />
      </div>

      <div className="campo">
        <label htmlFor="turnoMedioPago">Medio de pago</label>
        <select
          id="turnoMedioPago"
          className={`select-pago-${slugClase(medioPago)}`}
          value={medioPago}
          onChange={(e) => setMedioPago(e.target.value as MedioPago)}
        >
          {MEDIOS_PAGO.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
      </div>

      <div className="campo">
        <label htmlFor="turnoEstado">Estado</label>
        <select
          id="turnoEstado"
          className={`select-estado-${slugClase(estado)}`}
          value={estado}
          onChange={(e) => setEstado(e.target.value as EstadoTurno)}
        >
          {ESTADOS.map((est) => (
            <option key={est} value={est}>
              {est}
            </option>
          ))}
        </select>
      </div>

      <div className="campo">
        <label htmlFor="turnoAviso">Aviso / Seguimiento</label>
        <select
          id="turnoAviso"
          className={`select-aviso-${slugClase(aviso)}`}
          value={aviso}
          onChange={(e) => setAviso(e.target.value as AvisoTurno)}
        >
           {AVISOS_ALTA.map((av) => (
            <option key={av} value={av}>
              {av}
            </option>
          ))}
          {AVISOS_TODOS.filter(
            (av) => !AVISOS_ALTA.some((alta) => alta === av)
          ).map((av) => (
            <option key={av} value={av}>
              {av}
            </option>
          ))}
        </select>
      </div>

      <div className="campo campo-checkbox">
        <label>
          <input
            type="checkbox"
            checked={tieneObraSocial}
            onChange={(e) => setTieneObraSocial(e.target.checked)}
          />
          Paciente con obra social / prepaga
        </label>
      </div>

      {tieneObraSocial && (
        <div className="grupo-obra-social">
          <div className="campo">
            <label htmlFor="turnoObraSocial">Obra social</label>
            <input
              id="turnoObraSocial"
              type="text"
              value={obraSocial}
              onChange={(e) => setObraSocial(e.target.value)}
              placeholder="Ej: OSDE, Swiss Medical, IOMA"
            />
          </div>
          <div className="campo">
            <label htmlFor="turnoPlan">Plan</label>
            <input
              id="turnoPlan"
              type="text"
              value={plan}
              onChange={(e) => setPlan(e.target.value)}
              placeholder="Ej: 210, SMG02"
            />
          </div>
          <div className="campo">
            <label htmlFor="turnoNroAfiliado">N° de afiliado</label>
            <input
              id="turnoNroAfiliado"
              type="text"
              value={nroAfiliado}
              onChange={(e) => setNroAfiliado(e.target.value)}
            />
          </div>
          <div className="campo">
            <label htmlFor="turnoDirOs">Dirección / Sucursal OS</label>
            <input
              id="turnoDirOs"
              type="text"
              value={direccionObraSocial}
              onChange={(e) => setDireccionObraSocial(e.target.value)}
            />
          </div>
        </div>
      )}

      <div className="campo campo-observaciones">
        <label htmlFor="turnoObservaciones">Observaciones</label>
        <textarea
          id="turnoObservaciones"
          rows={2}
          value={observaciones}
          onChange={(e) => setObservaciones(e.target.value)}
          placeholder="Notas internas de recepción..."
        />
      </div>

      {onTogglePermitirFechaPasada && (
        <div className="campo campo-checkbox">
          <label>
            <input
              type="checkbox"
              checked={permitirFechaPasada}
              onChange={(e) => onTogglePermitirFechaPasada(e.target.checked)}
            />
            Permitir cargar turnos en fechas u horarios pasados (carga histórica)
          </label>
        </div>
      )}

      <div className="preview-badges">
        <span className="preview-label">Vista previa:</span>
        <span className={`badge estado-${slugClase(estado)}`}>{estado}</span>
        <span className={`badge pago-${slugClase(medioPago)}`}>{medioPago}</span>
        <span className={`badge aviso-${slugClase(aviso)}`}>{aviso}</span>
        <span className="badge badge-duracion">
          {formatearDuracion(duracionMinutos)}
        </span>
      </div>

      {error && (
        <div className="mensaje-error" role="alert">
          {error}
        </div>
      )}

      {exito && (
        <div className="mensaje-exito" role="status">
          {exito}
        </div>
      )}

      <button type="submit" className="btn_reservar" disabled={enviando}>
        {enviando ? 'Guardando turno...' : 'Agendar turno'}
      </button>
    </form>
  );
};
