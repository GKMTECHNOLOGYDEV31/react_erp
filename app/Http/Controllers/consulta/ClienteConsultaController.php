<?php

namespace App\Http\Controllers\consulta;

use App\Http\Controllers\Controller;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class ClienteConsultaController extends Controller
{
    private const TTL_MINUTOS = 20;

    private const SERVICIOS_HELPDESK = [
        1 => 'soporte',
        2 => 'levantamiento',
        5 => 'ejecucion',
        6 => 'laboratorio',
    ];

    /**
     * Acceso de solo lectura: exige documento (DNI/RUC) + número de OT.
     * No crea sesión de usuario ni permite editar nada.
     */
    public function acceso(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'documento' => 'required|string|max:30',
            'numeroTicket' => 'required_without:numeroOT|string|max:60',
            'numeroOT' => 'required_without:numeroTicket|string|max:60',
        ]);

        $documento = preg_replace('/\D/', '', $validated['documento']);
        $numeroTicket = trim($validated['numeroTicket'] ?? $validated['numeroOT']);

        if (!in_array(strlen($documento), [8, 11], true)) {
            return response()->json([
                'success' => false,
                'message' => 'El documento debe ser un DNI (8 dígitos) o RUC (11 dígitos).',
            ], 422);
        }

        $tipo = strlen($documento) === 11 ? 'RUC' : 'DNI';
        $idTipoDocumento = strlen($documento) === 11 ? 9 : 8;

        $clienteIds = DB::table('cliente')
            ->where('documento', $documento)
            ->pluck('idCliente')
            ->all();

        $clienteIdsPorTipo = DB::table('cliente')
            ->where('documento', $documento)
            ->where('idTipoDocumento', $idTipoDocumento)
            ->pluck('idCliente')
            ->all();

        if (!empty($clienteIdsPorTipo)) {
            $clienteIds = $clienteIdsPorTipo;
        }

        $generalIds = DB::table('clientegeneral')
            ->where('documento', $documento)
            ->pluck('idClienteGeneral')
            ->all();

        $tiendaIds = DB::table('tienda')
            ->whereIn('idCliente', $clienteIds)
            ->when(!empty($generalIds), fn ($q) => $q->orWhereIn('idClienteGeneral', $generalIds))
            ->pluck('idTienda')
            ->all();

        $ticket = DB::table('tickets')
            ->where('numero_ticket', $numeroTicket)
            ->first();

        $pertenece = $ticket && (
            in_array((int) $ticket->idCliente, array_map('intval', $clienteIds), true)
            || (!empty($generalIds) && in_array((int) $ticket->idClienteGeneral, array_map('intval', $generalIds), true))
            || (!empty($tiendaIds) && in_array((int) $ticket->idTienda, array_map('intval', $tiendaIds), true))
        );

        if (!$pertenece) {
            return response()->json([
                'success' => false,
                'message' => 'No encontramos una orden de trabajo con ese documento y número de OT.',
            ], 404);
        }

        $session = [
            'documento' => $documento,
            'tipo' => $tipo,
            'clientes' => array_map('intval', $clienteIds),
            'generales' => array_map('intval', $generalIds),
            'tiendas' => array_map('intval', $tiendaIds),
        ];

        $token = Str::random(64);
        Cache::put($this->cacheKey($token), $session, Carbon::now()->addMinutes(self::TTL_MINUTOS));

        return response()->json([
            'success' => true,
            'token' => $token,
            'tipo' => $tipo,
            'documento' => $documento,
            'numeroTicket' => $numeroTicket,
            'numeroOT' => $numeroTicket,
            'expira_en_minutos' => self::TTL_MINUTOS,
        ]);
    }

    public function resumen(Request $request): JsonResponse
    {
        $session = $this->session($request);
        if (!$session) {
            return $this->unauthorized();
        }

        $query = $this->otsQuery($session);
        $total = (clone $query)->count();
        $ultimos30 = (clone $query)
            ->where('t.fecha_creacion', '>=', Carbon::now()->subDays(30))
            ->count();

        $ids = (clone $query)->pluck('t.idTickets')->all();
        $cerradas = 0;
        if (!empty($ids)) {
            $cerradas = DB::table('ticketflujo as tf')
                ->whereIn('tf.idTicket', $ids)
                ->where('tf.idEstadflujo', 4)
                ->whereRaw('tf.idTicketFlujo = (SELECT MAX(tf2.idTicketFlujo) FROM ticketflujo tf2 WHERE tf2.idTicket = tf.idTicket)')
                ->count();
        }

        $smart = (clone $query)->where('t.idTipotickets', 1)->count();

        return response()->json([
            'success' => true,
            'data' => [
                'tipo' => $session['tipo'],
                'total' => $total,
                'enProceso' => max(0, $total - $cerradas),
                'cerradas' => $cerradas,
                'ultimos30' => $ultimos30,
                'smart' => $smart,
                'helpdesk' => $total - $smart,
            ],
        ]);
    }

    public function ots(Request $request): JsonResponse
    {
        $session = $this->session($request);
        if (!$session) {
            return $this->unauthorized();
        }

        $rows = $this->otsQuery($session)
            ->orderByDesc('t.fecha_creacion')
            ->limit(1000)
            ->get();

        $ids = $rows->pluck('idTickets')->all();
        $visitasPorTicket = [];
        $seleccionadas = [];
        if (!empty($ids)) {
            $visitasPorTicket = DB::table('visitas')
                ->whereIn('idTickets', $ids)
                ->select('idTickets', DB::raw('MAX(idVisitas) as idVisitas'))
                ->groupBy('idTickets')
                ->get()
                ->keyBy('idTickets')
                ->all();

            $seleccionadas = DB::table('seleccionarvisita')
                ->whereIn('idTickets', $ids)
                ->pluck('idVisitas', 'idTickets')
                ->all();
        }

        $ultimoEstado = [];
        if (!empty($ids)) {
            $flujos = DB::table('ticketflujo')
                ->whereIn('idTicket', $ids)
                ->orderBy('idTicketFlujo')
                ->get(['idTicket', 'idEstadflujo']);

            foreach ($flujos as $flujo) {
                $ultimoEstado[$flujo->idTicket] = $flujo->idEstadflujo;
            }
        }

        $estadoIds = array_values(array_unique(array_filter($ultimoEstado)));
        $nombresEstado = !empty($estadoIds)
            ? DB::table('estado_flujo')->whereIn('idEstadflujo', $estadoIds)->pluck('descripcion', 'idEstadflujo')->all()
            : [];

        $data = $rows->map(function ($row) use ($ultimoEstado, $nombresEstado, $visitasPorTicket, $seleccionadas) {
            $estadoId = $ultimoEstado[$row->idTickets] ?? null;
            $estado = $estadoId && isset($nombresEstado[$estadoId])
                ? $nombresEstado[$estadoId]
                : null;

            return [
                'id' => (int) $row->idTickets,
                'numeroTicket' => $row->numero_ticket,
                'fecha' => $row->fecha_creacion ? Carbon::parse($row->fecha_creacion)->format('d/m/Y H:i') : null,
                'tipo' => (int) $row->idTipotickets === 1 ? 'SMART TV' : 'HELPDESK',
                'servicio' => $this->nombreServicio($row),
                'estado' => $estado ?: 'Sin estado',
                'cerrada' => (int) $estadoId === 4,
                'serie' => $row->serie,
                'falla' => $row->fallaReportada,
                'tieneVisitas' => isset($visitasPorTicket[$row->idTickets]),
                'visitaSeleccionada' => isset($seleccionadas[$row->idTickets]),
                'visitaId' => (int) ($seleccionadas[$row->idTickets]
                    ?? ($visitasPorTicket[$row->idTickets]->idVisitas ?? 0)),
                'pdf_url' => $this->pdfUrl($row),
            ];
        })->values();

        return response()->json(['success' => true, 'data' => $data]);
    }

    private function otsQuery(array $session)
    {
        return DB::table('tickets as t')
            ->select(
                't.idTickets',
                't.numero_ticket',
                't.fecha_creacion',
                't.idTipotickets',
                't.tipoServicio',
                't.serie',
                't.fallaReportada'
            )
            ->where(function ($q) use ($session) {
                $q->whereIn('t.idCliente', $session['clientes'] ?: [0]);

                if (!empty($session['generales'])) {
                    $q->orWhereIn('t.idClienteGeneral', $session['generales']);
                }

                if (!empty($session['tiendas'])) {
                    $q->orWhereIn('t.idTienda', $session['tiendas']);
                }
            });
    }

    private function nombreServicio($ticket): string
    {
        if ((int) $ticket->idTipotickets === 1) {
            return 'SMART TV';
        }

        $tipo = (int) ($ticket->tipoServicio ?: 1);

        return [
            1 => 'Soporte On Site',
            2 => 'Levantamiento de información',
            5 => 'Ejecución',
            6 => 'Laboratorio',
        ][$tipo] ?? 'Soporte On Site';
    }

    private function pdfUrl($ticket): string
    {
        $base = rtrim((string) config('services.erp.url', 'http://127.0.0.1:8000'), '/');
        $id = (int) $ticket->idTickets;

        if ((int) $ticket->idTipotickets === 1) {
            return "{$base}/ordenes/smart/informe/{$id}/pdf";
        }

        $tipo = (int) ($ticket->tipoServicio ?: 1);
        $slug = self::SERVICIOS_HELPDESK[$tipo] ?? 'soporte';

        return "{$base}/ordenes/helpdesk/pdf/{$slug}/{$id}";
    }

    private function session(Request $request): ?array
    {
        $token = $request->header('X-Consulta-Token') ?: $request->query('token');

        if (!$token || !is_string($token)) {
            return null;
        }

        $session = Cache::get($this->cacheKey($token));

        return is_array($session) ? $session : null;
    }

    private function cacheKey(string $token): string
    {
        return 'cliente_consulta_' . sha1($token);
    }

    private function unauthorized(): JsonResponse
    {
        return response()->json([
            'success' => false,
            'message' => 'La consulta expiró. Vuelve a ingresar tu documento y número de OT.',
        ], 401);
    }
}
