import { cloneElement, useEffect, useId, useState } from 'react'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useNotification } from '../context/NotificationContext'
import api, { API_URL } from '../api'


import { mensajeDeError } from '../utils/errores'
import { POLITICA_VERSION } from '../config/politicaDatos'
// NUEVO: panel que se desliza desde la derecha (creado en el paso 1)
import PanelLateral from '../components/PanelLateral'
// NUEVO: menú "⋯ Más" de cada fila (type = solo se importa el tipo)
import MenuFila, { type OpcionMenu } from '../components/MenuFila'

interface CuentaVinculada {
  email: string
  activo: boolean
}

interface Cliente {
  id: number
  nombre: string
  documento: string
  telefono: string | null
  email: string | null
  fechaNacimiento: string | null
  estatura: number | null
  fotoUrl: string | null
  estado: string
  autorizacionDatosEn: string | null
  alertaMembresia: boolean
  alertaMembresiaVencida: boolean
  usuario: CuentaVinculada | null
}

// Respuesta de GET /clientes/buscar
interface RespuestaBusqueda {
  clientes: Cliente[]
  total: number
  pagina: number
  porPagina: number
  totalPaginas: number
  // Clientes con la cuenta pendiente de activar (sin importar la búsqueda)
  pendientesDeActivar: number
}

interface NuevoClienteForm {
  nombre: string
  documento: string
  telefono: string
  email: string
  fechaNacimiento: string
  estatura: string
}

const clienteVacio: NuevoClienteForm = {
  nombre: '',
  documento: '',
  telefono: '',
  email: '',
  fechaNacimiento: '',
  estatura: '',
}

// NUEVO: pequeño envoltorio "etiqueta + campo". Dentro del panel los campos
// quedan en dos columnas; con la etiqueta siempre visible se sabe qué dato es
// cada uno incluso después de escribirlo (el placeholder desaparece al
// escribir). "className" permite que un campo ocupe las dos columnas

// NUEVO: validación en el navegador antes de llamar al servidor. Devuelve un
// objeto { campo: mensaje }; si está vacío, todo está bien. El servidor sigue
// validando con zod: esto solo ahorra una ida y vuelta y da el mensaje
// pegado al campo que falló
function validarCliente(d: { nombre: string; documento: string; email: string | null }) {
  const errores: Record<string, string> = {}
  if (!d.nombre.trim()) errores.nombre = 'El nombre es obligatorio'
  if (!d.documento.trim()) errores.documento = 'El documento es obligatorio'
  // Formato mínimo: algo@algo.algo (el email es opcional: solo se valida si se escribió)
  if (d.email && !/^\S+@\S+\.\S+$/.test(d.email)) errores.email = 'El email no parece válido'
  return errores
}

// Envoltorio "etiqueta + campo + error". Mejoras respecto a la versión anterior:
// - La etiqueta queda VINCULADA al campo (htmlFor/id): al pulsarla se enfoca el
//   campo y los lectores de pantalla la anuncian
// - "obligatorio" muestra un asterisco rojo
// - "error" pinta el borde en rojo y muestra el mensaje debajo del campo
// El campo (input) entra como hijo y cloneElement le agrega los atributos
// necesarios sin tener que repetirlos en cada input
function Campo({
  etiqueta,
  className = '',
  obligatorio = false,
  error,
  children,
}: {
  etiqueta: string
  className?: string
  obligatorio?: boolean
  error?: string
  children: React.ReactElement<any>
}) {
  // useId genera un identificador único y estable para este campo
  const id = useId()
  const idError = `${id}-error`

  return (
    <div className={`min-w-0 ${className}`}>
      <label htmlFor={id} className="text-slate-400 text-sm block mb-1">
        {etiqueta}
        {obligatorio && <span className="text-red-400" aria-hidden="true"> *</span>}
      </label>
      {cloneElement(children, {
        id,
        // aria-invalid y aria-describedby avisan a los lectores de pantalla
        // de que hay un error y dónde está su texto
        'aria-invalid': error ? true : undefined,
        'aria-describedby': error ? idError : undefined,
        'aria-required': obligatorio || undefined,
        // Se conservan las clases originales del input y se añade el borde rojo
        className: `${children.props.className ?? ''} ${error ? 'ring-1 ring-red-500' : ''}`,
      })}
      {error && (
        <p id={idError} className="text-red-400 text-xs mt-1">
          {error}
        </p>
      )}
    </div>
  )
}



// NUEVO: avatar del cliente. Con foto la muestra; sin foto dibuja un círculo
// con las iniciales (primeras letras de las dos primeras palabras del nombre).
// "tamano" permite usarlo pequeño en la tabla y grande en el panel de edición
function Avatar({
  nombre,
  fotoUrl,
  tamano = 'normal',
}: {
  nombre: string
  fotoUrl: string | null
  tamano?: 'normal' | 'grande'
}) {
  const clases = tamano === 'grande' ? 'w-16 h-16 text-xl' : 'w-10 h-10 text-sm'

  if (fotoUrl) {
    return <img src={`${API_URL}${fotoUrl}`} alt={nombre} className={`${clases} object-cover rounded-full`} />
  }

  // split(/\s+/) separa por espacios (aunque haya varios seguidos)
  const iniciales = nombre
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((palabra) => palabra[0]?.toUpperCase() ?? '')
    .join('')

  return (
    <div
      aria-label={nombre}
      className={`${clases} rounded-full bg-slate-600 text-white flex items-center justify-center font-semibold`}
    >
      {iniciales || '?'}
    </div>
  )
}

// NUEVO: filas grises que parpadean mientras llega la primera carga de la
// lista. Es mejor que un "Cargando..." suelto: reserva el espacio y evita
// que la pantalla salte cuando llegan los datos
function EsqueletoTabla() {
  return (
    <div className="space-y-2 animate-pulse" aria-label="Cargando clientes">
      {[1, 2, 3, 4, 5].map((n) => (
        <div key={n} className="h-12 bg-slate-800 rounded" />
      ))}
    </div>
  )
}
// NUEVO: insignia de estado de la membresía. El estado se comunica con TEXTO
// y un símbolo, no solo con color: así se entiende con daltonismo y en
// celular, donde no existe el "pasar el ratón" del tooltip anterior.
// Los fondos son lo bastante oscuros para que el texto blanco se lea bien.
// Si no hay alerta se muestra un guion: con los datos actuales no se puede
// distinguir "vigente" de "sin membresía"
function InsigniaMembresia({ vencida, porVencer }: { vencida: boolean; porVencer: boolean }) {
  if (vencida) {
    return <span className="bg-red-600 text-white text-xs px-2 py-1 rounded whitespace-nowrap">✕ Vencida</span>
  }
  if (porVencer) {
    return <span className="bg-orange-700 text-white text-xs px-2 py-1 rounded whitespace-nowrap">⚠ Por vencer</span>
  }
  return <span className="text-slate-400 text-xs">-</span>
}

function ClientesPage() {
  const { usuario } = useAuth()
  const { notificar, confirmar } = useNotification()

  // Qué puede hacer cada rol en esta pantalla. Estas banderas reflejan la
  // matriz de permisos del backend: ocultar un botón evita mostrar acciones
  // que fallarían, pero la protección real sigue estando en el servidor
  const rol = usuario?.rol
  const esAdministrador = rol === 'Administrador'
  // Crear y editar clientes: Administrador y Recepcionista
  const puedeGestionarClientes = rol === 'Administrador' || rol === 'Recepcionista'
  // Medidas corporales: Administrador y Entrenador (la Recepcionista no)
  const puedeVerMedidas = rol === 'Administrador' || rol === 'Entrenador'
  // Membresía y pagos: Administrador y Recepcionista (el Entrenador no)
  const puedeVerMembresia = rol === 'Administrador' || rol === 'Recepcionista'
  // Rutinas las ven todos los roles de personal; Eliminar es solo del Administrador

  const [nuevoCliente, setNuevoCliente] = useState<NuevoClienteForm>(clienteVacio)
  // NUEVO: controla si el panel de "Nuevo cliente" está abierto. El panel de
  // edición no necesita bandera propia: está abierto mientras haya un
  // cliente en "clienteEditando"
  const [panelNuevoAbierto, setPanelNuevoAbierto] = useState(false)
  const [clienteEditando, setClienteEditando] = useState<Cliente | null>(null)
  const [nuevaPasswordEdit, setNuevaPasswordEdit] = useState('')
  const [emailNuevaCuenta, setEmailNuevaCuenta] = useState('')
  const [passwordNuevaCuenta, setPasswordNuevaCuenta] = useState('')

  // ===== Búsqueda y paginación =====
  // "texto" es lo que hay escrito en la caja en cada momento; "textoBuscado"
  // es lo que realmente se envía al servidor. Se separan para esperar a que
  // termines de escribir: sin esto, cada tecla lanzaría una consulta
  const [texto, setTexto] = useState('')
  const [textoBuscado, setTextoBuscado] = useState('')
  const [cuenta, setCuenta] = useState('')
  const [pagina, setPagina] = useState(1)
  const [porPagina, setPorPagina] = useState(20)

  const [autorizacionNuevo, setAutorizacionNuevo] = useState(false)
  // NUEVO: errores por campo (compartidos por los dos paneles: solo uno está
  // abierto a la vez) y bandera de "guardando" para evitar dobles envíos
  const [errores, setErrores] = useState<Record<string, string>>({})
  const [guardando, setGuardando] = useState(false)

  // NUEVO: al abrir o cerrar un panel, o cambiar de cliente, se limpian los
  // errores para que no aparezcan restos de un intento anterior
  useEffect(() => {
    setErrores({})
  }, [panelNuevoAbierto, clienteEditando?.id])



  // Espera 400 ms desde la última tecla antes de buscar. El efecto devuelve
  // una función que cancela la espera: si sigues escribiendo, la espera
  // anterior se descarta y empieza otra. Una búsqueda nueva vuelve a la página 1
  useEffect(() => {
    const espera = setTimeout(() => {
      setTextoBuscado(texto.trim())
      setPagina(1)
    }, 400)
    return () => clearTimeout(espera)
  }, [texto])

  const queryClient = useQueryClient()

  // La clave de la consulta incluye todos los criterios: al cambiar
  // cualquiera, TanStack Query vuelve a pedir los datos solo. Empieza con
  // ['clientes', ...], así que los invalidateQueries({ queryKey: ['clientes'] })
  // de abajo también la refrescan. keepPreviousData deja visible la lista
  // anterior mientras llega la nueva (sin parpadeos al cambiar de página)
  const { data, isLoading, isError, error, isFetching } = useQuery<RespuestaBusqueda>({
    queryKey: ['clientes', 'buscar', { texto: textoBuscado, cuenta, pagina, porPagina }],
    queryFn: async () => {
      const response = await api.get('/clientes/buscar', {
        params: { texto: textoBuscado || undefined, cuenta: cuenta || undefined, pagina, porPagina },
      })
      return response.data
    },
    placeholderData: keepPreviousData,
  })

  // Si se eliminó el último cliente de una página, esa página deja de
  // existir: se vuelve a la última que sí existe
  useEffect(() => {
    if (data && pagina > data.totalPaginas) {
      setPagina(data.totalPaginas)
    }
  }, [data, pagina])

  const cambiarCuenta = (valor: string) => {
    setCuenta(valor)
    setPagina(1)
  }

  const cambiarPorPagina = (valor: number) => {
    setPorPagina(valor)
    setPagina(1)
  }

  const limpiarBusqueda = () => {
    setTexto('')
    setTextoBuscado('')
    setCuenta('')
    setPagina(1)
  }

  const hayFiltros = texto !== '' || cuenta !== ''


  const handleCrearCliente = async (e: React.FormEvent) => {
    e.preventDefault()
    // Si ya hay un envío en curso, se ignora el segundo clic o Enter
    if (guardando) return

    // NUEVO: se valida antes de enviar; si falla, los mensajes salen junto a cada campo
    const erroresNuevos = validarCliente(nuevoCliente)
    setErrores(erroresNuevos)
    if (Object.keys(erroresNuevos).length > 0) return

    if (!autorizacionNuevo) {
      notificar('Confirma que el cliente autorizó el tratamiento de sus datos personales', 'error')
      return
    }

    setGuardando(true)
    try {
      await api.post('/clientes', { ...nuevoCliente, autorizacion: true, politicaVersion: POLITICA_VERSION })
      setNuevoCliente(clienteVacio)
      setAutorizacionNuevo(false)
      // Al guardar, el panel se cierra y la lista queda a la vista
      setPanelNuevoAbierto(false)
      queryClient.invalidateQueries({ queryKey: ['clientes'] })
      notificar('Cliente agregado correctamente', 'exito')
    } catch (err) {
      notificar(mensajeDeError(err, 'Error al crear el cliente (revisa que el documento no esté repetido)'), 'error')
    } finally {
      // finally se ejecuta con éxito o con error: el botón siempre se libera
      setGuardando(false)
    }
  }


  // NUEVO: "Cancelar" cierra el panel y descarta lo escrito. En cambio, la X
  // y la tecla Escape solo cierran y conservan el borrador, por si fue un
  // cierre accidental
  const cancelarNuevoCliente = () => {
    setNuevoCliente(clienteVacio)
    setAutorizacionNuevo(false)
    setPanelNuevoAbierto(false)
  }

  // Para clientes anteriores a esta función: el personal deja constancia de
  // que el cliente autorizó el tratamiento de sus datos
  const handleRegistrarAutorizacion = async (cliente: Cliente) => {
    const confirmado = await confirmar(
      `¿Confirmas que ${cliente.nombre} autorizó el tratamiento de sus datos personales? Queda registrada la fecha de hoy.`,
      { textoAceptar: 'Registrar autorización' }
    )
    if (!confirmado) return

    try {
      await api.post(`/clientes/${cliente.id}/autorizacion`, { autorizacion: true, politicaVersion: POLITICA_VERSION })
      queryClient.invalidateQueries({ queryKey: ['clientes'] })
      notificar('Autorización registrada', 'exito')
    } catch (err) {
      notificar(mensajeDeError(err, 'No se pudo registrar la autorización'), 'error')
    }
  }

  const abrirEdicion = (cliente: Cliente) => {
    setClienteEditando(cliente)
    setNuevaPasswordEdit('')
    setEmailNuevaCuenta(cliente.email ?? '')
    setPasswordNuevaCuenta('')
  }


  const handleActualizarCliente = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!clienteEditando || guardando) return

    // Misma validación que al crear (el email puede venir como null)
    const erroresNuevos = validarCliente({
      nombre: clienteEditando.nombre,
      documento: clienteEditando.documento,
      email: clienteEditando.email,
    })
    setErrores(erroresNuevos)
    if (Object.keys(erroresNuevos).length > 0) return

    setGuardando(true)
    try {
      await api.put(`/clientes/${clienteEditando.id}`, clienteEditando)
      // Al quedar en null, el panel de edición se cierra solo
      setClienteEditando(null)
      queryClient.invalidateQueries({ queryKey: ['clientes'] })
      notificar('Cliente actualizado correctamente', 'exito')
    } catch (err) {
      notificar('Error al actualizar el cliente', 'error')
    } finally {
      setGuardando(false)
    }
  }



  const handleEliminarCliente = async (id: number) => {
    const confirmado = await confirmar('¿Seguro que quieres eliminar este cliente?', {
      variante: 'peligro',
      textoAceptar: 'Eliminar',
    })
    if (!confirmado) return

    try {
      await api.delete(`/clientes/${id}`)
      queryClient.invalidateQueries({ queryKey: ['clientes'] })
      notificar('Cliente eliminado', 'exito')
    } catch (err: any) {
      notificar(err.response?.data?.error || 'Error al eliminar el cliente', 'error')
    }
  }

  const handleSeleccionarFoto = async (e: React.ChangeEvent<HTMLInputElement>, clienteId: number) => {
    const archivo = e.target.files ? e.target.files[0] : null
    if (!archivo) return

    const formData = new FormData()
    formData.append('foto', archivo)

    try {
      await api.put(`/clientes/${clienteId}/foto`, formData)
      queryClient.invalidateQueries({ queryKey: ['clientes'] })
    } catch (err) {
      notificar(mensajeDeError(err, 'Error al subir la foto'), 'error')
    } finally {
      e.target.value = ''
    }
  }

  const handleCrearCuenta = async () => {
    if (!clienteEditando) return

    if (!emailNuevaCuenta || !passwordNuevaCuenta) {
      notificar('Email y contraseña son obligatorios', 'error')
      return
    }
    if (passwordNuevaCuenta.length < 8) {
      notificar('La contraseña debe tener al menos 8 caracteres', 'error')
      return
    }

    try {
      const response = await api.post(`/clientes/${clienteEditando.id}/cuenta`, {
        email: emailNuevaCuenta,
        password: passwordNuevaCuenta,
      })
      setClienteEditando({ ...clienteEditando, usuario: response.data })
      setPasswordNuevaCuenta('')
      queryClient.invalidateQueries({ queryKey: ['clientes'] })
      notificar('Cuenta de acceso creada correctamente', 'exito')
    } catch (err: any) {
      notificar(err.response?.data?.error || 'Error al crear la cuenta de acceso', 'error')
    }
  }

  const handleCambiarEstadoCuenta = async () => {
    if (!clienteEditando?.usuario) return

    const estadoActual = clienteEditando.usuario.activo
    const accion = estadoActual ? 'desactivar' : 'activar'
    const confirmado = await confirmar(`¿Seguro que quieres ${accion} el acceso de este cliente al sistema?`, {
      variante: estadoActual ? 'peligro' : 'normal',
      textoAceptar: estadoActual ? 'Desactivar' : 'Activar',
    })
    if (!confirmado) return

    try {
      await api.put(`/clientes/${clienteEditando.id}/cuenta/estado`, { activo: !estadoActual })
      setClienteEditando({
        ...clienteEditando,
        usuario: { ...clienteEditando.usuario, activo: !estadoActual },
      })
      queryClient.invalidateQueries({ queryKey: ['clientes'] })
      notificar(`Cuenta ${estadoActual ? 'desactivada' : 'activada'} correctamente`, 'exito')
    } catch (err) {
      notificar(`Error al ${accion} la cuenta`, 'error')
    }
  }

  const handleRestablecerPassword = async () => {
    if (!clienteEditando) return

    if (!nuevaPasswordEdit || nuevaPasswordEdit.length < 8) {
      notificar('La contraseña debe tener al menos 8 caracteres', 'error')
      return
    }

    try {
      await api.put(`/clientes/${clienteEditando.id}/cuenta/password`, { password: nuevaPasswordEdit })
      notificar('Contraseña actualizada correctamente', 'exito')
      setNuevaPasswordEdit('')
    } catch (err) {
      notificar(mensajeDeError(err, 'Error al restablecer la contraseña'), 'error')
    }
  }

  // Rango que se está mostrando: "Mostrando 21–40 de 53"
  const desde = data && data.total > 0 ? (pagina - 1) * porPagina + 1 : 0
  const hasta = data ? desde + data.clientes.length - (data.clientes.length > 0 ? 1 : 0) : 0

  // NUEVO: opciones del menú "⋯ Más" de un cliente, según el rol. Se usan las
  // mismas banderas de permisos de arriba, así que la matriz de roles no cambia.
  // El botón visible de la fila es Membresía (o Rutinas si el rol no ve
  // Membresía); por eso Rutinas solo entra al menú cuando Membresía es el principal
  const opcionesDeFila = (cliente: Cliente): OpcionMenu[] => {
    const opciones: OpcionMenu[] = []

    if (puedeGestionarClientes) {
      opciones.push({ etiqueta: 'Editar datos', onClick: () => abrirEdicion(cliente) })
    }
    if (puedeVerMembresia) {
      opciones.push({ etiqueta: 'Rutinas', to: `/clientes/${cliente.id}/rutinas` })
    }
    if (puedeVerMedidas) {
      opciones.push({ etiqueta: 'Progreso físico', to: `/clientes/${cliente.id}/medidas` })
    }
    if (puedeGestionarClientes && !cliente.autorizacionDatosEn) {
      opciones.push({
        etiqueta: 'Registrar autorización de datos',
        onClick: () => handleRegistrarAutorizacion(cliente),
      })
    }
    // Eliminar: solo Administrador, siempre al final y en rojo
    if (esAdministrador) {
      opciones.push({
        etiqueta: 'Eliminar cliente',
        onClick: () => handleEliminarCliente(cliente.id),
        peligro: true,
      })
    }
    return opciones
  }

  return (
    <div>
      {/* NUEVO: título a la izquierda y el botón de alta a la derecha. Solo
          lo ven quienes pueden crear clientes (el Entrenador solo consulta) */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <h1 className="text-3xl font-bold text-white">Clientes del gimnasio</h1>
        {puedeGestionarClientes && (
          <button
            onClick={() => setPanelNuevoAbierto(true)}
            className="bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700"
          >
            + Nuevo cliente
          </button>
        )}
      </div>

      {/* ===== Panel: NUEVO CLIENTE ===== */}
      <PanelLateral abierto={panelNuevoAbierto} titulo="Nuevo cliente" onCerrar={() => setPanelNuevoAbierto(false)}>
        <form onSubmit={handleCrearCliente} noValidate className="grid grid-cols-2 gap-3">
          <Campo etiqueta="Nombre" className="col-span-2" obligatorio error={errores.nombre}>
            <input
              type="text"
              placeholder="Nombre completo"
              value={nuevoCliente.nombre}
              onChange={(e) => setNuevoCliente({ ...nuevoCliente, nombre: e.target.value })}
              className="w-full p-2 rounded bg-slate-700 text-white"
            />
          </Campo>
          <Campo etiqueta="Documento" obligatorio error={errores.documento}>
            <input
              type="text"
              placeholder="Documento"
              value={nuevoCliente.documento}
              onChange={(e) => setNuevoCliente({ ...nuevoCliente, documento: e.target.value })}
              className="w-full p-2 rounded bg-slate-700 text-white"
            />
          </Campo>
          <Campo etiqueta="Teléfono">
            <input
              type="text"
              placeholder="Teléfono"
              value={nuevoCliente.telefono} inputMode="tel"
              onChange={(e) => setNuevoCliente({ ...nuevoCliente, telefono: e.target.value })}
              className="w-full p-2 rounded bg-slate-700 text-white"
            />
          </Campo>
          <Campo etiqueta="Email" className="col-span-2" error={errores.email}>
            <input
              type="email"
              placeholder="Email"
              value={nuevoCliente.email}
              onChange={(e) => setNuevoCliente({ ...nuevoCliente, email: e.target.value })}
              className="w-full p-2 rounded bg-slate-700 text-white"
            />
          </Campo>
          <Campo etiqueta="Fecha de nacimiento">
            <input
              type="date"
              value={nuevoCliente.fechaNacimiento}
              onChange={(e) => setNuevoCliente({ ...nuevoCliente, fechaNacimiento: e.target.value })}
              className="w-full p-2 rounded bg-slate-700 text-white"
            />
          </Campo>
          <Campo etiqueta="Estatura (cm)">
            <input
              type="number"
              step="0.1"
              placeholder="Estatura (cm)"
              value={nuevoCliente.estatura}
              onChange={(e) => setNuevoCliente({ ...nuevoCliente, estatura: e.target.value })}
              className="w-full p-2 rounded bg-slate-700 text-white"
            />
          </Campo>

          <label className="col-span-2 flex items-start gap-2 text-slate-300 text-sm">
            <input
              type="checkbox"
              checked={autorizacionNuevo}
              onChange={(e) => setAutorizacionNuevo(e.target.checked)}
              className="mt-1"
            />
            <span>
              El cliente leyó y autorizó el tratamiento de sus datos personales (
              <a href="/politica-de-datos" target="_blank" rel="noopener noreferrer" className="text-blue-400 underline">
                ver política
              </a>
              ).
            </span>
          </label>

          <div className="col-span-2 flex gap-2 mt-2">

            <button
              type="submit"
              disabled={guardando}
              className="bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700 disabled:opacity-50"
            >
              {guardando ? 'Guardando…' : 'Agregar cliente'}
            </button>

            <button
              type="button"
              onClick={cancelarNuevoCliente}
              className="bg-slate-600 text-white px-4 py-2 rounded hover:bg-slate-700"
            >
              Cancelar
            </button>
          </div>
        </form>
      </PanelLateral>

      {/* ===== Panel: EDITAR CLIENTE =====
          Está abierto mientras haya un cliente en "clienteEditando". El
          "clienteEditando &&" de dentro es necesario porque TypeScript no
          sabe que el panel cerrado no dibuja su contenido */}
      <PanelLateral
        abierto={clienteEditando !== null}
        titulo="Editar cliente"
        onCerrar={() => setClienteEditando(null)}
      >
        {clienteEditando && (
          <form onSubmit={handleActualizarCliente} noValidate className="grid grid-cols-2 gap-3">
            {/* NUEVO: foto y botón para cambiarla. "clienteEditando" es una
                copia tomada al abrir el panel, así que su fotoUrl no se
                actualiza al subir una foto nueva; por eso la foto mostrada
                se toma de la lista, que sí se refresca tras subirla */}
            <div className="col-span-2 flex items-center gap-3">
              <Avatar
                nombre={clienteEditando.nombre}
                fotoUrl={data?.clientes.find((c) => c.id === clienteEditando.id)?.fotoUrl ?? clienteEditando.fotoUrl}
                tamano="grande"
              />
              <div>
                <label
                  htmlFor="foto-edicion"
                  className="bg-slate-600 text-white px-3 py-2 rounded hover:bg-slate-700 text-sm cursor-pointer inline-block"
                >
                  Cambiar foto
                </label>
                <input
                  id="foto-edicion"
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handleSeleccionarFoto(e, clienteEditando.id)}
                />
                <p className="text-slate-400 text-xs mt-1">Se guarda al elegir la imagen.</p>
              </div>
            </div>

            <Campo etiqueta="Nombre" className="col-span-2" obligatorio error={errores.nombre}>
              <input
                type="text"
                placeholder="Nombre completo"
                value={clienteEditando.nombre}
                onChange={(e) => setClienteEditando({ ...clienteEditando, nombre: e.target.value })}
                className="w-full p-2 rounded bg-slate-700 text-white"
              />
            </Campo>
            <Campo etiqueta="Documento" obligatorio error={errores.documento}>
              <input
                type="text"
                placeholder="Documento"
                value={clienteEditando.documento}
                onChange={(e) => setClienteEditando({ ...clienteEditando, documento: e.target.value })}
                className="w-full p-2 rounded bg-slate-700 text-white"
              />
            </Campo>
            <Campo etiqueta="Teléfono">
              <input
                type="text"
                placeholder="Teléfono"
                value={clienteEditando.telefono ?? ''} inputMode='tel'
                onChange={(e) => setClienteEditando({ ...clienteEditando, telefono: e.target.value })}
                className="w-full p-2 rounded bg-slate-700 text-white"
              />
            </Campo>
            <Campo etiqueta="Email" className="col-span-2" error={errores.email}>
              <input
                type="email"
                placeholder="Email"
                value={clienteEditando.email ?? ''}
                onChange={(e) => setClienteEditando({ ...clienteEditando, email: e.target.value })}
                className="w-full p-2 rounded bg-slate-700 text-white"
              />
            </Campo>
            <Campo etiqueta="Fecha de nacimiento">
              <input
                type="date"
                value={clienteEditando.fechaNacimiento?.substring(0, 10) ?? ''}
                onChange={(e) => setClienteEditando({ ...clienteEditando, fechaNacimiento: e.target.value })}
                className="w-full p-2 rounded bg-slate-700 text-white"
              />
            </Campo>
            <Campo etiqueta="Estatura (cm)">
              <input
                type="number"
                step="0.1"
                placeholder="Estatura (cm)"
                value={clienteEditando.estatura ?? ''}
                onChange={(e) => setClienteEditando({ ...clienteEditando, estatura: Number(e.target.value) })}
                className="w-full p-2 rounded bg-slate-700 text-white"
              />
            </Campo>

            {/* Cuenta de acceso: solo el Administrador. Dentro del panel los
                controles se apilan en vertical (cabe mejor que en una fila) */}
            {esAdministrador && (
              <div className="col-span-2 border-t border-slate-600 pt-3 mt-1">
                {clienteEditando.usuario ? (
                  <>
                    <p className="text-slate-400 text-sm mb-2">
                      Cuenta de acceso: {clienteEditando.usuario.email} —{' '}
                      <span className={clienteEditando.usuario.activo ? 'text-green-400' : 'text-yellow-400'}>
                        {clienteEditando.usuario.activo ? 'Activa' : 'Pendiente'}
                      </span>
                    </p>
                    <div className="flex flex-col gap-2">
                      <button
                        type="button"
                        onClick={handleCambiarEstadoCuenta}
                        className={`px-3 py-2 rounded text-sm text-white ${clienteEditando.usuario.activo
                          ? 'bg-red-600 hover:bg-red-700'
                          : 'bg-blue-600 hover:bg-blue-700'
                          }`}
                      >
                        {clienteEditando.usuario.activo ? 'Desactivar acceso' : 'Activar acceso'}
                      </button>
                      <input
                        type="password"
                        placeholder="Nueva contraseña"
                        value={nuevaPasswordEdit}
                        onChange={(e) => setNuevaPasswordEdit(e.target.value)}
                        className="p-2 rounded bg-slate-700 text-white"
                      />
                      <button
                        type="button"
                        onClick={handleRestablecerPassword}
                        className="bg-slate-600 text-white px-3 py-2 rounded hover:bg-slate-700 text-sm"
                      >
                        Restablecer clave
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <p className="text-slate-400 text-sm mb-2">
                      Este cliente no tiene cuenta de acceso. Puedes crearle una ahora — quedará activa de inmediato.
                    </p>
                    <div className="flex flex-col gap-2">
                      <input
                        type="email"
                        placeholder="Email para la cuenta"
                        value={emailNuevaCuenta}
                        onChange={(e) => setEmailNuevaCuenta(e.target.value)}
                        className="p-2 rounded bg-slate-700 text-white"
                      />
                      <input
                        type="password"
                        placeholder="Contraseña (mín. 8 caracteres)"
                        value={passwordNuevaCuenta}
                        onChange={(e) => setPasswordNuevaCuenta(e.target.value)}
                        className="p-2 rounded bg-slate-700 text-white"
                      />
                      <button
                        type="button"
                        onClick={handleCrearCuenta}
                        className="bg-blue-600 text-white px-3 py-2 rounded hover:bg-blue-700 text-sm"
                      >
                        Crear cuenta de acceso
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}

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
                onClick={() => setClienteEditando(null)}
                className="bg-slate-600 text-white px-4 py-2 rounded hover:bg-slate-700"
              >
                Cancelar
              </button>
            </div>
          </form>
        )}
      </PanelLateral>

      {/* Aviso para el Administrador: solicitudes de acceso esperando su
          aprobación. El número no depende de la búsqueda ni de los filtros */}
      {esAdministrador && data && data.pendientesDeActivar > 0 && cuenta !== 'pendientes' && (
        <div className="bg-yellow-900/30 border border-yellow-700 rounded p-3 mb-4 max-w-3xl flex flex-wrap items-center justify-between gap-3">
          <p className="text-yellow-200 text-sm">
            Hay {data.pendientesDeActivar} cliente(s) con la cuenta pendiente de activar.
          </p>
          <button
            onClick={() => cambiarCuenta('pendientes')}
            className="bg-yellow-600 text-white px-3 py-1 rounded hover:bg-yellow-700 text-sm whitespace-nowrap"
          >
            Ver pendientes
          </button>
        </div>
      )}

      {/* Búsqueda y filtros */}
      <div className="flex flex-wrap items-end gap-3 mb-4">
        <div className="flex-1 min-w-[16rem] max-w-xl">
          <label className="text-slate-400 text-sm block mb-1">Buscar</label>
          <input
            type="search"
            placeholder="Nombre, documento, teléfono o correo"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            className="w-full p-2 rounded bg-slate-700 text-white"
          />
        </div>
        <div>
          <label className="text-slate-400 text-sm block mb-1">Cuenta de acceso</label>
          <select
            value={cuenta}
            onChange={(e) => cambiarCuenta(e.target.value)}
            className="p-2 rounded bg-slate-700 text-white"
          >
            <option value="">Todos</option>
            <option value="pendientes">Pendiente de activar</option>
            <option value="activas">Activa</option>
            <option value="sin">Sin cuenta</option>
          </select>
        </div>
        {hayFiltros && (
          <button
            onClick={limpiarBusqueda}
            className="bg-slate-700 text-slate-200 px-3 py-2 rounded hover:bg-slate-600 text-sm"
          >
            Limpiar
          </button>
        )}
      </div>

      {isLoading && <EsqueletoTabla />}
      {isError && <p className="text-red-400">{mensajeDeError(error, 'Error al cargar los clientes')}</p>}

      {data && (
        <>
          <p className="text-slate-400 text-sm mb-2">
            {data.total === 0
              ? 'Sin resultados'
              : `Mostrando ${desde}–${hasta} de ${data.total} cliente(s)`}
            {isFetching && <span className="ml-2 text-slate-400">Actualizando...</span>}
          </p>

          {data.total === 0 ? (
            // NUEVO: el estado vacío ofrece el siguiente paso. Si hay filtros,
            // lo útil es limpiarlos; si no, y el rol puede crear clientes,
            // agregar el primero
            <div className="bg-slate-800 rounded p-8 text-center max-w-xl">
              <p className="text-slate-300 mb-4">
                {hayFiltros
                  ? 'No se encontró ningún cliente con esos criterios.'
                  : 'Todavía no hay clientes registrados.'}
              </p>
              {hayFiltros ? (
                <button
                  onClick={limpiarBusqueda}
                  className="bg-slate-700 text-white px-4 py-2 rounded hover:bg-slate-600 text-sm"
                >
                  Limpiar búsqueda
                </button>
              ) : (
                puedeGestionarClientes && (
                  <button
                    onClick={() => setPanelNuevoAbierto(true)}
                    className="bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700 text-sm"
                  >
                    Agregar el primer cliente
                  </button>
                )
              )}
            </div>
          ) : (
            // El contenedor con overflow-x-auto hace que, si la tabla no cabe,
            // se desplace dentro de su propia caja y no empuje toda la página
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-white">
                <thead>
                  <tr className="border-b border-slate-700">
                    <th className="py-2">Foto</th>
                    <th className="py-2">Nombre</th>
                    <th className="py-2">Documento</th>
                    <th className="py-2">Teléfono</th>
                    <th className="py-2">Membresía</th>
                    <th className="py-2">Cuenta</th>
                    <th className="py-2">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {data.clientes.map((cliente) => (
                    <tr key={cliente.id} className="border-b border-slate-800">

                      <td className="py-2">
                        {/* La foto ya no se cambia desde la tabla (el "+" era
                          ambiguo): se cambia dentro del panel de edición */}
                        <Avatar nombre={cliente.nombre} fotoUrl={cliente.fotoUrl} />
                      </td>


                      <td className="py-2">
                        {/* El estado de la membresía ahora vive en su propia columna */}
                        {cliente.nombre}
                        {!cliente.autorizacionDatosEn && (
                          <span className="block text-xs text-yellow-500">Sin autorización de datos registrada</span>
                        )}
                      </td>
                      <td className="py-2">{cliente.documento}</td>
                      <td className="py-2">{cliente.telefono ?? '-'}</td>
                      <td className="py-2">
                        <InsigniaMembresia vencida={cliente.alertaMembresiaVencida} porVencer={cliente.alertaMembresia} />
                      </td>
                      <td className="py-2">
                        {!cliente.usuario ? (
                          <span className="text-slate-400 text-xs">Sin cuenta</span>
                        ) : cliente.usuario.activo ? (
                          <span className="bg-green-700 text-xs px-2 py-1 rounded">Activa</span>
                        ) : (
                          <span className="bg-yellow-700 text-xs px-2 py-1 rounded">Pendiente</span>
                        )}
                      </td>


                      <td className="py-2">
                        {/* El flex va en un div interior: poner "flex" directamente
                          en un <td> lo saca del layout de la tabla */}
                        <div className="flex items-center gap-2">
                          {/* Botón principal: Membresía si el rol la ve; si no
                            (Entrenador), Rutinas */}
                          {puedeVerMembresia ? (
                            <Link
                              to={`/clientes/${cliente.id}/membresia`}
                              className="bg-blue-600 text-white px-3 py-1 rounded hover:bg-blue-700 text-sm"
                            >
                              Membresía
                            </Link>
                          ) : (
                            <Link
                              to={`/clientes/${cliente.id}/rutinas`}
                              className="bg-blue-600 text-white px-3 py-1 rounded hover:bg-blue-700 text-sm"
                            >
                              Rutinas
                            </Link>
                          )}
                          {/* El resto de acciones, agrupadas */}
                          <MenuFila opciones={opcionesDeFila(cliente)} />
                        </div>
                      </td>

                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* NUEVO: vista de celular (menos de 768 px). Cada cliente es una
              tarjeta con los mismos datos y las mismas reglas de permisos que
              la fila de la tabla. md:hidden la oculta desde tableta, donde se
              ve la tabla. Va fuera del condicional de "sin resultados" y por
              eso se comprueba aquí que haya clientes */}
          {data.total > 0 && (
            <div className="md:hidden space-y-3">
              {data.clientes.map((cliente) => (
                <div key={cliente.id} className="bg-slate-800 rounded p-4">
                  {/* Foto y datos principales. min-w-0 deja que un nombre largo
                      se parta en varias líneas en vez de empujar la tarjeta */}
                  <div className="flex items-start gap-3">
                    <Avatar nombre={cliente.nombre} fotoUrl={cliente.fotoUrl} />
                    <div className="min-w-0 flex-1">
                      <p className="text-white font-bold wrap-break-word">{cliente.nombre}</p>
                      <p className="text-slate-400 text-sm">Doc. {cliente.documento}</p>
                      {cliente.telefono && <p className="text-slate-400 text-sm">{cliente.telefono}</p>}
                    </div>
                  </div>

                  {/* Estados. La insignia de membresía solo se dibuja si hay
                      algo que avisar (en la tabla se mostraba un guion; en una
                      tarjeta sobraría). La de cuenta usa los mismos colores
                      que la tabla */}
                  <div className="flex flex-wrap items-center gap-2 mt-3">
                    {(cliente.alertaMembresiaVencida || cliente.alertaMembresia) && (
                      <InsigniaMembresia
                        vencida={cliente.alertaMembresiaVencida}
                        porVencer={cliente.alertaMembresia}
                      />
                    )}
                    {!cliente.usuario ? (
                      <span className="text-slate-400 text-xs">Sin cuenta</span>
                    ) : cliente.usuario.activo ? (
                      <span className="bg-green-700 text-xs px-2 py-1 rounded">Cuenta activa</span>
                    ) : (
                      <span className="bg-yellow-700 text-xs px-2 py-1 rounded">Cuenta pendiente</span>
                    )}
                  </div>

                  {!cliente.autorizacionDatosEn && (
                    <p className="text-xs text-yellow-500 mt-2">Sin autorización de datos registrada</p>
                  )}

                  {/* Acciones: el botón principal a la izquierda (el mismo que
                      en la tabla) y "⋯ Más" a la derecha. ml-auto es
                      importante: el menú se despliega hacia la izquierda desde
                      el borde derecho del botón, así que debe estar pegado al
                      borde derecho o se saldría de la pantalla */}
                  <div className="flex items-center gap-2 mt-3">
                    {puedeVerMembresia ? (
                      <Link
                        to={`/clientes/${cliente.id}/membresia`}
                        className="objetivo-tactil bg-blue-600 text-white px-3 py-1 rounded hover:bg-blue-700 text-sm"
                      >
                        Membresía
                      </Link>
                    ) : (
                      <Link
                        to={`/clientes/${cliente.id}/rutinas`}
                        className="objetivo-tactil bg-blue-600 text-white px-3 py-1 rounded hover:bg-blue-700 text-sm"
                      >
                        Rutinas
                      </Link>
                    )}
                    <div className="ml-auto">
                      <MenuFila opciones={opcionesDeFila(cliente)} />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Pie de la lista, común a la tabla y a las tarjetas. "Por página"
              va aquí porque casi nadie lo toca; solo aparece si hay más de 10
              clientes (con menos no tiene efecto). Los controles de página
              solo si hay más de una página, y sin "Primera/Última", que sobran
              con pocas páginas */}
          {data.total > 10 && (
            <div className="flex flex-wrap items-center justify-between gap-3 mt-4">
              <div className="flex items-center gap-2">
                <label htmlFor="por-pagina" className="text-slate-400 text-sm">
                  Por página
                </label>
                <select
                  id="por-pagina"
                  value={porPagina}
                  onChange={(e) => cambiarPorPagina(Number(e.target.value))}
                  className="p-2 rounded bg-slate-700 text-white text-sm"
                >
                  <option value={10}>10</option>
                  <option value={20}>20</option>
                  <option value={50}>50</option>
                </select>
              </div>

              {data.totalPaginas > 1 && (
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setPagina(pagina - 1)}
                    disabled={pagina <= 1}
                    className="objetivo-tactil bg-slate-700 text-white px-3 py-1 rounded hover:bg-slate-600 text-sm disabled:opacity-40"
                  >
                    ‹ Anterior
                  </button>
                  <span className="text-slate-300 text-sm px-2">
                    Página {pagina} de {data.totalPaginas}
                  </span>
                  <button
                    onClick={() => setPagina(pagina + 1)}
                    disabled={pagina >= data.totalPaginas}
                    className="objetivo-tactil bg-slate-700 text-white px-3 py-1 rounded hover:bg-slate-600 text-sm disabled:opacity-40"
                  >
                    Siguiente ›
                  </button>
                </div>
              )}
            </div>
          )}


        </>
      )}
    </div>
  )
}

export default ClientesPage