import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../context/AuthContext'
import { useNotification } from '../context/NotificationContext'
import api from '../api'
import TarjetaDato from '../components/TarjetaDato'
import TablaGastos from '../components/TablaGastos'
import PanelLateral from '../components/PanelLateral'
import Campo from '../components/Campo'
import { formatearDinero, rangoPreset } from '../utils/formato'
import type { GastoRegistro } from '../types/contabilidad'
import { mensajeDeError } from '../utils/errores'

interface CategoriaGasto {
  id: number
  nombre: string
}

// Forma de la respuesta de GET /gastos: la lista más un resumen con el
// total de la selección actual (respeta los filtros aplicados)
interface GastosConResumen {
  gastos: GastoRegistro[]
  resumen: { totalGeneral: string; cantidad: number }
}

// El formulario guarda todo como texto (así trabajan los inputs); el
// backend convierte los números. La fecha no se pide: el backend usa el
// momento en que se registra, igual que con los pagos
interface FormGasto {
  categoriaId: string
  descripcion: string
  monto: string
  metodoPago: string
}

const gastoVacio: FormGasto = { categoriaId: '', descripcion: '', monto: '', metodoPago: 'efectivo' }

// Validación en el navegador antes de llamar al servidor, con los mismos
// límites que el servidor (descripción de 3 a 2000 caracteres, monto mayor a
// 0 y no superior a mil millones). El servidor sigue validando; esto da el
// mensaje pegado al campo que falló. Devuelve { campo: mensaje }
function validarGasto(f: FormGasto): Record<string, string> {
  const errores: Record<string, string> = {}

  if (!f.categoriaId) errores.categoriaId = 'Selecciona una categoría'

  const descripcion = f.descripcion.trim()
  if (descripcion === '') {
    errores.descripcion = 'La descripción es obligatoria'
  } else if (descripcion.length < 3) {
    errores.descripcion = 'La descripción debe tener al menos 3 caracteres'
  } else if (descripcion.length > 2000) {
    errores.descripcion = 'La descripción no puede superar los 2000 caracteres'
  }

  const monto = Number(f.monto)
  if (f.monto.trim() === '') {
    errores.monto = 'El monto es obligatorio'
  } else if (!Number.isFinite(monto) || monto <= 0) {
    errores.monto = 'El monto debe ser un número mayor a 0'
  } else if (monto > 1_000_000_000) {
    errores.monto = 'El monto es demasiado alto'
  }

  return errores
}

function GastosPage() {
  const { usuario } = useAuth()
  const { notificar, confirmar } = useNotification()
  const queryClient = useQueryClient()

  const puedeGestionar = usuario?.rol === 'Administrador' || usuario?.rol === 'Recepcionista'

  // Panel "Registrar gasto": abierto o cerrado, lo escrito en él, sus errores
  // por campo y la bandera de "guardando" para evitar dobles envíos
  const [panelAbierto, setPanelAbierto] = useState(false)
  const [form, setForm] = useState<FormGasto>(gastoVacio)
  const [errores, setErrores] = useState<Record<string, string>>({})
  const [guardando, setGuardando] = useState(false)

  // Filtros de la lista. Por defecto el mes actual, igual que PagosPage
  const [filtroDesde, setFiltroDesde] = useState(() => rangoPreset('mes').desde)
  const [filtroHasta, setFiltroHasta] = useState(() => rangoPreset('mes').hasta)
  const [filtroCategoriaId, setFiltroCategoriaId] = useState('')
  const [filtroMetodo, setFiltroMetodo] = useState('')
  const [filtroEstado, setFiltroEstado] = useState('')

  const rangoCompleto = filtroDesde !== '' && filtroHasta !== ''
  // Solo una de las dos fechas llena: el backend exige ambas juntas
  const rangoIncompleto = (filtroDesde !== '') !== (filtroHasta !== '')

  // Armamos solo los filtros que tienen valor
  const params: Record<string, string> = {}
  if (rangoCompleto) {
    params.desde = filtroDesde
    params.hasta = filtroHasta
  }
  if (filtroCategoriaId) params.categoriaId = filtroCategoriaId
  if (filtroMetodo) params.metodoPago = filtroMetodo
  if (filtroEstado) params.estadoCierre = filtroEstado

  const { data: categorias } = useQuery<CategoriaGasto[]>({
    queryKey: ['categorias-gasto'],
    queryFn: async () => {
      const response = await api.get('/categorias-gasto')
      return response.data
    },
    enabled: puedeGestionar,
  })

  // Los filtros van dentro de la queryKey: cada vez que cambian, TanStack
  // Query entiende que es otra consulta y vuelve a pedir los datos solo
  const { data, isLoading, isError, error } = useQuery<GastosConResumen>({
    queryKey: ['gastos', params],
    queryFn: async () => {
      const response = await api.get('/gastos', { params })
      return response.data
    },
    enabled: puedeGestionar,
  })

  const abrirPanel = () => {
    setErrores({})
    setPanelAbierto(true)
  }

  // "Cancelar" descarta lo escrito; la X y Escape solo cierran y conservan el
  // borrador, por si fue un cierre accidental
  const cancelarPanel = () => {
    setForm(gastoVacio)
    setErrores({})
    setPanelAbierto(false)
  }

  const handleRegistrar = async (e: React.FormEvent) => {
    e.preventDefault()
    // Si ya hay un envío en curso, se ignora el segundo clic o Enter
    if (guardando) return

    const erroresNuevos = validarGasto(form)
    setErrores(erroresNuevos)
    if (Object.keys(erroresNuevos).length > 0) return

    setGuardando(true)
    try {
      await api.post('/gastos', {
        categoriaId: form.categoriaId,
        descripcion: form.descripcion.trim(),
        monto: form.monto,
        metodoPago: form.metodoPago,
      })
      setForm(gastoVacio)
      setPanelAbierto(false)
      queryClient.invalidateQueries({ queryKey: ['gastos'] })
      notificar('Gasto registrado correctamente', 'exito')
    } catch (err) {
      notificar(mensajeDeError(err, 'Error al registrar el gasto'), 'error')
    } finally {
      // finally se ejecuta con éxito o con error: el botón siempre se libera
      setGuardando(false)
    }
  }

  const handleEliminar = async (gasto: GastoRegistro) => {
    const confirmado = await confirmar(
      `¿Eliminar este gasto de ${formatearDinero(gasto.monto)} (${gasto.categoria.nombre})?`,
      { variante: 'peligro', textoAceptar: 'Eliminar' }
    )
    if (!confirmado) return

    try {
      await api.delete(`/gastos/${gasto.id}`)
      queryClient.invalidateQueries({ queryKey: ['gastos'] })
      notificar('Gasto eliminado', 'exito')
    } catch (err) {
      notificar(mensajeDeError(err, 'Error al eliminar el gasto'), 'error')
    }
  }

  const aplicarPreset = (tipo: 'hoy' | 'semana' | 'mes') => {
    const rango = rangoPreset(tipo)
    setFiltroDesde(rango.desde)
    setFiltroHasta(rango.hasta)
  }

  const verTodoElHistorial = () => {
    setFiltroDesde('')
    setFiltroHasta('')
  }

  // Todos los hooks ya se llamaron arriba; este return anticipado es seguro
  if (!puedeGestionar) {
    return <p className="text-red-400">No tienes acceso a esta sección.</p>
  }

  // Clases de los campos de los filtros: en celular ocupan todo el ancho de su
  // columna (w-full) y min-w-0 impide que un selector con texto largo la ensanche;
  // desde 640 px (sm) vuelven a su ancho natural
  const claseFiltro = 'w-full sm:w-auto min-w-0 p-2 rounded bg-slate-700 text-white'
  // Clase de los campos del formulario del panel
  const claseCampo = 'w-full min-w-0 p-2 rounded bg-slate-700 text-white'

  return (
    <div>
      {/* Título a la izquierda y botón de alta a la derecha */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <h1 className="text-3xl font-bold text-white">Gastos</h1>
        <button onClick={abrirPanel} className="bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700">
          + Registrar gasto
        </button>
      </div>

      {/* ===== Panel: REGISTRAR GASTO ===== */}
      <PanelLateral abierto={panelAbierto} titulo="Registrar gasto" onCerrar={() => setPanelAbierto(false)}>
        <form onSubmit={handleRegistrar} noValidate className="grid grid-cols-[repeat(2,minmax(0,1fr))] gap-3">
          {categorias && categorias.length === 0 && (
            <p className="text-yellow-400 text-sm col-span-2">
              Todavía no hay categorías.{' '}
              <Link to="/categorias-gasto" className="underline">
                Crea la primera aquí
              </Link>
              .
            </p>
          )}

          <Campo etiqueta="Categoría" className="col-span-2" obligatorio error={errores.categoriaId}>
            <select
              value={form.categoriaId}
              onChange={(e) => setForm({ ...form, categoriaId: e.target.value })}
              className={claseCampo}
            >
              <option value="">Selecciona una categoría</option>
              {categorias?.map((categoria) => (
                <option key={categoria.id} value={categoria.id}>
                  {categoria.nombre}
                </option>
              ))}
            </select>
          </Campo>

          <Campo etiqueta="Monto" obligatorio error={errores.monto}>
            <input
              type="number"
              min="0"
              step="any"
              inputMode="decimal"
              placeholder="Ej: 50000"
              value={form.monto}
              onChange={(e) => setForm({ ...form, monto: e.target.value })}
              className={claseCampo}
            />
          </Campo>

          <Campo etiqueta="Método de pago">
            <select
              value={form.metodoPago}
              onChange={(e) => setForm({ ...form, metodoPago: e.target.value })}
              className={claseCampo}
            >
              <option value="efectivo">Efectivo</option>
              <option value="tarjeta">Tarjeta</option>
              <option value="transferencia">Transferencia</option>
            </select>
          </Campo>

          <Campo etiqueta="Descripción" className="col-span-2" obligatorio error={errores.descripcion}>
            <textarea
              placeholder="Qué se compró o pagó, tienda, número de factura..."
              value={form.descripcion}
              onChange={(e) => setForm({ ...form, descripcion: e.target.value })}
              maxLength={2000}
              rows={3}
              className={claseCampo}
            />
          </Campo>

          <div className="col-span-2 flex gap-2 mt-2">
            <button
              type="submit"
              disabled={guardando}
              className="bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700 disabled:opacity-50"
            >
              {guardando ? 'Guardando…' : 'Registrar gasto'}
            </button>
            <button
              type="button"
              onClick={cancelarPanel}
              className="bg-slate-600 text-white px-4 py-2 rounded hover:bg-slate-700"
            >
              Cancelar
            </button>
          </div>
        </form>
      </PanelLateral>

      {/* ===== Filtros ===== */}
      <h2 className="text-xl font-bold text-white mb-3">Historial de gastos</h2>

      <div className="bg-slate-800 rounded p-4 mb-6">
        {/* Rangos rápidos. objetivo-tactil: más altos en pantallas táctiles */}
        <div className="flex flex-wrap gap-2 mb-3">
          <button
            type="button"
            onClick={() => aplicarPreset('hoy')}
            className="objetivo-tactil bg-slate-700 text-slate-200 px-3 py-1 rounded hover:bg-slate-600 text-sm"
          >
            Hoy
          </button>
          <button
            type="button"
            onClick={() => aplicarPreset('semana')}
            className="objetivo-tactil bg-slate-700 text-slate-200 px-3 py-1 rounded hover:bg-slate-600 text-sm"
          >
            Esta semana
          </button>
          <button
            type="button"
            onClick={() => aplicarPreset('mes')}
            className="objetivo-tactil bg-slate-700 text-slate-200 px-3 py-1 rounded hover:bg-slate-600 text-sm"
          >
            Este mes
          </button>
          <button
            type="button"
            onClick={verTodoElHistorial}
            className="objetivo-tactil bg-slate-700 text-slate-200 px-3 py-1 rounded hover:bg-slate-600 text-sm"
          >
            Todo el historial
          </button>
        </div>

        {/* En celular: rejilla de dos columnas (Desde/Hasta y Categoría/Método
            lado a lado, y Estado a todo el ancho). Desde 640 px (sm): una fila
            normal con saltos de línea, como antes */}
        <div className="grid grid-cols-[repeat(2,minmax(0,1fr))] sm:flex sm:flex-wrap items-end gap-3">
          <div>
            <label className="text-slate-400 text-sm block mb-1">Desde</label>
            <input
              type="date"
              value={filtroDesde}
              onChange={(e) => setFiltroDesde(e.target.value)}
              className={claseFiltro}
            />
          </div>
          <div>
            <label className="text-slate-400 text-sm block mb-1">Hasta</label>
            <input
              type="date"
              value={filtroHasta}
              onChange={(e) => setFiltroHasta(e.target.value)}
              className={claseFiltro}
            />
          </div>
          <div>
            <label className="text-slate-400 text-sm block mb-1">Categoría</label>
            <select
              value={filtroCategoriaId}
              onChange={(e) => setFiltroCategoriaId(e.target.value)}
              className={claseFiltro}
            >
              <option value="">Todas</option>
              {categorias?.map((categoria) => (
                <option key={categoria.id} value={categoria.id}>
                  {categoria.nombre}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-slate-400 text-sm block mb-1">Método</label>
            <select value={filtroMetodo} onChange={(e) => setFiltroMetodo(e.target.value)} className={claseFiltro}>
              <option value="">Todos</option>
              <option value="efectivo">Efectivo</option>
              <option value="tarjeta">Tarjeta</option>
              <option value="transferencia">Transferencia</option>
            </select>
          </div>
          <div className="col-span-2 sm:col-span-1">
            <label className="text-slate-400 text-sm block mb-1">Estado</label>
            <select value={filtroEstado} onChange={(e) => setFiltroEstado(e.target.value)} className={claseFiltro}>
              <option value="">Todos</option>
              <option value="pendiente">Pendientes de cierre</option>
              <option value="cerrado">Ya cerrados</option>
            </select>
          </div>
        </div>

        {rangoIncompleto && (
          <p className="text-yellow-400 text-sm mt-3">
            Completa las dos fechas para filtrar por rango (mientras tanto se ignoran las fechas).
          </p>
        )}
      </div>

      {isLoading && <p className="text-white">Cargando...</p>}
      {isError && <p className="text-red-400">{mensajeDeError(error, 'No se pudieron cargar los gastos.')}</p>}

      {data && (
        <>
          <div className="grid grid-cols-2 gap-3 mb-6 max-w-md">
            <TarjetaDato titulo="Total de gastos" valor={formatearDinero(data.resumen.totalGeneral)} />
            <TarjetaDato titulo="Cantidad de gastos" valor={String(data.resumen.cantidad)} />
          </div>

          <TablaGastos gastos={data.gastos} mostrarCierre onEliminar={handleEliminar} />
        </>
      )}
    </div>
  )
}

export default GastosPage