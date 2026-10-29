<?php
// app/Http/Controllers/ModeloController.php

namespace App\Http\Controllers;

use App\Models\Modelo;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;

class ModeloController extends Controller
{
    public function index()
    {
        try {
            $modelos = Modelo::with('marca')
                ->where('estado', 1)
                ->select('idModelo', 'nombre', 'idMarca', 'idCategoria', 'estado')
                ->get();

            return response()->json([
                'success' => true,
                'data' => $modelos
            ], 200);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Error al obtener modelos',
                'error' => $e->getMessage()
            ], 500);
        }
    }

    public function store(Request $request)
    {
        try {
            // Limpiar espacios en blanco al inicio y final del nombre
            if ($request->has('nombre') && is_string($request->nombre)) {
                $request->merge(['nombre' => trim($request->nombre)]);
            }

            $validator = Validator::make($request->all(), [
                'nombre' => [
                    'required',
                    'string',
                    'max:255',
                    Rule::unique('modelo', 'nombre')
                        ->where(function ($query) use ($request) {
                            return $query->where('idMarca', $request->idMarca)
                                         ->where('idCategoria', $request->idCategoria);
                        }),
                ],
                'idMarca' => 'required|exists:marca,idMarca',
                'idCategoria' => 'required|exists:categoria,idCategoria',
                'estado' => 'sometimes|boolean'
            ], [
                'nombre.required' => 'El nombre del modelo es requerido.',
                'nombre.unique' => 'Ya existe un modelo con este nombre registrado para la marca y categoría seleccionadas.',
                'idMarca.required' => 'Debe seleccionar una marca.',
                'idMarca.exists' => 'La marca seleccionada no es válida.',
                'idCategoria.required' => 'Debe seleccionar una categoría.',
                'idCategoria.exists' => 'La categoría seleccionada no es válida.',
            ]);

            if ($validator->fails()) {
                return response()->json([
                    'success' => false,
                    'errors' => $validator->errors()
                ], 422);
            }

            // Validar similitud con modelos existentes de la misma marca y categoría
            $modelosExistentes = Modelo::where('idMarca', $request->idMarca)
                ->where('idCategoria', $request->idCategoria)
                ->pluck('nombre');

            $nombreLimpio = $request->nombre;
            $nombreAlphaNum = strtolower(preg_replace('/[^a-zA-Z0-9]/', '', $nombreLimpio));

            foreach ($modelosExistentes as $existente) {
                if (!$existente) continue;
                $existenteLimpio = trim($existente);
                $existenteAlphaNum = strtolower(preg_replace('/[^a-zA-Z0-9]/', '', $existenteLimpio));

                // 1. Mismo contenido alfanumérico (ej: "Xiaomi TV A 65" vs "Xiaomi TV A 65-")
                if ($nombreAlphaNum !== '' && $nombreAlphaNum === $existenteAlphaNum) {
                    return response()->json([
                        'success' => false,
                        'errors' => [
                            'nombre' => ["¿Quisiste decir '{$existenteLimpio}'? Ya existe un modelo registrado prácticamente idéntico para esta marca y categoría (la única diferencia son espacios o signos como guiones o puntos)."]
                        ]
                    ], 422);
                }

                // 2. Similitud porcentual (>= 95%)
                similar_text(mb_strtoupper($nombreLimpio), mb_strtoupper($existenteLimpio), $porcentaje);
                if ($porcentaje >= 95) {
                    return response()->json([
                        'success' => false,
                        'errors' => [
                            'nombre' => ["¿Quisiste decir '{$existenteLimpio}'? Ya existe un modelo prácticamente idéntico registrado para esta marca y categoría (" . round($porcentaje, 1) . "% de similitud). Por favor búscalo en el selector antes de crear uno nuevo."]
                        ]
                    ], 422);
                }
            }

            $modelo = Modelo::create([
                'nombre' => $request->nombre,
                'idMarca' => $request->idMarca,
                'idCategoria' => $request->idCategoria,
                'estado' => $request->estado ?? 1,
                'producto' => $request->producto ?? 0,
                'repuesto' => $request->repuesto ?? 0,
                'heramientas' => $request->heramientas ?? 0,
                'suministros' => $request->suministros ?? 0,
                'pulgadas' => $request->pulgadas ?? ''
            ]);

            // Cargar la relación de marca
            $modelo->load('marca');

            return response()->json([
                'success' => true,
                'data' => [
                    'idModelo' => $modelo->idModelo,
                    'nombre' => $modelo->nombre,
                    'idMarca' => $modelo->idMarca,
                    'marca' => $modelo->marca ? ['idMarca' => $modelo->marca->idMarca, 'nombre' => $modelo->marca->nombre] : null,
                    'idCategoria' => $modelo->idCategoria,
                    'estado' => $modelo->estado
                ]
            ], 201);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Error al crear modelo',
                'error' => $e->getMessage()
            ], 500);
        }
    }
}
