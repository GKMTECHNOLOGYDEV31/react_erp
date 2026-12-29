import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toastr from 'toastr';
import 'toastr/build/toastr.min.css';
import {
    ConsultaAccesoResponse,
    ConsultaOt,
    ConsultaResumen,
    getOts,
    getResumen,
    limpiarConsulta,
    obtenerConsulta,
} from '../../services/consultaService';

const POR_PAGINA = 10;

const ResultadoConsulta: React.FC = () => {
    const navigate = useNavigate();
    const pushRef = useRef(false);
    const [consulta, setConsulta] = useState<ConsultaAccesoResponse | null>(null);
    const [resumen, setResumen] = useState<ConsultaResumen | null>(null);
    const [ots, setOts] = useState<ConsultaOt[]>([]);
    const [loading, setLoading] = useState(true);
    const [busqueda, setBusqueda] = useState('');
    const [pagina, setPagina] = useState(1);
    const [modalInforme, setModalInforme] = useState<{ url: string; titulo: string } | null>(null);

    // Retroceder = cerrar la consulta y volver al login (hay que volver a validar)
    useEffect(() => {
        if (!pushRef.current) {
            window.history.pushState({ consultaResultado: true }, '');
            pushRef.current = true;
        }
        const onPop = () => {
            limpiarConsulta();
            navigate('/', { replace: true });
        };
        window.addEventListener('popstate', onPop);
        return () => window.removeEventListener('popstate', onPop);
    }, [navigate]);

    useEffect(() => {
        const data = obtenerConsulta();
        if (!data) {
            navigate('/', { replace: true });
            return;
        }
        setConsulta(data);

        Promise.all([getResumen(data.token), getOts(data.token)])
            .then(([r, o]) => {
                setResumen(r.data.data);
                const lista = o.data.data || [];
                setOts(lista);

                // Al ingresar, abrir primero el informe del ticket consultado
                const ticketConsultado = ((data as any).numeroTicket || (data as any).numeroOT || '').trim().toLowerCase();
                const otConsultada = lista.find(
                    (ot) => ((ot as any).numeroTicket || (ot as any).numeroOT || '').trim().toLowerCase() === ticketConsultado
                );
                if (otConsultada?.tieneVisitas && otConsultada.pdf_url) {
                    window.open(otConsultada.pdf_url, '_blank', 'noopener,noreferrer');
                    setModalInforme({
                        url: otConsultada.pdf_url,
                        titulo: `Informe ${otConsultada.numeroTicket}`,
                    });
                } else if (otConsultada && !otConsultada.tieneVisitas) {
                    toastr.info('El ticket consultado aún no tiene informe disponible.', 'Sin informe');
                }
            })
            .catch((error: any) => {
                if (error.response?.status === 401) {
                    limpiarConsulta();
                    toastr.error('La consulta expiró. Vuelve a validar tu documento y Ticket.', 'Sesión expirada');
                    navigate('/', { replace: true });
                    return;
                }
                toastr.error('No se pudo cargar la información', 'Error');
            })
            .finally(() => setLoading(false));
    }, [navigate]);

    useEffect(() => {
        setPagina(1);
    }, [busqueda]);

    const filtrados = useMemo(() => {
        const q = busqueda.trim().toLowerCase();
        if (!q) return ots;
        return ots.filter((ot) =>
            [ot.numeroTicket, ot.tipo, ot.servicio, ot.estado, ot.serie, ot.falla]
                .some((valor) => (valor || '').toLowerCase().includes(q))
        );
    }, [ots, busqueda]);

    const totalPaginas = Math.max(1, Math.ceil(filtrados.length / POR_PAGINA));
    const paginaActual = Math.min(pagina, totalPaginas);
    const inicio = (paginaActual - 1) * POR_PAGINA;
    const visibles = filtrados.slice(inicio, inicio + POR_PAGINA);
    const desde = filtrados.length === 0 ? 0 : inicio + 1;
    const hasta = Math.min(inicio + POR_PAGINA, filtrados.length);

    const numerosPagina = (): (number | string)[] => {
        if (totalPaginas <= 7) return Array.from({ length: totalPaginas }, (_, i) => i + 1);
        const items: (number | string)[] = [1];
        const start = Math.max(2, paginaActual - 1);
        const end = Math.min(totalPaginas - 1, paginaActual + 1);
        if (start > 2) items.push('...');
        for (let p = start; p <= end; p++) items.push(p);
        if (end < totalPaginas - 1) items.push('...');
        items.push(totalPaginas);
        return items;
    };

    const cambiarDocumento = () => {
        limpiarConsulta();
        navigate('/', { replace: true });
    };

    if (loading) {
        return (
            <div className="min-h-screen flex flex-col items-center justify-center bg-gradient-to-br from-gray-50 to-gray-200">
                <div className="w-10 h-10 border-4 border-[#D11D1D]/20 border-t-[#D11D1D] rounded-full animate-spin" />
                <p className="mt-4 text-sm text-gray-600">Cargando tus Tickets...</p>
            </div>
        );
    }

    const esRuc = consulta?.tipo === 'RUC';

    return (
        <div className="min-h-screen bg-gradient-to-br from-gray-50 via-white to-gray-100 py-8 px-4">
            {/* Modal informe (primera instancia al ingresar) */}
            {modalInforme && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
                    <div className="bg-white w-full max-w-md rounded-xl shadow-2xl overflow-hidden">
                        <div className="flex items-center justify-between px-5 py-3 border-b border-gray-200 bg-gray-50">
                            <h3 className="text-base font-semibold text-gray-800">{modalInforme.titulo}</h3>
                            <button
                                type="button"
                                onClick={() => setModalInforme(null)}
                                aria-label="Cerrar informe"
                                className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-gray-500 hover:text-gray-800 hover:bg-gray-200 transition"
                            >
                                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                                </svg>
                            </button>
                        </div>
                        <div className="p-6 text-center">
                            <span className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-[#D11D1D]/10 text-[#D11D1D] mb-4">
                                <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                                </svg>
                            </span>
                            <p className="text-sm text-gray-600 mb-5">
                                Se abrió el informe en una pestaña nueva. Cerrá este modal para ver el listado de tickets asociados.
                            </p>
                            <button
                                type="button"
                                onClick={() => window.open(modalInforme.url, '_blank', 'noopener,noreferrer')}
                                className="inline-flex items-center gap-2 bg-[#D11D1D] hover:bg-[#9E1515] text-white text-sm font-semibold px-4 py-2.5 rounded-lg shadow-sm transition"
                            >
                                Ver informe PDF
                            </button>
                        </div>
                    </div>
                </div>
            )}

            <div className="max-w-6xl mx-auto">
                {/* Cabecera */}
                <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
                    <div>
                        <div className="flex items-center gap-3">
                            <span className="flex items-center justify-center w-10 h-10 rounded-full bg-[#D11D1D]/10 text-[#D11D1D]">
                                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                                </svg>
                            </span>
                            <h1 className="text-2xl font-bold text-gray-800">Mis Tickets</h1>
                        </div>
                        <p className="text-sm text-gray-500 mt-2">
                            Documento: <strong className="text-gray-700">{consulta?.documento}</strong>
                            <span className="mx-2 text-gray-300">|</span>
                            Validado con Ticket <strong className="text-gray-700">{(consulta as any)?.numeroTicket || (consulta as any)?.numeroOT}</strong>
                            <span className="mx-2 text-gray-300">|</span>
                            <span className="uppercase font-semibold text-[#D11D1D]">{consulta?.tipo}</span>
                        </p>
                    </div>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 text-xs font-semibold px-3 py-1.5">
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                        </svg>
                        Solo lectura
                    </span>
                </div>

                {/* Mini dashboard (solo RUC) */}
                {esRuc && resumen && (
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
                        <Card titulo="Total Tickets" valor={resumen.total} color="text-gray-800" bg="bg-gray-100" />
                        <Card titulo="En proceso" valor={resumen.enProceso} color="text-blue-600" bg="bg-blue-50" />
                        <Card titulo="Cerradas" valor={resumen.cerradas} color="text-emerald-600" bg="bg-emerald-50" />
                        <Card titulo="Últimos 30 días" valor={resumen.ultimos30} color="text-violet-600" bg="bg-violet-50" />
                    </div>
                )}

                {/* Listado */}
                <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
                    <div className="px-5 py-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3">
                        <div>
                            <h2 className="font-semibold text-gray-800">Listado de Tickets</h2>
                            <p className="text-xs text-gray-500 mt-0.5">
                                Mostrando <strong>{desde}–{hasta}</strong> de{' '}
                                <strong>{filtrados.length}</strong>
                                {filtrados.length !== ots.length && ` (de ${ots.length} en total)`}
                            </p>
                        </div>

                        <div className="relative w-full sm:w-80">
                            <svg
                                className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400"
                                fill="none"
                                stroke="currentColor"
                                viewBox="0 0 24 24"
                            >
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                            </svg>
                            <input
                                value={busqueda}
                                onChange={(e) => setBusqueda(e.target.value)}
                                placeholder="Buscar por N° Ticket, servicio, estado, serie o falla"
                                className="w-full pl-9 pr-9 py-2 text-sm border border-gray-200 rounded-lg focus:ring-2 focus:ring-[#D11D1D] focus:border-[#D11D1D] outline-none transition"
                            />
                            {busqueda && (
                                <button
                                    type="button"
                                    onClick={() => setBusqueda('')}
                                    aria-label="Limpiar búsqueda"
                                    className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-[#D11D1D]"
                                >
                                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                                    </svg>
                                </button>
                            )}
                        </div>
                    </div>

                    {visibles.length === 0 ? (
                        <div className="p-10 text-center">
                            <span className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-gray-100 text-gray-400">
                                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.172 16.172a4 4 0 015.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                                </svg>
                            </span>
                            <p className="mt-3 text-sm font-medium text-gray-700">
                                {ots.length === 0 ? 'No tienes Tickets registrados' : 'No hay Tickets que coincidan con la búsqueda'}
                            </p>
                            {ots.length > 0 && (
                                <button onClick={() => setBusqueda('')} className="mt-2 text-xs font-semibold text-[#D11D1D] hover:underline">
                                    Limpiar búsqueda
                                </button>
                            )}
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="min-w-full text-sm">
                                <thead className="bg-gray-50/80 text-gray-600 uppercase text-[11px] tracking-wide">
                                    <tr>
                                        <th className="px-4 py-3 text-center">N° Ticket</th>
                                        <th className="px-4 py-3 text-center">Fecha</th>
                                        <th className="px-4 py-3 text-center">Tipo</th>
                                        <th className="px-4 py-3 text-center">Servicio</th>
                                        <th className="px-4 py-3 text-center">Estado</th>
                                        <th className="px-4 py-3 text-center">Serie</th>
                                        <th className="px-4 py-3 text-center">Informe</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100">
                                    {visibles.map((ot) => (
                                        <tr key={ot.id} className="hover:bg-gray-50/70 transition-colors">
                                            <td className="px-4 py-3 text-center font-semibold text-gray-800">{ot.numeroTicket}</td>
                                            <td className="px-4 py-3 text-center text-gray-600 whitespace-nowrap">{ot.fecha}</td>
                                            <td className="px-4 py-3 text-center">
                                                <span className={`text-xs font-semibold px-2 py-1 rounded ${ot.tipo === 'SMART TV' ? 'bg-indigo-50 text-indigo-700' : 'bg-sky-50 text-sky-700'}`}>
                                                    {ot.tipo}
                                                </span>
                                            </td>
                                            <td className="px-4 py-3 text-center text-gray-600">{ot.servicio}</td>
                                            <td className="px-4 py-3 text-center">
                                                <span className={`px-2 py-1 rounded text-xs ${ot.cerrada ? 'bg-emerald-50 text-emerald-700' : 'bg-blue-50 text-blue-700'}`}>
                                                    {ot.estado}
                                                </span>
                                            </td>
                                            <td className="px-4 py-3 text-center text-gray-600">{ot.serie || '-'}</td>
                                            <td className="px-4 py-3 text-center">
                                                {ot.tieneVisitas ? (
                                                    <button
                                                        onClick={() => window.open(ot.pdf_url, '_blank', 'noopener,noreferrer')}
                                                        title={ot.visitaSeleccionada ? 'Informe de la visita seleccionada' : 'Informe de la última visita registrada'}
                                                        className="inline-flex items-center gap-1.5 bg-[#D11D1D] hover:bg-[#9E1515] text-white text-xs font-semibold px-3 py-2 rounded-lg shadow-sm hover:shadow transition"
                                                    >
                                                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                                                        </svg>
                                                        Ver informe PDF
                                                    </button>
                                                ) : (
                                                    <button
                                                        disabled
                                                        title="El técnico aún no registra visitas para este Ticket"
                                                        className="inline-flex items-center gap-1.5 bg-gray-100 text-gray-400 text-xs font-semibold px-3 py-2 rounded-lg cursor-not-allowed"
                                                    >
                                                        Sin informe aún
                                                    </button>
                                                )}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}

                    {/* Paginación */}
                    {filtrados.length > 0 && (
                        <div className="px-5 py-3 border-t border-gray-100 flex flex-wrap items-center justify-between gap-3">
                            <p className="text-xs text-gray-500">
                                Página <strong className="text-gray-700">{paginaActual}</strong> de{' '}
                                <strong className="text-gray-700">{totalPaginas}</strong>
                            </p>
                            <div className="flex items-center gap-1">
                                <button
                                    onClick={() => setPagina((p) => Math.max(1, p - 1))}
                                    disabled={paginaActual === 1}
                                    className="px-2.5 py-1.5 rounded border border-gray-200 text-xs text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
                                >
                                    Anterior
                                </button>
                                {numerosPagina().map((n, i) =>
                                    typeof n === 'number' ? (
                                        <button
                                            key={`${n}-${i}`}
                                            onClick={() => setPagina(n)}
                                            className={`min-w-[30px] px-2 py-1.5 rounded text-xs font-semibold transition ${
                                                n === paginaActual
                                                    ? 'bg-[#D11D1D] text-white shadow-sm'
                                                    : 'text-gray-600 hover:bg-gray-100'
                                            }`}
                                        >
                                            {n}
                                        </button>
                                    ) : (
                                        <span key={`dots-${i}`} className="px-1 text-gray-400 text-xs">…</span>
                                    )
                                )}
                                <button
                                    onClick={() => setPagina((p) => Math.min(totalPaginas, p + 1))}
                                    disabled={paginaActual === totalPaginas}
                                    className="px-2.5 py-1.5 rounded border border-gray-200 text-xs text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
                                >
                                    Siguiente
                                </button>
                            </div>
                        </div>
                    )}
                </div>

                <div className="mt-6 text-center">
                    <button
                        onClick={cambiarDocumento}
                        className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-[#D11D1D] transition-colors"
                    >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
                        </svg>
                        Cambiar documento / Ticket
                    </button>
                    <p className="text-[11px] text-gray-400 mt-2">Al retroceder o salir, se cierra la consulta y debes validar nuevamente.</p>
                </div>
            </div>
        </div>
    );
};

const Card = ({
    titulo,
    valor,
    color,
    bg,
}: {
    titulo: string;
    valor: number;
    color: string;
    bg: string;
}) => (
    <div className={`${bg} rounded-xl border border-white/60 shadow-sm p-5 transition-transform hover:-translate-y-0.5`}>
        <p className="text-[11px] text-gray-500 uppercase tracking-wide font-semibold">{titulo}</p>
        <p className={`text-3xl font-bold mt-2 ${color}`}>{valor.toLocaleString()}</p>
    </div>
);

export default ResultadoConsulta;
