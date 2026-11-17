import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../context/AuthContext'
import { useNotification } from '../context/NotificationContext'
import api from '../api'
import { mensajeDeError } from '../utils/errores'
import PanelLateral from '../components/PanelLateral'
import Campo from '../components/Campo'

interface HorarioEntrenador {
  id: number
  diaSemana: string
  horaInicio: string
  horaFin: string
}

interface Entrenador {
  id: number
  nombre: string
  especialidad: string | null
  telefono: string | null
  horarios: HorarioEntrenador[]
}

interface FormEntrenador {
  nombre: string
  especialidad: string
  telefono: string
}

const entrenadorVacio: FormEntrenador = { nombre: '', especialidad: '', telefono: '' }

const DIAS_SEMANA = ['LUNES', 'MARTES', 'MIERCOLES', 'JUEVES', 'VIERNES', 'SABADO', 'DOMINGO']

// Teléfono: de 7 a 20 caracteres entre dígitos, espacios, paréntesis, + y -
// (la misma regla que ya usamos en Usuarios)
const REGEX_TELEFONO = /^[\d\s()+-]{7,20}$/

// Validación en el navegador antes de llamar al servidor. Devuelve un objeto
// { campo: mensaje }; si está vacío, todo está bien. El teléfono es opcional:
// solo se valida si se escribió algo
function validarEntrenador(f: FormEntrenador): Record<string, string> {
  const errores: Record<string, string> = {}
  if (!f.nombre.trim()) errores.nombre = 'El nombre es obligatorio'
  const telefono = f.telefono.trim()
  if (telefono && !REGEX_TELEFONO.test(telefono)) {
    errores.telefono = 'El teléfono no es válido (usa solo números, espacios, + o -)'
  }
  return errores
}

function EntrenadoresPage() {
  const { usuario } = useAuth()
  const { notificar, confirmar } = useNotification()
  const esAdministrador = usuario?.rol === 'Administrador'
  const queryClient = useQueryClient()

  // Panel "Nuevo entrenador": abierto o cerrado, lo escrito en él, sus
  // errores por campo y la bandera de "guardando" para evitar dobles envíos
  const [panelAbierto, setPanelAbierto] = useState(false)
  const [form, setForm] = useState<FormEntrenador>(entrenadorVacio)
  const [errores, setErrores] = useState<Record<string, string>>({})
  const [guardando, setGuardando] = useState(false)

  // Formulario de horario: se abre dentro de la tarjeta de UN entrenador
  const [entrenadorAgregandoHorario, setEntrenadorAgregandoHorario] = useState<number | null>(null)
  const [diaHorario, setDiaHorario] = useState('LUNES')
  const [horaInicio, setHoraInicio] = useState('')
  const [horaFin, setHoraFin] = useState('')

  const { data: entrenadores, isLoading, isError } = useQuery<Entrenador[]>({
    queryKey: ['entrenadores'],
    queryFn: async () => {
      const response = await api.get('/entrenadores')
      return response.data
    },
  })

  const abrirPanel = () => {
    setErrores({})
    setPanelAbierto(true)
  }

  // "Cancelar" descarta lo escrito; la X y Escape solo cierran y conservan el
  // borrador, por si fue un cierre accidental
  const cancelarPanel = () => {
    setForm(entrenadorVacio)
    setErrores({})
    setPanelAbierto(false)
  }

  const handleCrearEntrenador = async (e: React.FormEvent) => {
    e.preventDefault()
    // Si ya hay un envío en curso, se ignora el segundo clic o Enter
    if (guardando) return

    const erroresNuevos = validarEntrenador(form)
    setErrores(erroresNuevos)
    if (Object.keys(erroresNuevos).length > 0) return

    setGuardando(true)
    try {
      await api.post('/entrenadores', {
        nombre: form.nombre.trim(),
        especialidad: form.especialidad.trim(),
        telefono: form.telefono.trim(),
      })
      setForm(entrenadorVacio)
      setPanelAbierto(false)
      queryClient.invalidateQueries({ queryKey: ['entrenadores'] })
      notificar('Entrenador agregado correctamente', 'exito')
    } catch (err) {
      notificar(mensajeDeError(err, 'Error al crear el entrenador'), 'error')
    } finally {
      // finally se ejecuta con éxito o con error: el botón siempre se libera
      setGuardando(false)
    }
  }

  const handleEliminarEntrenador = async (entrenador: Entrenador) => {
    const confirmado = await confirmar(`¿Eliminar a ${entrenador.nombre} y todo su horario?`, {
      variante: 'peligro',
      textoAceptar: 'Eliminar',
    })
    if (!confirmado) return

    try {
      await api.delete(`/entrenadores/${entrenador.id}`)
      queryClient.invalidateQueries({ queryKey: ['entrenadores'] })
      notificar('Entrenador eliminado', 'exito')
    } catch (err) {
      notificar(mensajeDeError(err, 'Error al eliminar el entrenador'), 'error')
    }
  }

  const abrirAgregarHorario = (entrenadorId: number) => {
    setEntrenadorAgregandoHorario(entrenadorId)
    setDiaHorario('LUNES')
    setHoraInicio('')
    setHoraFin('')
  }

  const handleAgregarHorario = async (e: React.FormEvent, entrenadorId: number) => {
    e.preventDefault()
    if (!horaInicio || !horaFin) {
      notificar('Hora de inicio y fin son obligatorias', 'error')
      return
    }

    try {
      await api.post(`/entrenadores/${entrenadorId}/horarios`, {
        diaSemana: diaHorario,
        horaInicio,
        horaFin,
      })
      setEntrenadorAgregandoHorario(null)
      queryClient.invalidateQueries({ queryKey: ['entrenadores'] })
      notificar('Horario agregado correctamente', 'exito')
    } catch (err) {
      notificar(mensajeDeError(err, 'Error al agregar el horario'), 'error')
    }
  }

  const handleQuitarHorario = async (entrenadorId: number, horarioId: number) => {
    const confirmado = await confirmar('¿Quitar este bloque de horario?', {
      variante: 'peligro',
      textoAceptar: 'Quitar',
    })
    if (!confirmado) return

    try {
      await api.delete(`/entrenadores/${entrenadorId}/horarios/${horarioId}`)
      queryClient.invalidateQueries({ queryKey: ['entrenadores'] })
      notificar('Horario eliminado', 'exito')
    } catch (err) {
      notificar(mensajeDeError(err, 'Error al quitar el horario'), 'error')
    }
  }

  // Clase común de los campos de los formularios: ancho completo y min-w-0
  // para que un campo (por ejemplo un campo de hora) nunca ensanche el formulario
  const claseCampo = 'w-full min-w-0 p-2 rounded bg-slate-700 text-white'

  return (
    <div>
      {/* Título a la izquierda y botón de alta a la derecha. El botón solo lo
          ve el Administrador: el resto de roles consulta la disponibilidad */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <h1 className="text-3xl font-bold text-white">
          {esAdministrador ? 'Entrenadores' : 'Disponibilidad de entrenadores'}
        </h1>
        {esAdministrador && (
          <button onClick={abrirPanel} className="bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700">
            + Nuevo entrenador
          </button>
        )}
      </div>

      {/* ===== Panel: NUEVO ENTRENADOR ===== */}
      {esAdministrador && (
        <PanelLateral abierto={panelAbierto} titulo="Nuevo entrenador" onCerrar={() => setPanelAbierto(false)}>
          <form onSubmit={handleCrearEntrenador} noValidate className="grid grid-cols-1 gap-3">
            <Campo etiqueta="Nombre" obligatorio error={errores.nombre}>
              <input
                type="text"
                placeholder="Nombre completo"
                value={form.nombre}
                onChange={(e) => setForm({ ...form, nombre: e.target.value })}
                className={claseCampo}
              />
            </Campo>

            <Campo etiqueta="Especialidad">
              <input
                type="text"
                placeholder="Ej. Musculación, funcional (opcional)"
                value={form.especialidad}
                onChange={(e) => setForm({ ...form, especialidad: e.target.value })}
                className={claseCampo}
              />
            </Campo>

            <Campo etiqueta="Teléfono" error={errores.telefono}>
              <input
                type="text"
                inputMode="tel"
                placeholder="Celular (opcional)"
                value={form.telefono}
                onChange={(e) => setForm({ ...form, telefono: e.target.value })}
                className={claseCampo}
              />
            </Campo>

            <div className="flex gap-2 mt-2">
              <button
                type="submit"
                disabled={guardando}
                className="bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700 disabled:opacity-50"
              >
                {guardando ? 'Guardando…' : 'Agregar entrenador'}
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
      )}

      {isLoading && <p className="text-white">Cargando...</p>}
      {isError && <p className="text-red-400">Error al cargar los entrenadores</p>}

      {/* Estado vacío: al Administrador se le ofrece el siguiente paso */}
      {entrenadores && entrenadores.length === 0 && (
        <div className="bg-slate-800 rounded p-8 text-center max-w-xl">
          <p className="text-slate-300 mb-4">Todavía no hay entrenadores registrados.</p>
          {esAdministrador && (
            <button
              onClick={abrirPanel}
              className="bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700 text-sm"
            >
              Agregar el primer entrenador
            </button>
          )}
        </div>
      )}

      {/* Una columna en celular y tableta, dos desde 1024 px (lg). minmax(0,1fr)
          impide que el contenido de una tarjeta ensanche la columna */}
      <div className="grid grid-cols-[minmax(0,1fr)] lg:grid-cols-2 gap-4">
        {entrenadores?.map((entrenador) => (
          <div key={entrenador.id} className="bg-slate-800 rounded p-4">
            {/* flex-wrap: si el nombre y los botones no caben juntos, los
                botones pasan a la línea de abajo */}
            <div className="flex flex-wrap justify-between items-start gap-2 mb-2">
              <div className="min-w-0">
                <p className="text-white font-bold text-lg wrap-break-word">{entrenador.nombre}</p>
                {entrenador.especialidad && <p className="text-slate-400 text-sm">{entrenador.especialidad}</p>}
                {entrenador.telefono && <p className="text-slate-400 text-sm">{entrenador.telefono}</p>}
              </div>

              {esAdministrador && (
                <div className="flex gap-2">
                  <button
                    onClick={() => abrirAgregarHorario(entrenador.id)}
                    className="objetivo-tactil bg-blue-600 text-white px-3 py-1 rounded hover:bg-blue-700 text-sm"
                  >
                    + Horario
                  </button>
                  <button
                    onClick={() => handleEliminarEntrenador(entrenador)}
                    className="objetivo-tactil bg-red-600 text-white px-3 py-1 rounded hover:bg-red-700 text-sm"
                  >
                    Eliminar
                  </button>
                </div>
              )}
            </div>

            {entrenadorAgregandoHorario === entrenador.id && (
              // En celular: el día ocupa toda la fila, Inicio y Fin quedan lado
              // a lado, y los botones debajo. Desde 640 px (sm): tres columnas.
              // Por eso el día y los botones llevan col-span con y sin prefijo
              <form
                onSubmit={(e) => handleAgregarHorario(e, entrenador.id)}
                className="grid grid-cols-2 sm:grid-cols-2 gap-2 mb-3 bg-slate-900 p-3 rounded"
              >
                <Campo etiqueta="Día" className="col-span-2 sm:col-span-3">
                  <select value={diaHorario} onChange={(e) => setDiaHorario(e.target.value)} className={claseCampo}>
                    {DIAS_SEMANA.map((dia) => (
                      <option key={dia} value={dia}>
                        {dia}
                      </option>
                    ))}
                  </select>
                </Campo>
                <Campo etiqueta="Hora de inicio">
                  <input
                    type="time"
                    value={horaInicio}
                    onChange={(e) => setHoraInicio(e.target.value)}
                    className={claseCampo}
                  />
                </Campo>
                <Campo etiqueta="Hora de fin">
                  <input
                    type="time"
                    value={horaFin}
                    onChange={(e) => setHoraFin(e.target.value)}
                    className={claseCampo}
                  />
                </Campo>
                <div className="col-span-2 sm:col-span-1 flex items-end gap-2">
                  <button
                    type="submit"
                    className="objetivo-tactil bg-blue-600 text-white px-3 py-1 rounded hover:bg-blue-700 text-sm"
                  >
                    Agregar
                  </button>
                  <button
                    type="button"
                    onClick={() => setEntrenadorAgregandoHorario(null)}
                    className="objetivo-tactil bg-slate-600 text-white px-3 py-1 rounded hover:bg-slate-700 text-sm"
                  >
                    Cancelar
                  </button>
                </div>
              </form>
            )}

            {entrenador.horarios.length === 0 ? (
              <p className="text-slate-400 text-sm">Sin horario asignado.</p>
            ) : (
              <ul className="text-sm text-slate-300 space-y-1">
                {entrenador.horarios.map((horario) => (
                  <li
                    key={horario.id}
                    className="flex flex-wrap justify-between items-center gap-2 bg-slate-900 px-2 py-1 rounded"
                  >
                    <span>
                      <span className="font-bold">{horario.diaSemana}</span>: {horario.horaInicio} - {horario.horaFin}
                    </span>
                    {esAdministrador && (
                      <button
                        onClick={() => handleQuitarHorario(entrenador.id, horario.id)}
                        className="objetivo-tactil bg-red-600 text-white px-2 py-0.5 rounded hover:bg-red-700 text-xs"
                      >
                        Quitar
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

export default EntrenadoresPage