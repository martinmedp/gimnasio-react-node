import { useState } from 'react'
import type { ReactNode } from 'react'
// Aquí "Tooltip" es el de recharts (el recuadro al pasar el mouse sobre un
// punto), no el componente Tooltip propio de la app
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import TarjetaDato from './TarjetaDato'

// Solo los campos que usan las gráficas. La pantalla de medidas tiene una
// interfaz con más campos, y sirve igual (TypeScript solo exige que estén estos)
interface MedidaProgreso {
  id: number
  fecha: string
  peso: number | null
  imc: number | null
  porcentajeGrasa: number | null
  circunferenciaPecho: number | null
  circunferenciaCintura: number | null
  circunferenciaCadera: number | null
  circunferenciaBrazo: number | null
  circunferenciaMuslo: number | null
  circunferenciaPantorrilla: number | null
  circunferenciaCuello: number | null
}

// Las medidas en centímetros: su campo, cómo se llama y su color en la gráfica
const CIRCUNFERENCIAS = [
  { clave: 'circunferenciaCintura', nombre: 'Cintura', color: '#ef4444' },
  { clave: 'circunferenciaCadera', nombre: 'Cadera', color: '#f59e0b' },
  { clave: 'circunferenciaPecho', nombre: 'Pecho', color: '#3b82f6' },
  { clave: 'circunferenciaBrazo', nombre: 'Brazo', color: '#22c55e' },
  { clave: 'circunferenciaMuslo', nombre: 'Muslo', color: '#a855f7' },
  { clave: 'circunferenciaPantorrilla', nombre: 'Pantorrilla', color: '#14b8a6' },
  { clave: 'circunferenciaCuello', nombre: 'Cuello', color: '#ec4899' },
] as const

// Estilos compartidos por todas las gráficas, para que se vean iguales
const ESTILO_TOOLTIP = { backgroundColor: '#0f172a', border: '1px solid #475569' }
const ESTILO_ETIQUETA_TOOLTIP = { color: '#ffffff' }
const ESTILO_EJE = { fill: '#94a3b8', fontSize: 12 }

// 72,5 / 24,1 (con coma decimal y un decimal como máximo)
function numero(valor: number): string {
  return valor.toLocaleString('es-CO', { maximumFractionDigits: 1 })
}

// Categorías de IMC de la OMS (referencia general para adultos)
function categoriaImc(imc: number): string {
  if (imc < 18.5) return 'Bajo peso'
  if (imc < 25) return 'Rango normal'
  if (imc < 30) return 'Sobrepeso'
  return 'Obesidad'
}

type Fila = Record<string, string | number | null>

interface GraficaLineaProps {
  titulo: string
  filas: Fila[]
  clave: string
  nombre: string
  unidad: string
  color: string
  // Elementos extra para dibujar dentro de la gráfica (por ejemplo, la franja del rango normal)
  extra?: ReactNode
  // Si se indica, fija el rango del eje vertical
  dominio?: [(min: number) => number, (max: number) => number]
}

// Una gráfica de línea para un solo dato. Si hay menos de dos valores no
// hay evolución que dibujar, y en su lugar se explica qué falta
function GraficaLinea({ titulo, filas, clave, nombre, unidad, color, extra, dominio }: GraficaLineaProps) {
  const conValor = filas.filter((fila) => typeof fila[clave] === 'number').length

  return (
    <div className="min-w-0 bg-slate-800 rounded p-4">
      <h3 className="text-white font-bold text-sm mb-3">{titulo}</h3>
      {conValor < 2 ? (
        <p className="text-slate-400 text-sm">
          Hacen falta al menos dos mediciones con este dato para ver su evolución.
        </p>
      ) : (
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={filas}>
              <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
              <XAxis dataKey="etiqueta" tick={ESTILO_EJE} />
              {/* "auto" ajusta el eje a los datos, en vez de empezar en cero:
                  así los cambios pequeños se notan */}
              <YAxis tick={ESTILO_EJE} width={44} domain={dominio ?? ['auto', 'auto']} />
              <Tooltip
                formatter={(valor) => `${numero(Number(valor))} ${unidad}`}
                contentStyle={ESTILO_TOOLTIP}
                labelStyle={ESTILO_ETIQUETA_TOOLTIP}
              />
              {extra}
              {/* connectNulls: si en una sesión no se midió este dato, la
                  línea une la medición anterior con la siguiente */}
              <Line
                type="monotone"
                dataKey={clave}
                name={nombre}
                stroke={color}
                strokeWidth={2}
                dot={{ r: 3 }}
                connectNulls
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  )
}

function GraficasProgreso({ medidas }: { medidas: MedidaProgreso[] }) {
  // La lista llega de la más reciente a la más antigua; las gráficas van
  // de izquierda (antes) a derecha (ahora), así que se ordena por fecha
  const cronologicas = [...medidas].sort((a, b) => new Date(a.fecha).getTime() - new Date(b.fecha).getTime())

  // Una fila por medición, con la fecha corta para el eje horizontal.
  // Los datos que no se midieron quedan en null
  const filas: Fila[] = cronologicas.map((medida) => {
    const fila: Fila = {
      etiqueta: new Date(medida.fecha).toLocaleDateString('es-CO', { day: '2-digit', month: '2-digit', year: '2-digit' }),
      peso: medida.peso,
      imc: medida.imc,
      porcentajeGrasa: medida.porcentajeGrasa,
    }
    for (const circunferencia of CIRCUNFERENCIAS) {
      fila[circunferencia.clave] = medida[circunferencia.clave]
    }
    return fila
  })

  const contar = (clave: string) => filas.filter((fila) => typeof fila[clave] === 'number').length

  // Último y primer valor registrado de un dato (ignorando los vacíos)
  const ultimo = (clave: string): number | null => {
    for (let i = filas.length - 1; i >= 0; i--) {
      const valor = filas[i][clave]
      if (typeof valor === 'number') return valor
    }
    return null
  }
  const primero = (clave: string): { valor: number; etiqueta: string } | null => {
    for (const fila of filas) {
      const valor = fila[clave]
      if (typeof valor === 'number') return { valor, etiqueta: String(fila.etiqueta) }
    }
    return null
  }

  // Cuáles medidas en cm se muestran. Al empezar: hasta tres de las que
  // tengan al menos dos datos (con una sola no hay línea que dibujar)
  const [visibles, setVisibles] = useState<string[]>(() =>
    CIRCUNFERENCIAS.filter((c) => contar(c.clave) >= 2)
      .slice(0, 3)
      .map((c) => c.clave)
  )

  const alternar = (clave: string) => {
    setVisibles((actuales) => (actuales.includes(clave) ? actuales.filter((c) => c !== clave) : [...actuales, clave]))
  }

  const pesoActual = ultimo('peso')
  const pesoInicial = primero('peso')
  const imcActual = ultimo('imc')
  const grasaActual = ultimo('porcentajeGrasa')

  // Cambio de peso desde la primera medición. Solo si hay dos o más
  // mediciones con peso. No se pinta de verde ni de rojo: que subir o
  // bajar sea bueno depende de la meta de cada persona
  const hayCambioDePeso = pesoActual !== null && pesoInicial !== null && contar('peso') >= 2
  const cambioDePeso = hayCambioDePeso ? pesoActual - pesoInicial.valor : null

  const hayCircunferencias = CIRCUNFERENCIAS.some((c) => contar(c.clave) >= 2)

  return (
    <div className="mb-8">
      <h2 className="text-xl font-bold text-white mb-3">Evolución</h2>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4 max-w-4xl">
        <TarjetaDato titulo="Peso actual" valor={pesoActual !== null ? `${numero(pesoActual)} kg` : '-'} />
        <TarjetaDato
          titulo={pesoInicial && cambioDePeso !== null ? `Cambio desde el ${pesoInicial.etiqueta}` : 'Cambio de peso'}
          valor={
            cambioDePeso !== null
              ? `${cambioDePeso > 0 ? '+' : ''}${numero(cambioDePeso)} kg`
              : 'Faltan mediciones'
          }
        />
        <TarjetaDato titulo="IMC actual" valor={imcActual !== null ? numero(imcActual) : '-'} />
        <TarjetaDato titulo="% de grasa actual" valor={grasaActual !== null ? `${numero(grasaActual)} %` : '-'} />
      </div>

      {imcActual !== null && (
        <p className="text-slate-400 text-xs mb-4 max-w-3xl">
          IMC {numero(imcActual)}: {categoriaImc(imcActual)} (categorías de la OMS para adultos). Es una referencia
          general, no un diagnóstico, y no distingue entre músculo y grasa.
        </p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <GraficaLinea titulo="Peso" filas={filas} clave="peso" nombre="Peso" unidad="kg" color="#3b82f6" />

        <GraficaLinea
          titulo="Índice de masa corporal (IMC)"
          filas={filas}
          clave="imc"
          nombre="IMC"
          unidad=""
          color="#a855f7"
          // El eje siempre incluye el rango normal, para que la franja se vea completa
          dominio={[(min) => Math.floor(Math.min(min, 18.5) - 1), (max) => Math.ceil(Math.max(max, 24.9) + 1)]}
          extra={<ReferenceArea y1={18.5} y2={24.9} fill="#22c55e" fillOpacity={0.1} />}
        />

        <GraficaLinea
          titulo="Porcentaje de grasa corporal"
          filas={filas}
          clave="porcentajeGrasa"
          nombre="% de grasa"
          unidad="%"
          color="#f59e0b"
        />

        {/* Medidas en cm: ocupa el ancho completo, con botones para elegir cuáles ver */}
        <div className="min-w-0 bg-slate-800 rounded p-4 lg:col-span-2">
          <h3 className="text-white font-bold text-sm mb-3">Medidas corporales (cm)</h3>

          {!hayCircunferencias ? (
            <p className="text-slate-400 text-sm">
              Hacen falta al menos dos mediciones con alguna medida en centímetros para ver su evolución.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap gap-2 mb-3">
                {CIRCUNFERENCIAS.filter((c) => contar(c.clave) >= 2).map((c) => {
                  const activa = visibles.includes(c.clave)
                  return (
                    <button
                      key={c.clave}
                      type="button"
                      onClick={() => alternar(c.clave)}
                      className={`objetivo-tactil px-3 py-1 rounded text-xs border ${activa ? 'text-white' : 'text-slate-400 border-slate-600'
                        }`}
                      // El color de cada botón es el de su línea; apagado, queda gris
                      style={activa ? { backgroundColor: c.color, borderColor: c.color } : undefined}
                    >
                      {c.nombre}
                    </button>
                  )
                })}
              </div>

              {visibles.length === 0 ? (
                <p className="text-slate-400 text-sm">Elige al menos una medida para verla en la gráfica.</p>
              ) : (
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={filas}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
                      <XAxis dataKey="etiqueta" tick={ESTILO_EJE} />
                      <YAxis tick={ESTILO_EJE} width={44} domain={['auto', 'auto']} />
                      <Tooltip
                        formatter={(valor) => `${numero(Number(valor))} cm`}
                        contentStyle={ESTILO_TOOLTIP}
                        labelStyle={ESTILO_ETIQUETA_TOOLTIP}
                      />
                      <Legend />
                      {CIRCUNFERENCIAS.filter((c) => visibles.includes(c.clave)).map((c) => (
                        <Line
                          key={c.clave}
                          type="monotone"
                          dataKey={c.clave}
                          name={c.nombre}
                          stroke={c.color}
                          strokeWidth={2}
                          dot={{ r: 3 }}
                          connectNulls
                        />
                      ))}
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}

export default GraficasProgreso