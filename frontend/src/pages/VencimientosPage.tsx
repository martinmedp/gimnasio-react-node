import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../context/AuthContext'
import { useNotification } from '../context/NotificationContext'
import api from '../api'
import TarjetaDato from '../components/TarjetaDato'
import { mensajeDeError } from '../utils/errores'
import { formatearFecha } from '../utils/formato'

// Una membresía de las listas de seguimiento, tal como la devuelve
// GET /vencimientos
interface ElementoVencimiento {
  membresiaId: number
  cliente: { id: number; nombre: string; documento: string; telefono: string | null }
  plan: { nombre: string; tipo: string }
  fechaInicio: string
  fechaFin: string | null
  entradasRestantes: number | null
  // Negativo = ya venció hace tantos días; null = sin fecha de fin
  diasParaVencer: number | null
}

interface DatosVencimientos {
  parametros: { dias: number; umbralEntradas: number }
  resumen: {
    vencidas: number
    porVencer: number
    tiqueterasPorAgotarse: number
    sinPago: number
  }
  vencidas: ElementoVencimiento[]
  porVencer: ElementoVencimiento[]
  tiqueterasPorAgotarse: ElementoVencimiento[]
  sinPago: ElementoVencimiento[]
}

type Seccion = 'vencidas' | 'porVencer' | 'tiqueterasPorAgotarse' | 'sinPago'

// Cómo se muestra cada lista. Un arreglo en vez de cuatro bloques casi
// iguales: el diseño de las cuatro secciones se escribe una sola vez
const SECCIONES: { clave: Seccion; titulo: string; ayuda: string; vacio: string; colorTitulo: string }[] = [
  {
    clave: 'vencidas',
    titulo: 'Ya vencidas',
    ayuda:
      'La fecha de fin ya pasó, pero la membresía sigue activa porque el cambio de estado es manual. ' +
      'Cuando confirmes que no renovó, márcala como vencida y saldrá de esta lista.',
    vacio: 'No hay membresías vencidas pendientes de marcar.',
    colorTitulo: 'text-red-400',
  },
  {
    clave: 'porVencer',
    titulo: 'Por vencer',
    ayuda: 'Vencen dentro del plazo elegido arriba. Es el momento de avisarles para que renueven.',
    vacio: 'Ninguna membresía vence en este plazo.',
    colorTitulo: 'text-orange-400',
  },
  {
    clave: 'tiqueterasPorAgotarse',
    titulo: 'Tiqueteras por agotarse',
    ayuda: 'Les quedan pocas entradas.',
    vacio: 'Ninguna tiquetera está por agotarse.',
    colorTitulo: 'text-yellow-400',
  },
  {
    clave: 'sinPago',
    titulo: 'Sin pago',
    ayuda:
      'Están inscritos y activos pero no tienen ningún pago válido (los pagos anulados no cuentan). ' +
      'Es la lista de cobros pendientes.',
    vacio: 'Todas las membresías activas tienen su pago.',
    colorTitulo: 'text-blue-400',
  },
]

// Teléfono "limpio": solo los dígitos. En los datos puede haber espacios,
// guiones o algún carácter equivocado
function soloDigitos(telefono: string): string {
  return telefono.replace(/\D/g, '')
}

// Número para el enlace de WhatsApp: solo dígitos y con el indicativo de
// Colombia (57). Si el número no tiene un formato reconocible, devuelve
// null y no se ofrece el botón
function numeroWhatsApp(telefono: string | null): string | null {
  if (!telefono) return null
  const digitos = soloDigitos(telefono)
  if (digitos.length === 10) return `57${digitos}`
  if (digitos.length === 12 && digitos.startsWith('57')) return digitos
  return null
}

// "Vence en 3 días", "Vence mañana", "Venció hace 2 días"...
function textoDias(dias: number | null, yaVencida: boolean): string {
  if (dias === null) return 'Sin fecha de fin'
  if (yaVencida) {
    const hace = Math.abs(dias)
    return hace === 0 ? 'Venció hoy' : `Venció hace ${hace} día(s)`
  }
  if (dias <= 0) return 'Vence hoy'
  if (dias === 1) return 'Vence mañana'
  return `Vence en ${dias} días`
}

// Mensaje que se deja escrito en WhatsApp, según la lista
function armarMensaje(seccion: Seccion, elemento: ElementoVencimiento): string {
  // Solo el primer nombre, para que suene natural
  const nombre = elemento.cliente.nombre.split(' ')[0]
  const plan = elemento.plan.nombre
  const fecha = elemento.fechaFin ? formatearFecha(elemento.fechaFin) : ''

  switch (seccion) {
    case 'vencidas':
      return `Hola ${nombre}, tu membresía "${plan}" venció el ${fecha}. ¿Quieres renovarla? Te esperamos.`
    case 'porVencer':
      return `Hola ${nombre}, tu membresía "${plan}" vence el ${fecha}. ¿Quieres renovarla?`
    case 'tiqueterasPorAgotarse':
      return `Hola ${nombre}, te quedan ${elemento.entradasRestantes} entradas en tu tiquetera. ¿Quieres renovarla?`
    case 'sinPago':
      return `Hola ${nombre}, tu membresía "${plan}" tiene el pago pendiente. ¿Cuándo puedes pasar a cancelarla?`
  }
}

interface TablaSeccionProps {
  seccion: Seccion
  elementos: ElementoVencimiento[]
  vacio: string
  // Solo la lista de vencidas ofrece "Marcar vencida"
  onMarcarVencida?: (elemento: ElementoVencimiento) => void
}

function TablaEscritorio({ seccion, elementos, vacio, onMarcarVencida }: TablaSeccionProps) {
  if (elementos.length === 0) {
    return <p className="text-slate-500 text-sm">{vacio}</p>
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-white text-sm">
        <thead>
          <tr className="border-b border-slate-700">
            <th className="py-2 pr-4">Cliente</th>
            <th className="py-2 pr-4">Teléfono</th>
            <th className="py-2 pr-4">Plan</th>
            <th className="py-2 pr-4">Vencimiento</th>
            <th className="py-2 pr-4 text-right">Entradas</th>
            <th className="py-2">Acciones</th>
          </tr>
        </thead>
        <tbody>
          {elementos.map((elemento) => {
            const whatsapp = numeroWhatsApp(elemento.cliente.telefono)

            return (
              <tr key={elemento.membresiaId} className="border-b border-slate-800 align-top">
                <td className="py-2 pr-4">
                  {elemento.cliente.nombre}
                  <span className="block text-slate-500 text-xs">{elemento.cliente.documento}</span>
                </td>
                {/* El teléfono se muestra tal como está guardado, para que
                    un dato mal escrito se note y se pueda corregir */}
                <td className="py-2 pr-4 whitespace-nowrap">{elemento.cliente.telefono ?? '-'}</td>
                <td className="py-2 pr-4">{elemento.plan.nombre}</td>
                <td className="py-2 pr-4 whitespace-nowrap">
                  {elemento.fechaFin ? formatearFecha(elemento.fechaFin) : '-'}
                  <span className={`block text-xs ${seccion === 'vencidas' ? 'text-red-300' : 'text-slate-400'}`}>
                    {textoDias(elemento.diasParaVencer, seccion === 'vencidas')}
                  </span>
                </td>
                <td className="py-2 pr-4 text-right">
                  {elemento.entradasRestantes !== null ? elemento.entradasRestantes : '-'}
                </td>
                <td className="py-2">
                  <div className="flex flex-wrap gap-2">
                    {elemento.cliente.telefono && soloDigitos(elemento.cliente.telefono).length > 0 && (
                      <a
                        href={`tel:${soloDigitos(elemento.cliente.telefono)}`}
                        className="bg-slate-600 text-white px-3 py-1 rounded hover:bg-slate-700 text-xs"
                      >
                        Llamar
                      </a>
                    )}
                    {whatsapp && (
                      <a
                        href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(armarMensaje(seccion, elemento))}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="bg-green-600 text-white px-3 py-1 rounded hover:bg-green-700 text-xs"
                      >
                        WhatsApp
                      </a>
                    )}
                    <Link
                      to={`/clientes/${elemento.cliente.id}/membresia`}
                      className="bg-teal-600 text-white px-3 py-1 rounded hover:bg-teal-700 text-xs"
                    >
                      Membresía
                    </Link>
                    {onMarcarVencida && (
                      <button
                        onClick={() => onMarcarVencida(elemento)}
                        className="bg-yellow-600 text-white px-3 py-1 rounded hover:bg-yellow-700 text-xs"
                      >
                        Marcar vencida
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
// NUEVO: vista de celular de una lista de seguimiento. Una tarjeta por
// membresía, con los mismos datos y las mismas acciones que la fila de la
// tabla. Los botones Llamar y WhatsApp son lo más útil de esta pantalla en
// un teléfono, por eso llevan el tamaño táctil
function TarjetasSeccion({ seccion, elementos, onMarcarVencida }: Omit<TablaSeccionProps, 'vacio'>) {
  return (
    <div className="md:hidden space-y-3">
      {elementos.map((elemento) => {
        const whatsapp = numeroWhatsApp(elemento.cliente.telefono)
        const digitos = elemento.cliente.telefono ? soloDigitos(elemento.cliente.telefono) : ''

        return (
          <div key={elemento.membresiaId} className="bg-slate-800 rounded p-4 text-white text-sm">
            <p className="font-bold wrap-break-word">{elemento.cliente.nombre}</p>
            <p className="text-slate-400 text-xs">Doc. {elemento.cliente.documento}</p>

            <p className="text-slate-300 mt-2">{elemento.plan.nombre}</p>
            <p className="mt-1">
              {elemento.fechaFin ? formatearFecha(elemento.fechaFin) : '-'}
              <span className={`block text-xs ${seccion === 'vencidas' ? 'text-red-300' : 'text-slate-400'}`}>
                {textoDias(elemento.diasParaVencer, seccion === 'vencidas')}
              </span>
            </p>

            {/* Entradas solo si el plan las tiene (tiqueteras) */}
            {elemento.entradasRestantes !== null && (
              <p className="text-slate-300 mt-1">Entradas restantes: {elemento.entradasRestantes}</p>
            )}
            {/* El teléfono se muestra tal como está guardado, para que un
                dato mal escrito se note y se pueda corregir */}
            {elemento.cliente.telefono && <p className="text-slate-400 mt-1">Tel. {elemento.cliente.telefono}</p>}

            <div className="flex flex-wrap gap-2 mt-3">
              {digitos.length > 0 && (
                <a
                  href={`tel:${digitos}`}
                  className="objetivo-tactil bg-slate-600 text-white px-3 py-1 rounded hover:bg-slate-700 text-sm"
                >
                  Llamar
                </a>
              )}
              {whatsapp && (
                <a
                  href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(armarMensaje(seccion, elemento))}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="objetivo-tactil bg-green-700 text-white px-3 py-1 rounded hover:bg-green-800 text-sm"
                >
                  WhatsApp
                </a>
              )}
              <Link
                to={`/clientes/${elemento.cliente.id}/membresia`}
                className="objetivo-tactil bg-blue-600 text-white px-3 py-1 rounded hover:bg-blue-700 text-sm"
              >
                Membresía
              </Link>
              {onMarcarVencida && (
                <button
                  onClick={() => onMarcarVencida(elemento)}
                  className="objetivo-tactil bg-yellow-700 text-white px-3 py-1 rounded hover:bg-yellow-800 text-sm"
                >
                  Marcar vencida
                </button>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}

// NUEVO: la página sigue usando <TablaSeccion .../> exactamente igual que
// antes. Este componente decide qué dibujar: si la lista está vacía, el
// mensaje; si no, la tabla (desde 768 px) y las tarjetas (por debajo)
function TablaSeccion(props: TablaSeccionProps) {
  if (props.elementos.length === 0) {
    return <p className="text-slate-400 text-sm">{props.vacio}</p>
  }

  return (
    <>
      <div className="hidden md:block">
        <TablaEscritorio {...props} />
      </div>
      <TarjetasSeccion
        seccion={props.seccion}
        elementos={props.elementos}
        onMarcarVencida={props.onMarcarVencida}
      />
    </>
  )
}

function VencimientosPage() {
  const { usuario } = useAuth()
  const { notificar, confirmar } = useNotification()
  const queryClient = useQueryClient()

  const puedeVer = usuario?.rol === 'Administrador' || usuario?.rol === 'Recepcionista'

  // Cuántos días hacia adelante se mira en "Por vencer"
  const [dias, setDias] = useState(7)

  // El plazo va dentro de la queryKey: al cambiarlo se vuelve a consultar
  const { data, isLoading, isError, error } = useQuery<DatosVencimientos>({
    queryKey: ['vencimientos', dias],
    queryFn: async () => {
      const response = await api.get('/vencimientos', { params: { dias } })
      return response.data
    },
    enabled: puedeVer,
  })

  const handleMarcarVencida = async (elemento: ElementoVencimiento) => {
    const confirmado = await confirmar(
      `¿Marcar como vencida la membresía "${elemento.plan.nombre}" de ${elemento.cliente.nombre}?`,
      { textoAceptar: 'Marcar vencida' }
    )
    if (!confirmado) return

    try {
      await api.put(`/membresias/${elemento.membresiaId}/estado`, { estado: 'vencida' })
      notificar('Membresía marcada como vencida', 'exito')
      // Sale de esta lista, y deja de verse la alerta en la tabla de Clientes
      queryClient.invalidateQueries({ queryKey: ['vencimientos'] })
      queryClient.invalidateQueries({ queryKey: ['clientes'] })
    } catch (err) {
      notificar(mensajeDeError(err, 'No se pudo cambiar el estado de la membresía'), 'error')
    }
  }

  // Todos los hooks ya se llamaron arriba; este return anticipado es seguro
  if (!puedeVer) {
    return <p className="text-red-400">No tienes acceso a esta sección.</p>
  }

  return (
    <div>
      <h1 className="text-3xl font-bold text-white mb-2">Vencimientos de membresías</h1>
      <p className="text-slate-400 text-sm mb-6 max-w-3xl">
        Seguimiento de las membresías activas: a quién avisar antes de que se pierda. Cada cliente aparece según su
        membresía más reciente, así que quien ya renovó no se muestra por la anterior.
      </p>

      <div className="flex items-end gap-3 mb-6">
        <div>
          <label className="text-slate-400 text-sm block mb-1">Mirar los próximos</label>
          <select
            value={dias}
            onChange={(e) => setDias(Number(e.target.value))}
            className="p-2 rounded bg-slate-700 text-white"
          >
            <option value={3}>3 días</option>
            <option value={7}>7 días</option>
            <option value={15}>15 días</option>
            <option value={30}>30 días</option>
          </select>
        </div>
      </div>

      {isLoading && <p className="text-white">Cargando...</p>}
      {isError && <p className="text-red-400">{mensajeDeError(error, 'No se pudieron cargar los vencimientos.')}</p>}

      {data && (
        <>
          {/* Resumen: un número por lista. Rojo/naranja solo si hay algo que atender */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-8 max-w-4xl">
            <TarjetaDato
              titulo="Ya vencidas"
              valor={String(data.resumen.vencidas)}
              claseValor={data.resumen.vencidas > 0 ? 'text-red-400' : 'text-white'}
            />
            <TarjetaDato
              titulo={`Vencen en ${data.parametros.dias} días`}
              valor={String(data.resumen.porVencer)}
              claseValor={data.resumen.porVencer > 0 ? 'text-orange-400' : 'text-white'}
            />
            <TarjetaDato
              titulo="Tiqueteras por agotarse"
              valor={String(data.resumen.tiqueterasPorAgotarse)}
              claseValor={data.resumen.tiqueterasPorAgotarse > 0 ? 'text-yellow-400' : 'text-white'}
            />
            <TarjetaDato
              titulo="Sin pago"
              valor={String(data.resumen.sinPago)}
              claseValor={data.resumen.sinPago > 0 ? 'text-blue-400' : 'text-white'}
            />
          </div>

          {SECCIONES.map((seccion) => (
            <div key={seccion.clave} className="mb-10">
              <h2 className={`text-xl font-bold mb-1 ${seccion.colorTitulo}`}>
                {seccion.titulo} ({data.resumen[seccion.clave]})
              </h2>
              <p className="text-slate-400 text-xs mb-3 max-w-3xl">
                {seccion.clave === 'tiqueterasPorAgotarse'
                  ? `Les quedan ${data.parametros.umbralEntradas} entradas o menos.`
                  : seccion.ayuda}
              </p>
              <TablaSeccion
                seccion={seccion.clave}
                elementos={data[seccion.clave]}
                vacio={seccion.vacio}
                onMarcarVencida={seccion.clave === 'vencidas' ? handleMarcarVencida : undefined}
              />
            </div>
          ))}
        </>
      )}
    </div>
  )
}

export default VencimientosPage