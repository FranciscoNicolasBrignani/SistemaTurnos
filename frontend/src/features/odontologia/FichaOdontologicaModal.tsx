import React, { useState } from 'react';
import {
  DIENTES_ADULTOS_INF_DER,
  DIENTES_ADULTOS_INF_IZQ,
  DIENTES_ADULTOS_SUP_DER,
  DIENTES_ADULTOS_SUP_IZQ,
  DIENTES_NINOS_INF_DER,
  DIENTES_NINOS_INF_IZQ,
  DIENTES_NINOS_SUP_DER,
  DIENTES_NINOS_SUP_IZQ,
} from '../../constants/agenda';
import type { CaraDiente, EstadoCara, FichaClinica, Turno } from '../../types';
import { obtenerHoyISO } from '../../utils/fechaHora';

interface FichaOdontologicaModalProps {
  turno: Turno;
  fichaInicial: FichaClinica | null;
  guardando: boolean;
  error: string | null;
  onGuardar: (ficha: FichaClinica) => Promise<void>;
  onCerrar: () => void;
}

const ORDEN_ESTADOS: EstadoCara[] = ['', 'caries', 'arreglado', 'ausente'];

export const FichaOdontologicaModal: React.FC<FichaOdontologicaModalProps> = ({
  turno,
  fichaInicial,
  guardando,
  error,
  onGuardar,
  onCerrar,
}) => {
  const [draft, setDraft] = useState<FichaClinica>(() =>
    fichaInicial
      ? {
          odontograma: { ...(fichaInicial.odontograma || {}) },
          diagnostico: fichaInicial.diagnostico || '',
          notas_doctor: fichaInicial.notas_doctor || '',
          matricula: fichaInicial.matricula || '',
          fecha_ficha: fichaInicial.fecha_ficha || turno.fecha || obtenerHoyISO(),
        }
      : {
          odontograma: {},
          diagnostico: '',
          notas_doctor: '',
          matricula: '',
          fecha_ficha: turno.fecha || obtenerHoyISO(),
        }
  );

  const rotarCara = (pieza: string, cara: CaraDiente) => {
    setDraft((prev) => {
      const actualPieza = prev.odontograma[pieza] || {};
      const actual = actualPieza[cara] || '';
      const siguiente =
        ORDEN_ESTADOS[(ORDEN_ESTADOS.indexOf(actual) + 1) % ORDEN_ESTADOS.length];
      return {
        ...prev,
        odontograma: {
          ...prev.odontograma,
          [pieza]: { ...actualPieza, [cara]: siguiente },
        },
      };
    });
  };

  const renderDiente = (pieza: string) => {
    const estadoPieza = draft.odontograma[pieza] || {};
    const color = (cara: CaraDiente) => {
      const estado = estadoPieza[cara];
      if (estado === 'caries') return '#e53935';
      if (estado === 'arreglado') return '#1e88e5';
      if (estado === 'ausente') return '#616161';
      return '#ffffff';
    };

    return (
      <div key={pieza} className="diente-item">
        <span className="diente-num">{pieza}</span>
        <svg viewBox="0 0 40 40" className="diente-svg">
          <polygon
            points="0,0 40,0 30,10 10,10"
            fill={color('top')}
            stroke="#333"
            strokeWidth="1"
            onClick={() => rotarCara(pieza, 'top')}
          />
          <polygon
            points="0,40 40,40 30,30 10,30"
            fill={color('bottom')}
            stroke="#333"
            strokeWidth="1"
            onClick={() => rotarCara(pieza, 'bottom')}
          />
          <polygon
            points="0,0 10,10 10,30 0,40"
            fill={color('left')}
            stroke="#333"
            strokeWidth="1"
            onClick={() => rotarCara(pieza, 'left')}
          />
          <polygon
            points="40,0 30,10 30,30 40,40"
            fill={color('right')}
            stroke="#333"
            strokeWidth="1"
            onClick={() => rotarCara(pieza, 'right')}
          />
          <rect
            x="10"
            y="10"
            width="20"
            height="20"
            fill={color('center')}
            stroke="#333"
            strokeWidth="1"
            onClick={() => rotarCara(pieza, 'center')}
          />
        </svg>
      </div>
    );
  };

  return (
    <div className="modal-backdrop modal-backdrop-ficha">
      <div className="modal-contenido modal-ficha">
        <div className="ficha-header">
          <div>
            <h3>Ficha odontológica · {turno.nombre}</h3>
            <small className="ficha-subtitulo">
              DNI: {turno.dni || '-'} · Tel: {turno.telefono || '-'}
            </small>
          </div>
          <button
            type="button"
            className="btn-ver-calendario btn-sm no-print"
            disabled={guardando}
            onClick={() => window.print()}
          >
            Imprimir / Descargar PDF
          </button>
        </div>

        <div className="ficha-leyenda">
          <span className="ficha-leyenda-titulo">Caras:</span>
          <span className="leyenda-item leyenda-sin-marcar">
            <i className="swatch" />
            <span>Sin marcar</span>
          </span>
          <span className="leyenda-item leyenda-caries">
            <i className="swatch" />
            <span>Caries</span>
          </span>
          <span className="leyenda-item leyenda-arreglado">
            <i className="swatch" />
            <span>Arreglado</span>
          </span>
          <span className="leyenda-item leyenda-ausente">
            <i className="swatch" />
            <span>Ausente</span>
          </span>
        </div>

        <div className="odontograma-grid">
          <div className="arcada-fila">
            <div className="cuadrante-bloque">
              {DIENTES_ADULTOS_SUP_DER.map(renderDiente)}
            </div>
            <div className="cuadrante-bloque">
              {DIENTES_ADULTOS_SUP_IZQ.map(renderDiente)}
            </div>
          </div>
          <div className="arcada-fila">
            <div className="cuadrante-bloque">
              {DIENTES_NINOS_SUP_DER.map(renderDiente)}
            </div>
            <div className="cuadrante-bloque">
              {DIENTES_NINOS_SUP_IZQ.map(renderDiente)}
            </div>
          </div>
          <div className="arcada-fila">
            <div className="cuadrante-bloque">
              {DIENTES_NINOS_INF_DER.map(renderDiente)}
            </div>
            <div className="cuadrante-bloque">
              {DIENTES_NINOS_INF_IZQ.map(renderDiente)}
            </div>
          </div>
          <div className="arcada-fila">
            <div className="cuadrante-bloque">
              {DIENTES_ADULTOS_INF_DER.map(renderDiente)}
            </div>
            <div className="cuadrante-bloque">
              {DIENTES_ADULTOS_INF_IZQ.map(renderDiente)}
            </div>
          </div>
        </div>

        <div className="modal-campo">
          <label>Diagnóstico</label>
          <textarea
            rows={2}
            value={draft.diagnostico}
            disabled={guardando}
            onChange={(e) => setDraft({ ...draft, diagnostico: e.target.value })}
          />
        </div>

        <div className="ficha-datos-paciente">
          <div className="modal-campo">
            <label>Profesional</label>
            <input type="text" readOnly value={turno.profesional} />
          </div>
          <div className="modal-campo">
            <label>Fecha</label>
            <input
              type="date"
              value={draft.fecha_ficha}
              disabled={guardando}
              onChange={(e) => setDraft({ ...draft, fecha_ficha: e.target.value })}
            />
          </div>
          <div className="modal-campo">
            <label>Matrícula</label>
            <input
              type="text"
              value={draft.matricula}
              disabled={guardando}
              onChange={(e) => setDraft({ ...draft, matricula: e.target.value })}
            />
          </div>
        </div>

        <div className="modal-campo">
          <label>Notas del doctor/a</label>
          <textarea
            rows={3}
            value={draft.notas_doctor}
            disabled={guardando}
            onChange={(e) => setDraft({ ...draft, notas_doctor: e.target.value })}
          />
        </div>

        {error && (
          <div className="mensaje-error" role="alert">
            {error}
          </div>
        )}

        <div className="modal-botones no-print">
          <button
            type="button"
            className="btn-cancelar"
            disabled={guardando}
            onClick={onCerrar}
          >
            Cerrar
          </button>
          <button
            type="button"
            className="btn-guardar"
            disabled={guardando}
            onClick={() => void onGuardar(draft)}
          >
            {guardando ? 'Guardando...' : 'Guardar ficha'}
          </button>
        </div>
      </div>
    </div>
  );
};
