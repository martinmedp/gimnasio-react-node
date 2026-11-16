import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNotification } from '../context/NotificationContext'
import { useAuth } from '../context/AuthContext'
import api from '../api'
import { mensajeDeError } from '../utils/errores'
import PanelLateral from '../components/PanelLateral'
import Campo from '../components/Campo'

interface Plan {
  id: number
  nombre: string
  tipo: string
  precio: string
  duracionDias: number | null
  cantidadEntradas: number | null
}

// El formulario guarda todo como texto (así trabajan los inputs); el
// backend lo convierte, igual que antes
interface PlanForm {
  nombre: string
  tipo: string
  precio: string
  duracionDias: string
  cantidadEntradas: string
}

const planVacio: PlanForm = { nombre: '', tipo: 'mensual', precio: '', duracionDias: '', cantidadEntradas: '' }

// Validación en el navegador antes de llamar al servidor (el servidor sigue
// validando; esto da el mensaje pegado al campo que falló). Devuelve un
// objeto { campo: mensaje }; si está vacío, todo está bien
function validarPlan(f: PlanForm): Record<string, string> {
  const errores: Record<string, string> = {}

  if (!f.nombre.trim()) errores.nombre = 'El nombre es obligatorio'

  const precio = Number(f.precio)
  if (f.precio.trim() === '') {
    errores.precio = 'El precio es obligatorio'
  } else if (!Number.isFinite(precio) || precio < 0) {
    errores.precio = 'El precio debe ser un número válido, no negativo'
  }

  // La duración es opcional: solo se valida si se escribió algo
  if (f.duracionDias.trim() !== '') {
    const dias = Number(f.duracionDias)
    if (!Number.isInteger(dias) || dias < 1) {
      errores.duracionDias = 'La duración debe ser un número entero de días, mayor a 0'
    }
  }

  // Una tiquetera necesita saber cuántas entradas incluye
  if (f.tipo === 'tiquetera') {
    const entradas = Number(f.cantidadEntradas)
    if (f.cantidadEntradas.trim() === '') {
      errores.cantidadEntradas = 'Una tiquetera necesita la cantidad de entradas'
    } else if (!Number.isInteger(entradas) || entradas < 1) {
      errores.cantidadEntradas = 'La cantidad de entradas debe ser un número entero mayor a 0'
    }
  }

  return errores
}

// Los campos del formulario, compartidos por "Nuevo plan" y "Editar plan"
// para no escribirlos dos veces. Devuelve solo los campos (un fragmento): se
// colocan directamente en la rejilla del formulario que los contiene.
// "onCambio" recibe solo lo que cambió, por ejemplo { precio: "90000" }
interface CamposPlanProps {
  valores: PlanForm
  onCambio: (cambios: Partial<PlanForm>) => void
  errores: Record<string, string>
}

function CamposPlan({ valores, onCambio, errores }: CamposPlanProps) {
  // Ancho completo y min-w-0: un campo nunca ensancha el formulario
  const clase = 'w-full min-w-0 p-2 rounded bg-slate-700 text-white'

  return (
    <>
      <Campo etiqueta="Nombre" className="col-span-2" obligatorio error={errores.nombre}>
        <input
          type="text"
          placeholder="Ej. Mensualidad Full"
          value={valores.nombre}
          onChange={(e) => onCambio({ nombre: e.target.value })}
          className={clase}
        />
      </Campo>

      <Campo etiqueta="Tipo">
        <select value={valores.tipo} onChange={(e) => onCambio({ tipo: e.target.value })} className={clase}>
          <option value="mensual">Mensual</option>
          <option value="anual">Anual</option>
          <option value="tiquetera">Tiquetera</option>
        </select>
      </Campo>

      <Campo etiqueta="Precio" obligatorio error={errores.precio}>
        <input
          type="number"
          min="0"
          inputMode="decimal"
          placeholder="Precio"
          value={valores.precio}
          onChange={(e) => onCambio({ precio: e.target.value })}
          className={clase}
        />
      </Campo>

      <Campo etiqueta="Duración (días)" error={errores.duracionDias}>
        <input
          type="number"
          min="1"
          inputMode="numeric"
          placeholder="Ej. 30"
          value={valores.duracionDias}
          onChange={(e) => onCambio({ duracionDias: e.target.value })}
          className={clase}
        />
      </Campo>

      {/* Solo las tiqueteras llevan cantidad de entradas */}
      {valores.tipo === 'tiquetera' && (
        <Campo etiqueta="Cantidad de entradas" obligatorio error={errores.cantidadEntradas}>
          <input
            type="number"
            min="1"
            inputMode="numeric"
            placeholder="Ej. 12"
            value={valores.cantidadEntradas}
            onChange={(e) => onCambio({ cantidadEntradas: e.target.value })}
            className={clase}
          />
        </Campo>
      )}
    </>
  )
}

function PlanesPage() {
  const { notificar, confirmar } = useNotification()
  // Eliminar planes es exclusivo del Administrador (la Recepcionista
  // puede crearlos y editarlos, igual que en el backend)
  const { usuario } = useAuth()
  const esAdministrador = usuario?.rol === 'Administrador'

  const queryClient = useQueryClient()

  // Panel "Nuevo plan": abierto o cerrado, y lo escrito en él
  const [panelNuevoAbierto, setPanelNuevoAbierto] = useState(false)
  const [formNuevo, setFormNuevo] = useState<PlanForm>(planVacio)
  // Panel "Editar plan": está abierto mientras haya un plan en "planEditando";
  // sus valores viven aparte, en "formEdit"
  const [planEditando, setPlanEditando] = useState<Plan | null>(null)
  const [formEdit, setFormEdit] = useState<PlanForm>(planVacio)
  // Errores por campo (solo hay un panel abierto a la vez, así que se
  // comparten) y bandera de "guardando" para evitar dobles envíos
  const [errores, setErrores] = useState<Record<string, string>>({})
  const [guardando, setGuardando] = useState(false)

  const { data: planes, isLoading, isError } = useQuery<Plan[]>({
    queryKey: ['planes'],
    queryFn: async () => {
      const response = await api.get('/planes')
      return response.data
    },
  })

  // Si el tipo no es tiquetera, la cantidad de entradas no aplica: se manda
  // vacía aunque el campo se haya llenado antes de cambiar el tipo. Así un
  // plan mensual nunca guarda entradas sobrantes
  const datosParaEnviar = (f: PlanForm) => ({
    nombre: f.nombre.trim(),
    tipo: f.tipo,
    precio: f.precio,
    duracionDias: f.duracionDias,
    cantidadEntradas: f.tipo === 'tiquetera' ? f.cantidadEntradas : '',
  })

  // ===== Crear =====
  const abrirNuevo = () => {
    setErrores({})
    setPanelNuevoAbierto(true)
  }

  // "Cancelar" descarta lo escrito; la X y Escape solo cierran y conservan el
  // borrador, por si fue un cierre accidental
  const cancelarNuevo = () => {
    setFormNuevo(planVacio)
    setErrores({})
    setPanelNuevoAbierto(false)
  }

  const handleCrearPlan = async (e: React.FormEvent) => {
    e.preventDefault()
    // Si ya hay un envío en curso, se ignora el segundo clic o Enter
    if (guardando) return

    const erroresNuevos = validarPlan(formNuevo)
    setErrores(erroresNuevos)
    if (Object.keys(erroresNuevos).length > 0) return

    setGuardando(true)
    try {
      await api.post('/planes', datosParaEnviar(formNuevo))
      setFormNuevo(planVacio)
      setPanelNuevoAbierto(false)
      queryClient.invalidateQueries({ queryKey: ['planes'] })
      notificar('Plan creado correctamente', 'exito')
    } catch (err) {
      notificar(mensajeDeError(err, 'Error al crear el plan'), 'error')
    } finally {
      // finally se ejecuta con éxito o con error: el botón siempre se libera
      setGuardando(false)
    }
  }

  // ===== Editar =====
  const abrirEdicion = (plan: Plan) => {
    setErrores({})
    setPlanEditando(plan)
    setFormEdit({
      nombre: plan.nombre,
      tipo: plan.tipo,
      precio: plan.precio,
      duracionDias: plan.duracionDias ? String(plan.duracionDias) : '',
      cantidadEntradas: plan.cantidadEntradas ? String(plan.cantidadEntradas) : '',
    })
  }

  const handleActualizarPlan = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!planEditando || guardando) return

    const erroresNuevos = validarPlan(formEdit)
    setErrores(erroresNuevos)
    if (Object.keys(erroresNuevos).length > 0) return

    setGuardando(true)
    try {
      await api.put(`/planes/${planEditando.id}`, datosParaEnviar(formEdit))
      // Al quedar en null, el panel de edición se cierra solo
      setPlanEditando(null)
      queryClient.invalidateQueries({ queryKey: ['planes'] })
      notificar('Plan actualizado correctamente', 'exito')
    } catch (err) {
      notificar(mensajeDeError(err, 'Error al actualizar el plan'), 'error')
    } finally {
      setGuardando(false)
    }
  }

  // ===== Eliminar =====
  const handleEliminarPlan = async (plan: Plan) => {
    const confirmado = await confirmar(`¿Eliminar el plan "${plan.nombre}"?`, {
      variante: 'peligro',
      textoAceptar: 'Eliminar',
    })
    if (!confirmado) return

    try {
      await api.delete(`/planes/${plan.id}`)
      queryClient.invalidateQueries({ queryKey: ['planes'] })
      notificar('Plan eliminado', 'exito')
    } catch (err) {
      // El backend explica el motivo si el plan no se puede eliminar
      notificar(mensajeDeError(err, 'Error al eliminar el plan'), 'error')
    }
  }

  const formatearPrecio = (precio: string) => Number(precio).toLocaleString('es-CO')

  // Los botones de un plan, compartidos por la tabla y las tarjetas. Editar
  // lo ve todo el que llega a esta pantalla; Eliminar, solo el Administrador
  const botonesDe = (plan: Plan) => (
    <>
      <button
        onClick={() => abrirEdicion(plan)}
        className="objetivo-tactil bg-blue-600 text-white px-3 py-1 rounded hover:bg-blue-700 text-sm"
      >
        Editar
      </button>
      {esAdministrador && (
        <button
          onClick={() => handleEliminarPlan(plan)}
          className="objetivo-tactil bg-red-600 text-white px-3 py-1 rounded hover:bg-red-700 text-sm"
        >
          Eliminar
        </button>
      )}
    </>
  )

  return (
    <div>
      {/* Título a la izquierda y botón de alta a la derecha */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <h1 className="text-3xl font-bold text-white">Planes del gimnasio</h1>
        <button onClick={abrirNuevo} className="bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700">
          + Nuevo plan
        </button>
      </div>

      {/* ===== Panel: NUEVO PLAN ===== */}
      <PanelLateral abierto={panelNuevoAbierto} titulo="Nuevo plan" onCerrar={() => setPanelNuevoAbierto(false)}>
        <form onSubmit={handleCrearPlan} noValidate className="grid grid-cols-2 gap-3">
          <CamposPlan
            valores={formNuevo}
            onCambio={(cambios) => setFormNuevo((anterior) => ({ ...anterior, ...cambios }))}
            errores={errores}
          />

          <div className="col-span-2 flex gap-2 mt-2">
            <button
              type="submit"
              disabled={guardando}
              className="bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700 disabled:opacity-50"
            >
              {guardando ? 'Guardando…' : 'Crear plan'}
            </button>
            <button
              type="button"
              onClick={cancelarNuevo}
              className="bg-slate-600 text-white px-4 py-2 rounded hover:bg-slate-700"
            >
              Cancelar
            </button>
          </div>
        </form>
      </PanelLateral>

      {/* ===== Panel: EDITAR PLAN =====
          Abierto mientras haya un plan en "planEditando". El "planEditando &&"
          de dentro es necesario porque TypeScript no sabe que el panel cerrado
          no dibuja su contenido */}
      <PanelLateral abierto={planEditando !== null} titulo="Editar plan" onCerrar={() => setPlanEditando(null)}>
        {planEditando && (
          <form onSubmit={handleActualizarPlan} noValidate className="grid grid-cols-2 gap-3">
            <CamposPlan
              valores={formEdit}
              onCambio={(cambios) => setFormEdit((anterior) => ({ ...anterior, ...cambios }))}
              errores={errores}
            />

            <div className="col-span-2 flex gap-2 mt-2">
              <button
                type="submit"
                disabled={guardando}
                className="bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700 disabled:opacity-50"
              >
                {guardando ? 'Guardando…' : 'Guardar cambios'}
              </button>
              <button
                type="button"
                onClick={() => setPlanEditando(null)}
                className="bg-slate-600 text-white px-4 py-2 rounded hover:bg-slate-700"
              >
                Cancelar
              </button>
            </div>
          </form>
        )}
      </PanelLateral>

      {isLoading && <p className="text-white">Cargando...</p>}
      {isError && <p className="text-red-400">Error al cargar los planes</p>}

      {/* Estado vacío: ofrece el siguiente paso */}
      {planes && planes.length === 0 && (
        <div className="bg-slate-800 rounded p-8 text-center max-w-xl">
          <p className="text-slate-300 mb-4">Todavía no hay planes creados.</p>
          <button onClick={abrirNuevo} className="bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700 text-sm">
            Crear el primer plan
          </button>
        </div>
      )}

      {planes && planes.length > 0 && (
        <>
          {/* ===== Tabla: solo desde 768 px. En celular se ven las tarjetas ===== */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-white">
              <thead>
                <tr className="border-b border-slate-700">
                  <th className="py-2">Nombre</th>
                  <th className="py-2">Tipo</th>
                  <th className="py-2">Precio</th>
                  <th className="py-2">Duración</th>
                  <th className="py-2">Entradas</th>
                  <th className="py-2">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {planes.map((plan) => (
                  <tr key={plan.id} className="border-b border-slate-800">
                    <td className="py-2 pr-4">{plan.nombre}</td>
                    <td className="py-2 pr-4 capitalize">{plan.tipo}</td>
                    <td className="py-2 pr-4">${formatearPrecio(plan.precio)}</td>
                    <td className="py-2 pr-4">{plan.duracionDias ? `${plan.duracionDias} días` : '-'}</td>
                    <td className="py-2 pr-4">{plan.cantidadEntradas ?? '-'}</td>
                    <td className="py-2">
                      {/* El flex va en un div interior: poner "flex" directamente
                          en un <td> lo saca del layout de la tabla */}
                      <div className="flex gap-2">{botonesDe(plan)}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* ===== Vista de celular (menos de 768 px) =====
              Una tarjeta por plan, con los mismos datos y acciones que la fila */}
          <div className="md:hidden space-y-3">
            {planes.map((plan) => (
              <div key={plan.id} className="bg-slate-800 rounded p-4 text-white text-sm">
                {/* Nombre y tipo a la izquierda, precio a la derecha. min-w-0
                    deja que un nombre largo se parta en líneas */}
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-bold wrap-break-word">{plan.nombre}</p>
                    <p className="text-slate-400 text-xs capitalize">{plan.tipo}</p>
                  </div>
                  <p className="font-bold whitespace-nowrap">${formatearPrecio(plan.precio)}</p>
                </div>

                {/* Solo se muestra lo que el plan tiene */}
                {plan.duracionDias && <p className="text-slate-300 mt-2">Duración: {plan.duracionDias} días</p>}
                {plan.cantidadEntradas !== null && (
                  <p className="text-slate-300 mt-1">Entradas: {plan.cantidadEntradas}</p>
                )}

                <div className="flex flex-wrap gap-2 mt-3">{botonesDe(plan)}</div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

export default PlanesPage