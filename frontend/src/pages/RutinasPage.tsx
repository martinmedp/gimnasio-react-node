import { useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../context/AuthContext'
import { useNotification } from '../context/NotificationContext'
import api from '../api'
import ImagenProtegida from '../components/ImagenProtegida'

interface Cliente {
  id: number
  nombre: string
  documento: string
}

interface SeccionCuerpo {
  id: number
  nombre: string
}

interface Ejercicio {
  id: number
  nombre: string
  descripcion: string | null
  imagenUrl: string | null
  seccionCuerpoId: number
}

interface RutinaEjercicio {
  id: number
  series: number
  // Texto: "12", "12,14,16,12" o texto libre como "al fallo"
  repeticiones: string
  peso: string | null
  orden: number
  ejercicio: Ejercicio
}

interface Rutina {
  id: number
  nombre: string
  diaSemana: string
  rutinaEjercicios: RutinaEjercicio[]
}

const DIAS_SEMANA = ['LUNES', 'MARTES', 'MIERCOLES', 'JUEVES', 'VIERNES', 'SABADO', 'DOMINGO']

function formatearPeso(peso: string | null): string {
  if (!peso) return 'sin peso'
  const valores = peso.split(',').map((v) => v.trim()).filter((v) => v !== '')
  if (valores.length <= 1) return `${peso} kg`
  return valores.map((v) => `${v}kg`).join(', ')
}

// Las repeticiones son texto. Si solo tienen números y separadores
// ("12", "12,14,16,12", "10-12") se muestran con la palabra "reps"; si
// traen letras ("al fallo") se muestran tal cual, sin agregarles nada
function formatearRepeticiones(repeticiones: string): string {
  const texto = repeticiones.trim()
  if (/^[\d\s,-]+$/.test(texto)) {
    const valores = texto.split(',').map((v) => v.trim()).filter((v) => v !== '')
    return `${valores.join(', ')} reps`
  }
  return texto
}

function RutinasPage() {
  const { id } = useParams<{ id: string }>()
  const { usuario } = useAuth()
  const { notificar, confirmar } = useNotification()
  const queryClient = useQueryClient()

  // Qué puede hacer cada rol (refleja la matriz de permisos del backend)
  const rol = usuario?.rol
  const esCliente = rol === 'Cliente'
  const esAdministrador = rol === 'Administrador'
  // Crear rutinas y armar sus ejercicios: Administrador y Entrenador.
  // La Recepcionista y el Cliente solo consultan
  const puedeGestionarRutinas = rol === 'Administrador' || rol === 'Entrenador'
  // Eliminar una rutina completa es exclusivo del Administrador

  const [nombreRutina, setNombreRutina] = useState('')
  const [diaRutina, setDiaRutina] = useState('LUNES')

  const [rutinaAgregandoEjercicio, setRutinaAgregandoEjercicio] = useState<number | null>(null)
  const [filtroSeccionAgregar, setFiltroSeccionAgregar] = useState('')
  const [ejercicioSeleccionado, setEjercicioSeleccionado] = useState('')
  const [series, setSeries] = useState('')
  const [repeticiones, setRepeticiones] = useState('')
  const [peso, setPeso] = useState('')

  const [itemEditando, setItemEditando] = useState<RutinaEjercicio | null>(null)
  const [seriesEdit, setSeriesEdit] = useState('')
  const [repeticionesEdit, setRepeticionesEdit] = useState('')
  const [pesoEdit, setPesoEdit] = useState('')

  const [ejercicioAmpliado, setEjercicioAmpliado] = useState<Ejercicio | null>(null)

  const { data: cliente } = useQuery<Cliente>({
    queryKey: ['cliente', id],
    queryFn: async () => {
      const response = await api.get(`/clientes/${id}`)
      return response.data
    },
  })

  const { data: rutinas, isLoading, isError } = useQuery<Rutina[]>({
    queryKey: ['rutinas', id],
    queryFn: async () => {
      const response = await api.get(`/rutinas/cliente/${id}`)
      return response.data
    },
  })

  const { data: ejercicios } = useQuery<Ejercicio[]>({
    queryKey: ['ejercicios'],
    queryFn: async () => {
      const response = await api.get('/ejercicios')
      return response.data
    },
  })

  const { data: secciones } = useQuery<SeccionCuerpo[]>({
    queryKey: ['secciones-cuerpo'],
    queryFn: async () => {
      const response = await api.get('/secciones-cuerpo')
      return response.data
    },
  })

  const ejerciciosFiltradosParaAgregar = ejercicios?.filter((ejercicio) =>
    filtroSeccionAgregar ? ejercicio.seccionCuerpoId === Number(filtroSeccionAgregar) : true
  )

  const handleCrearRutina = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      await api.post('/rutinas', { clienteId: id, nombre: nombreRutina, diaSemana: diaRutina })
      setNombreRutina('')
      queryClient.invalidateQueries({ queryKey: ['rutinas', id] })
      notificar('Rutina creada correctamente', 'exito')
    } catch (err: any) {
      notificar(err.response?.data?.error || 'Error al crear la rutina', 'error')
    }
  }

  const handleEliminarRutina = async (rutinaId: number) => {
    const confirmado = await confirmar('¿Eliminar esta rutina completa, con todos sus ejercicios?', {
      variante: 'peligro',
      textoAceptar: 'Eliminar',
    })
    if (!confirmado) return

    try {
      await api.delete(`/rutinas/${rutinaId}`)
      queryClient.invalidateQueries({ queryKey: ['rutinas', id] })
      notificar('Rutina eliminada', 'exito')
    } catch (err) {
      notificar('Error al eliminar la rutina', 'error')
    }
  }

  const abrirAgregarEjercicio = (rutinaId: number) => {
    setRutinaAgregandoEjercicio(rutinaId)
    setFiltroSeccionAgregar('')
    setEjercicioSeleccionado('')
    setSeries('')
    setRepeticiones('')
    setPeso('')
  }

  const handleAgregarEjercicio = async (e: React.FormEvent, rutinaId: number) => {
    e.preventDefault()

    if (!ejercicioSeleccionado || !series || !repeticiones.trim()) {
      notificar('Selecciona un ejercicio, y completa series y repeticiones', 'error')
      return
    }

    try {
      await api.post(`/rutinas/${rutinaId}/ejercicios`, {
        ejercicioId: ejercicioSeleccionado,
        series,
        repeticiones: repeticiones.trim(),
        peso: peso || null,
      })
      setRutinaAgregandoEjercicio(null)
      queryClient.invalidateQueries({ queryKey: ['rutinas', id] })
      notificar('Ejercicio agregado a la rutina', 'exito')
    } catch (err) {
      notificar('Error al agregar el ejercicio', 'error')
    }
  }

  const abrirEdicionItem = (item: RutinaEjercicio) => {
    setItemEditando(item)
    setSeriesEdit(String(item.series))
    setRepeticionesEdit(String(item.repeticiones))
    setPesoEdit(item.peso ?? '')
  }

  const handleActualizarItem = async (e: React.FormEvent, rutinaId: number) => {
    e.preventDefault()
    if (!itemEditando) return

    if (!seriesEdit || !repeticionesEdit.trim()) {
      notificar('Series y repeticiones son obligatorios', 'error')
      return
    }

    try {
      await api.put(`/rutinas/${rutinaId}/ejercicios/${itemEditando.id}`, {
        series: seriesEdit,
        repeticiones: repeticionesEdit.trim(),
        peso: pesoEdit || null,
      })
      setItemEditando(null)
      queryClient.invalidateQueries({ queryKey: ['rutinas', id] })
      notificar('Ejercicio actualizado', 'exito')
    } catch (err) {
      notificar('Error al actualizar el ejercicio', 'error')
    }
  }

  const handleQuitarEjercicio = async (rutinaId: number, rutinaEjercicioId: number) => {
    const confirmado = await confirmar('¿Quitar este ejercicio de la rutina?', {
      variante: 'peligro',
      textoAceptar: 'Quitar',
    })
    if (!confirmado) return

    try {
      await api.delete(`/rutinas/${rutinaId}/ejercicios/${rutinaEjercicioId}`)
      queryClient.invalidateQueries({ queryKey: ['rutinas', id] })
      notificar('Ejercicio quitado de la rutina', 'exito')
    } catch (err) {
      notificar('Error al quitar el ejercicio', 'error')
    }
  }

  return (
    <div>
      {/* "Volver a clientes" no aplica al Cliente: no tiene acceso a esa lista */}
      {!esCliente && (
        <Link to="/clientes" className="text-slate-400 hover:text-white text-sm mb-4 inline-block">
          ← Volver a clientes
        </Link>
      )}

      <h1 className="text-3xl font-bold text-white mb-1">
        {esCliente ? 'Mi rutina' : `Rutinas de ${cliente ? cliente.nombre : 'Cargando...'}`}
      </h1>
      {cliente && !esCliente && <p className="text-slate-400 mb-6">Documento: {cliente.documento}</p>}
      {esCliente && <div className="mb-6" />}

      {/* Crear una rutina nueva: solo quien puede gestionar rutinas */}
      {puedeGestionarRutinas && (

        <form onSubmit={handleCrearRutina} className="flex flex-col sm:flex-row gap-2 mb-8 bg-slate-800 p-4 rounded max-w-2xl">
          <input
            type="text"
            placeholder="Nombre de la rutina (ej. Pecho y tríceps)"
            value={nombreRutina}
            onChange={(e) => setNombreRutina(e.target.value)}
            className="p-2 rounded bg-slate-700 text-white sm:flex-1"
          />
          <select
            value={diaRutina}
            onChange={(e) => setDiaRutina(e.target.value)}
            className="p-2 rounded bg-slate-700 text-white"
          >
            {DIAS_SEMANA.map((dia) => (
              <option key={dia} value={dia}>
                {dia}
              </option>
            ))}
          </select>
          <button type="submit" className="bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700">
            Crear rutina
          </button>
        </form>
      )}

      {isLoading && <p className="text-white">Cargando rutinas...</p>}
      {isError && <p className="text-red-400">Error al cargar las rutinas</p>}

      {rutinas && rutinas.length === 0 && (
        <p className="text-slate-400">
          {esCliente ? 'Todavía no tienes rutinas asignadas.' : 'Este cliente todavía no tiene rutinas asignadas.'}
        </p>
      )}

      <div className="flex flex-col gap-6">
        {rutinas?.map((rutina) => (
          <div key={rutina.id} className="bg-slate-800 rounded p-4">
            <div className="flex flex-wrap justify-between items-center gap-2 mb-3">
              <div>
                <span className="bg-indigo-600 text-white text-xs px-2 py-1 rounded mr-2">
                  {rutina.diaSemana}
                </span>
                <span className="text-white font-bold text-lg">{rutina.nombre}</span>
              </div>
              {/* Acciones de la rutina: el bloque solo existe para quien puede
                  gestionar; dentro, "Eliminar rutina" es solo del Administrador */}
              {puedeGestionarRutinas && (
                <div className="flex gap-2">
                  <button
                    onClick={() => abrirAgregarEjercicio(rutina.id)}
                    className="objetivo-tactil bg-blue-600 text-white px-3 py-1 rounded hover:bg-blue-700 text-sm"
                  >
                    + Ejercicio
                  </button>
                  {esAdministrador && (
                    <button
                      onClick={() => handleEliminarRutina(rutina.id)}
                      className="objetivo-tactil bg-red-600 text-white px-3 py-1 rounded hover:bg-red-700 text-sm"
                    >
                      Eliminar rutina
                    </button>
                  )}
                </div>
              )}
            </div>

            {rutinaAgregandoEjercicio === rutina.id && (
              <form
                onSubmit={(e) => handleAgregarEjercicio(e, rutina.id)}
                className="<YAxis tick={ESTILO_EJE} width={44} domain={dominio ?? ['auto', 'auto']} /> mb-4 bg-slate-900 p-3 rounded"
              >
                <select
                  value={filtroSeccionAgregar}
                  onChange={(e) => {
                    setFiltroSeccionAgregar(e.target.value)
                    setEjercicioSeleccionado('')
                  }}
                  className="p-2 rounded bg-slate-700 grid grid-cols-[minmax(0,1fr)] sm:grid-cols-4 gap-2"
                >
                  <option value="">Filtrar por sección del cuerpo (todas)</option>
                  {secciones?.map((seccion) => (
                    <option key={seccion.id} value={seccion.id}>
                      {seccion.nombre}
                    </option>
                  ))}
                </select>

                <select
                  value={ejercicioSeleccionado}
                  onChange={(e) => setEjercicioSeleccionado(e.target.value)}
                  className="p-2 rounded bg-slate-700 w-full min-w-0 text-white sm:col-span-4"
                >
                  <option value="">Selecciona un ejercicio</option>
                  {ejerciciosFiltradosParaAgregar?.map((ejercicio) => (
                    <option key={ejercicio.id} value={ejercicio.id}>
                      {ejercicio.nombre}
                    </option>
                  ))}
                </select>

                <input
                  type="number"
                  min="1"
                  placeholder="Series"
                  value={series}
                  onChange={(e) => setSeries(e.target.value)}
                  className="p-2 rounded bg-slate-700 text-white"
                />
                {/* Texto: permite "12", "12,14,16,12" o "al fallo" */}
                <input
                  type="text"
                  maxLength={50}
                  placeholder="Reps: 12 o 12,14,16,12"
                  value={repeticiones}
                  onChange={(e) => setRepeticiones(e.target.value)}
                  className="p-2 rounded bg-slate-700 text-white"
                />
                <input
                  type="text"
                  placeholder="Peso: 15 o 12,14,16,13"
                  value={peso}
                  onChange={(e) => setPeso(e.target.value)}
                  className="p-2 rounded bg-slate-700 text-white sm:col-span-2"
                />
                <p className="text-slate-400 text-xs sm:col-span-4 -mt-1">
                  Repeticiones y peso: un solo valor si es igual en todas las series, o varios separados por coma
                  (uno por serie), ej: 12,14,16,12. Las repeticiones también admiten texto libre, ej: al fallo. El
                  peso es opcional.
                </p>
                <button type="submit" className="bg-blue-600 text-white px-3 py-2 rounded hover:bg-blue-700 text-sm sm:col-span-4">
                  Agregar
                </button>
              </form>
            )}

            {itemEditando && rutina.rutinaEjercicios.some((i) => i.id === itemEditando.id) && (
              <form
                onSubmit={(e) => handleActualizarItem(e, rutina.id)}
                className="<YAxis tick={ESTILO_EJE} width={44} domain={dominio ?? ['auto', 'auto']} /> mb-4 bg-slate-900 p-3 rounded border border-yellow-600"
              >
                <p className="text-white text-sm sm:col-span-4 font-bold">
                  Editando: {itemEditando.ejercicio.nombre}
                </p>
                <input
                  type="number"
                  min="1"
                  placeholder="Series"
                  value={seriesEdit}
                  onChange={(e) => setSeriesEdit(e.target.value)}
                  className="p-2 rounded bg-slate-700 text-white"
                />
                <input
                  type="text"
                  maxLength={50}
                  placeholder="Reps: 12 o 12,14,16,12"
                  value={repeticionesEdit}
                  onChange={(e) => setRepeticionesEdit(e.target.value)}
                  className="p-2 rounded bg-slate-700 text-white"
                />
                <input
                  type="text"
                  placeholder="Peso: 15 o 12,14,16,13"
                  value={pesoEdit}
                  onChange={(e) => setPesoEdit(e.target.value)}
                  className="p-2 rounded bg-slate-700 text-white sm:col-span-2"
                />
                <div className="sm:col-span-4 flex gap-2">
                  <button type="submit" className="bg-blue-600 text-white px-3 py-2 rounded hover:bg-blue-700 text-sm">
                    Guardar cambios
                  </button>
                  <button
                    type="button"
                    onClick={() => setItemEditando(null)}
                    className="bg-slate-600 text-white px-3 py-2 rounded hover:bg-slate-700 text-sm"
                  >
                    Cancelar
                  </button>
                </div>
              </form>
            )}

            {rutina.rutinaEjercicios.length === 0 ? (
              <p className="text-slate-400 text-sm">Sin ejercicios asignados todavía.</p>
            ) : (
              <div className="flex flex-col gap-2">
                {rutina.rutinaEjercicios.map((item) => (
                  <div key={item.id} className="flex flex-wrap items-center gap-3 bg-slate-900 p-2 rounded">
                    {item.ejercicio.imagenUrl ? (
                      <ImagenProtegida
                        ruta={item.ejercicio.imagenUrl}
                        alt={item.ejercicio.nombre}
                        onClick={() => setEjercicioAmpliado(item.ejercicio)}
                        className="w-12 h-12 object-cover rounded cursor-pointer hover:opacity-80 transition"
                      />
                    ) : (
                      <div className="w-12 h-12 bg-slate-700 rounded flex items-center justify-center text-xs text-slate-400">
                        S/I
                      </div>
                    )}
                    {/* min-w-[10rem]: si el texto no tiene al menos ~160 px, los
                        botones pasan a la línea de abajo en vez de apretarlo */}
                    <div className="flex-1 min-w-40">
                      <p className="text-white text-sm font-bold">{item.ejercicio.nombre}</p>
                      <p className="text-slate-400 text-xs">
                        {item.series} series x {formatearRepeticiones(item.repeticiones)} — {formatearPeso(item.peso)}
                      </p>
                    </div>
                    {/* Editar y quitar ejercicios: solo quien gestiona rutinas.
                        En celular los botones ocupan su propia línea (w-full) para
                        que el texto del ejercicio use todo el ancho; desde tableta
                        (sm) vuelven a la misma línea que el texto */}
                    {puedeGestionarRutinas && (
                      <div className="flex gap-2 w-full sm:w-auto justify-end">
                        <button
                          onClick={() => abrirEdicionItem(item)}
                          className="objetivo-tactil bg-yellow-700 text-white px-2 py-1 rounded hover:bg-yellow-800 text-xs"
                        >
                          Editar
                        </button>
                        <button
                          onClick={() => handleQuitarEjercicio(rutina.id, item.id)}
                          className="objetivo-tactil bg-red-600 text-white px-2 py-1 rounded hover:bg-red-700 text-xs"
                        >
                          Quitar
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      {ejercicioAmpliado && ejercicioAmpliado.imagenUrl && (
        <div
          onClick={() => setEjercicioAmpliado(null)}
          className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4 sm:p-8 cursor-pointer"
        >
          <div className="max-w-3xl w-full">
            <ImagenProtegida
              ruta={ejercicioAmpliado.imagenUrl}
              alt={ejercicioAmpliado.nombre}
              className="w-full max-h-[80vh] object-contain rounded"
            />
            <p className="text-white text-center mt-4 text-lg font-bold">
              {ejercicioAmpliado.nombre}
            </p>
            {ejercicioAmpliado.descripcion && (
              <p className="text-slate-300 text-center text-sm mt-1">
                {ejercicioAmpliado.descripcion}
              </p>
            )}
            <p className="text-slate-400 text-center text-xs mt-2">
              Haz clic en cualquier parte para cerrar y volver a la rutina
            </p>
          </div>
        </div>
      )}
    </div>
  )
}

export default RutinasPage