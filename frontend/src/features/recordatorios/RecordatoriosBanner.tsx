import React from 'react';
import type { Turno } from '../../types';
import { formatearFecha } from '../../utils/fechaHora';
import { formatearMoneda } from '../../utils/formato';
import { construirUrlWhatsApp } from '../../utils/whatsapp';

interface RecordatoriosBannerProps {
  turnos: Turno[];
  idsOcupados: Set<string>;
  onMarcarPagado: (turno: Turno) => void;
  onDescartar: (turnoId: number) => void;
}

export const RecordatoriosBanner: React.FC<RecordatoriosBannerProps> = ({
  turnos,
  idsOcupados,
  onMarcarPagado,
  onDescartar,
}) => {
  if (turnos.length === 0) return null;

  return (
    <section className="recordatorio-whatsapp-banner no-print" role="alert">
      <div className="recordatorio-whatsapp-header">
        <h3>Recordatorio de WhatsApp ({turnos.length})</h3>
        <span className="recordatorio-whatsapp-subtitulo">
          Turnos en &ldquo;Falta pagar&rdquo; que cumplieron el umbral de tiempo
        </span>
      </div>

      <div className="recordatorio-whatsapp-lista">
        {turnos.map((turno) => {
          const pagando = idsOcupados.has(`pagar-turno-${turno.id}`);
          const descartando = idsOcupados.has(`descartar-recordatorio-${turno.id}`);

          return (
            <div key={turno.id} className="recordatorio-whatsapp-item">
              <div className="recordatorio-whatsapp-info">
                <strong>{turno.nombre}</strong> · Tel: {turno.telefono || 'Sin teléfono'}
                <div>
                  {formatearFecha(turno.fecha)} {turno.hora} hs ({turno.profesional}) ·{' '}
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
                  disabled={pagando || descartando}
                  onClick={() => onMarcarPagado(turno)}
                >
                  {pagando ? 'Guardando...' : 'Marcar Pago'}
                </button>
                <button
                  type="button"
                  className="btn-cancelar btn-sm"
                  disabled={pagando || descartando}
                  onClick={() => onDescartar(turno.id)}
                >
                  {descartando ? 'Descartando...' : 'Descartar'}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
