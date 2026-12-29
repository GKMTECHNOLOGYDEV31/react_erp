import api from './authService';

export interface ConsultaAccesoResponse {
    success: boolean;
    token: string;
    tipo: 'DNI' | 'RUC';
    documento: string;
    numeroTicket: string;
    expira_en_minutos: number;
    message?: string;
}

export interface ConsultaResumen {
    total: number;
    enProceso: number;
    cerradas: number;
    ultimos30: number;
    smart: number;
    helpdesk: number;
    tipo: 'DNI' | 'RUC';
}

export interface ConsultaOt {
    id: number;
    numeroTicket: string;
    fecha: string | null;
    tipo: string;
    servicio: string;
    estado: string;
    cerrada: boolean;
    serie: string | null;
    falla: string | null;
    tieneVisitas: boolean;
    visitaSeleccionada: boolean;
    visitaId: number;
    pdf_url: string;
}

const TOKEN_KEY = 'consulta_token';
const DATA_KEY = 'consulta_data';

const headers = (token: string) => ({ 'X-Consulta-Token': token });

export const accesoCliente = (documento: string, numeroTicket: string) =>
    api.post<ConsultaAccesoResponse>('/consulta-cliente/acceso', { documento, numeroTicket });

export const getResumen = (token: string) =>
    api.get<{ success: boolean; data: ConsultaResumen }>('/consulta-cliente/resumen', { headers: headers(token) });

export const getOts = (token: string) =>
    api.get<{ success: boolean; data: ConsultaOt[] }>('/consulta-cliente/ots', { headers: headers(token) });

export const guardarConsulta = (data: ConsultaAccesoResponse) => {
    sessionStorage.setItem(TOKEN_KEY, data.token);
    sessionStorage.setItem(DATA_KEY, JSON.stringify(data));
};

export const obtenerConsulta = (): ConsultaAccesoResponse | null => {
    const token = sessionStorage.getItem(TOKEN_KEY);
    const raw = sessionStorage.getItem(DATA_KEY);
    if (!token || !raw) return null;
    try {
        return { ...(JSON.parse(raw) as ConsultaAccesoResponse), token };
    } catch {
        return null;
    }
};

export const limpiarConsulta = () => {
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(DATA_KEY);
};
