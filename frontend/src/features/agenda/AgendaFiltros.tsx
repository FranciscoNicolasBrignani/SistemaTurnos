import React from 'react';
import { AVISOS_TODOS, ESTADOS, MEDIOS_PAGO } from '../../constants/agenda';
import type { Profesional } from '../../types';

export interface FiltrosAgendaState {
    fecha: string;
    profesional: string;
    busqueda: string;
    estado: string;
    medioPago: string;
    aviso: string;
    soloOcupados: boolean;
}

interface AgendaFiltrosProps {
    filtros: FiltrosAgendaState;
    profesionales: Profesional[];
    onChange: (next: FiltrosAgendaState) => void;
    onLimpiar: () => void;
}

export const AgendaFiltros: React.FC<AgendaFiltrosProps> = ({
    filtros,
    profesionales,
    onChange,
    onLimpiar,
}) => {
    const actualizar = <K extends keyof FiltrosAgendaState>(
        campo: K,
        valor: FiltrosAgendaState[K]
    ) => {
        onChange({ ...filtros, [campo]: valor });
    };

    return (
        <div className="filtros-panel filtros-panel-4">
            <div className="filtro-campo">
                <label htmlFor="filtroFecha">Fecha</label>
                <input
                    id="filtroFecha"
                    type="date"
                    value={filtros.fecha}
                    onChange={(e) => actualizar('fecha', e.target.value)}
                />
            </div>

            <div className="filtro-campo">
                <label htmlFor="filtroProfesional">Profesional</label>
                <select
                    id="filtroProfesional"
                    value={filtros.profesional}
                    onChange={(e) => actualizar('profesional', e.target.value)}
                >
                    <option value="">Todos</option>
                    {profesionales.map((p) => (
                        <option key={p.id} value={p.nombre}>
                            {p.nombre}
                        </option>
                    ))}
                </select>
            </div>

            <div className="filtro-campo">
                <label htmlFor="filtroBusqueda">Paciente / DNI / Prestación</label>
                <input
                    type="search"
                    value={filtros.busqueda}
                    placeholder="Buscar paciente, DNI o prestación..."
                    onChange={(e) =>
                        onChange({
                            ...filtros,
                            busqueda: e.target.value,
                        })
                    }
                />
            </div>

            <div className="filtro-campo">
                <label htmlFor="filtroEstado">Estado</label>
                <select
                    id="filtroEstado"
                    value={filtros.estado}
                    onChange={(e) => actualizar('estado', e.target.value)}
                >
                    <option value="">Todos</option>
                    {ESTADOS.map((est) => (
                        <option key={est} value={est}>
                            {est}
                        </option>
                    ))}
                </select>
            </div>

            <div className="filtro-campo">
                <label htmlFor="filtroPago">Medio de pago</label>
                <select
                    id="filtroPago"
                    value={filtros.medioPago}
                    onChange={(e) => actualizar('medioPago', e.target.value)}
                >
                    <option value="">Todos</option>
                    {MEDIOS_PAGO.map((mp) => (
                        <option key={mp} value={mp}>
                            {mp}
                        </option>
                    ))}
                </select>
            </div>

            <div className="filtro-campo">
                <label htmlFor="filtroAviso">Aviso</label>
                <select
                    id="filtroAviso"
                    value={filtros.aviso}
                    onChange={(e) => actualizar('aviso', e.target.value)}
                >
                    <option value="">Todos</option>
                    {AVISOS_TODOS.map((av) => (
                        <option key={av} value={av}>
                            {av}
                        </option>
                    ))}
                </select>
            </div>

            <div className="filtro-acciones">
                <label className="filtro-campo" style={{ marginRight: 'auto', flexDirection: 'row', alignItems: 'center', gap: '0.45rem' }}>
                    <input
                        type="checkbox"
                        checked={filtros.soloOcupados}
                        onChange={(e) => actualizar('soloOcupados', e.target.checked)}
                    />
                    <span>Solo turnos ocupados</span>
                </label>

                <button
                    type="button"
                    className="btn-sm btn-limpiar-filtros"
                    onClick={onLimpiar}
                >
                    Limpiar filtros
                </button>
            </div>
        </div>
    );
};
