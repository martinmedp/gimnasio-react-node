import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../context/AuthContext'
import { useNotification } from '../context/NotificationContext'
import api from '../api'
import { mensajeDeError } from '../utils/errores'
import Campo from '../components/Campo'

interface CategoriaGasto {
  id: number
  nombre: string
}

function CategoriasGastoPage() {
  const { usuario } = useAuth()
  const { notificar, confirmar } = useNotification()
  const queryClient = useQueryClient()

  // Mismos roles que gestionan gastos en el backend
  const puedeGestionar = usuario?.rol === 'Administrador' || usuario?.rol === 'Recepcionista'

  const [nombreNueva, setNombreNueva] = useState('')
  // Error del campo del formulario de alta (vacío = sin error)
  const [errorNueva, setErrorNueva] = useState('')

  // Edición en línea: guardamos cuál fila se está editando y su texto.
  // null = ninguna fila en edición
  const [editandoId, setEditandoId] = useState<number | null>(null)
  const [nombreEdit, setNombreEdit] = useState('')

  const { data: categorias, isLoading, isError } = useQuery<CategoriaGasto[]>({
    queryKey: ['categorias-gasto'],
    queryFn: async () => {
      const response = await api.get('/categorias-gasto')
      return response.data
    },
    enabled: puedeGestionar,
  })

  const handleCrear = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!nombreNueva.trim()) {
      setErrorNueva('El nombre es obligatorio')
      return
    }

    try {
      await api.post('/categorias-gasto', { nombre: nombreNueva.trim() })
      setNombreNueva('')
      setErrorNueva('')
      queryClient.invalidateQueries({ queryKey: ['categorias-gasto'] })
      notificar('Categoría creada correctamente', 'exito')
    } catch (err) {
      // El backend responde 409 si ya existe una categoría con ese nombre
      notificar(mensajeDeError(err, 'Error al crear la categoría'), 'error')
    }
  }

  const abrirEdicion = (categoria: CategoriaGasto) => {
    setEditandoId(categoria.id)
    setNombreEdit(categoria.nombre)
  }

  const handleGuardarEdicion = async (id: number) => {
    if (!nombreEdit.trim()) {
      notificar('El nombre es obligatorio', 'error')
      return
    }

    try {
      await api.put(`/categorias-gasto/${id}`, { nombre: nombreEdit.trim() })
      setEditandoId(null)
      queryClient.invalidateQueries({ queryKey: ['categorias-gasto'] })
      notificar('Categoría actualizada correctamente', 'exito')
    } catch (err) {
      notificar(mensajeDeError(err, 'Error al actualizar la categoría'), 'error')
    }
  }

  const handleEliminar = async (categoria: CategoriaGasto) => {
    const confirmado = await confirmar(`¿Eliminar la categoría "${categoria.nombre}"?`, {
      variante: 'peligro',
      textoAceptar: 'Eliminar',
    })
    if (!confirmado) return

    try {
      await api.delete(`/categorias-gasto/${categoria.id}`)
      queryClient.invalidateQueries({ queryKey: ['categorias-gasto'] })
      notificar('Categoría eliminada', 'exito')
    } catch (err) {
      // Si la categoría ya tiene gastos, el backend responde 409 con un
      // mensaje claro ("tiene gastos asociados") y lo mostramos tal cual
      notificar(mensajeDeError(err, 'Error al eliminar la categoría'), 'error')
    }
  }

  // Todos los hooks ya se llamaron arriba; este return anticipado es seguro
  if (!puedeGestionar) {
    return <p className="text-red-400">No tienes acceso a esta sección.</p>
  }

  return (
    <div>
      <h1 className="text-3xl font-bold text-white mb-6">Categorías de gasto</h1>

      {/* Alta: en celular el campo y el botón se apilan; desde 640 px (sm) van
          en una fila, con el botón alineado al borde inferior del campo */}
      <form
        onSubmit={handleCrear}
        noValidate
        className="flex flex-col sm:flex-row sm:items-end gap-2 mb-6 bg-slate-800 p-4 rounded max-w-xl"
      >
        <Campo etiqueta="Nueva categoría" className="sm:flex-1" obligatorio error={errorNueva}>
          <input
            type="text"
            placeholder="Ej. Mantenimiento"
            value={nombreNueva}
            onChange={(e) => {
              setNombreNueva(e.target.value)
              setErrorNueva('')
            }}
            className="w-full min-w-0 p-2 rounded bg-slate-700 text-white"
          />
        </Campo>
        <button
          type="submit"
          className="objetivo-tactil bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700"
        >
          Agregar
        </button>
      </form>

      {isLoading && <p className="text-white">Cargando...</p>}
      {isError && <p className="text-red-400">Error al cargar las categorías</p>}

      {categorias && categorias.length === 0 && (
        <p className="text-slate-400">Todavía no hay categorías. Crea la primera arriba.</p>
      )}

      {/* Lista de filas (en vez de tabla): se adapta sola al ancho, sin
          necesidad de una vista aparte para celular */}
      {categorias && categorias.length > 0 && (
        <ul className="max-w-xl space-y-2">
          {categorias.map((categoria) => (
            <li key={categoria.id} className="bg-slate-800 rounded p-3">
              {editandoId === categoria.id ? (
                // Edición en línea dentro de un formulario: Enter guarda y
                // Escape cancela. El campo ocupa el ancho y, si los botones no
                // caben a su lado, pasan a la línea de abajo (flex-wrap)
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    handleGuardarEdicion(categoria.id)
                  }}
                  className="flex flex-wrap items-center gap-2"
                >
                  <input
                    type="text"
                    aria-label={`Nombre de la categoría ${categoria.nombre}`}
                    value={nombreEdit}
                    onChange={(e) => setNombreEdit(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') setEditandoId(null)
                    }}
                    className="flex-1 min-w-[10rem] p-2 rounded bg-slate-700 text-white"
                    autoFocus
                  />
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      className="objetivo-tactil bg-blue-600 text-white px-3 py-1 rounded hover:bg-blue-700 text-sm"
                    >
                      Guardar
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditandoId(null)}
                      className="objetivo-tactil bg-slate-600 text-white px-3 py-1 rounded hover:bg-slate-700 text-sm"
                    >
                      Cancelar
                    </button>
                  </div>
                </form>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {/* min-w-0 + wrap-break-word: un nombre largo se parte en
                      líneas en vez de empujar los botones */}
                  <span className="text-white min-w-0 wrap-break-word">{categoria.nombre}</span>
                  <div className="flex gap-2">
                    <button
                      onClick={() => abrirEdicion(categoria)}
                      className="objetivo-tactil bg-blue-600 text-white px-3 py-1 rounded hover:bg-blue-700 text-sm"
                    >
                      Editar
                    </button>
                    <button
                      onClick={() => handleEliminar(categoria)}
                      className="objetivo-tactil bg-red-600 text-white px-3 py-1 rounded hover:bg-red-700 text-sm"
                    >
                      Eliminar
                    </button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export default CategoriasGastoPage