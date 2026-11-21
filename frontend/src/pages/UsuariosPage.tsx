import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNotification } from '../context/NotificationContext'
import api from '../api'
import { mensajeDeError } from '../utils/errores'
import PanelLateral from '../components/PanelLateral'
import Avatar from '../components/Avatar'
import Campo from '../components/Campo'
import MenuFila, { type OpcionMenu } from '../components/MenuFila'

interface Rol {
  id: number
  nombre: string
}

// Un bloque del horario semanal de un entrenador, tal como lo devuelve el
// backend. Las horas son texto "HH:MM" de 24 horas
interface Horario {
  id: number
  diaSemana: string
  horaInicio: string
  horaFin: string
}

// Un usuario del personal tal como lo devuelve GET /usuarios. Los datos
// personales son opcionales en la base (los usuarios antiguos no los tienen),
// por eso pueden venir null. Las fechas llegan como texto ISO
// ("1990-05-20T00:00:00.000Z"). "horarios" solo tiene bloques si el usuario
// es Entrenador
interface Usuario {
  id: number
  nombre: string
  email: string
  activo: boolean
  rol: Rol
  documento: string | null
  telefono: string | null
  direccion: string | null
  fechaNacimiento: string | null
  fechaIngreso: string | null
  fotoUrl: string | null
  contactoEmergenciaNombre: string | null
  contactoEmergenciaTelefono: string | null
  especialidad: string | null
  horarios: Horario[]
}

// El formulario guarda TODO como texto (así trabajan los inputs). El backend
// convierte "" en "sin dato" y el texto de las fechas en fechas reales
interface FormUsuario {
  nombre: string
  email: string
  password: string
  rolId: string
  documento: string
  telefono: string
  direccion: string
  fechaNacimiento: string
  fechaIngreso: string
  contactoEmergenciaNombre: string
  contactoEmergenciaTelefono: string
  especialidad: string
}

const formVacio: FormUsuario = {
  nombre: '',
  email: '',
  password: '',
  rolId: '',
  documento: '',
  telefono: '',
  direccion: '',
  fechaNacimiento: '',
  fechaIngreso: '',
  contactoEmergenciaNombre: '',
  contactoEmergenciaTelefono: '',
  especialidad: '',
}

// Los días de la semana tal como los guarda la base (sin tildes) y cómo se
// muestran. El orden es el de la semana, que es el del selector
const DIAS_SEMANA = [
  { valor: 'LUNES', etiqueta: 'Lunes' },
  { valor: 'MARTES', etiqueta: 'Martes' },
  { valor: 'MIERCOLES', etiqueta: 'Miércoles' },
  { valor: 'JUEVES', etiqueta: 'Jueves' },
  { valor: 'VIERNES', etiqueta: 'Viernes' },
  { valor: 'SABADO', etiqueta: 'Sábado' },
  { valor: 'DOMINGO', etiqueta: 'Domingo' },
]

function etiquetaDia(valor: string): string {
  return DIAS_SEMANA.find((dia) => dia.valor === valor)?.etiqueta ?? valor
}

// Misma regla de teléfono que el backend: de 7 a 20 caracteres entre
// dígitos, espacios, paréntesis, + y -
const REGEX_TELEFONO = /^[\d\s()+-]{7,20}$/

// Fecha de HOY en formato AAAA-MM-DD según la hora LOCAL. El formato "en-CA"
// (inglés de Canadá) ya escribe las fechas así. No se usa toISOString porque
// da la fecha en UTC, y de noche en Colombia ya sería "mañana"
function hoyLocal(): string {
  return new Date().toLocaleDateString('en-CA')
}

// ¿El rol elegido en el formulario es Entrenador? El formulario guarda el id
// del rol (como texto), así que se busca su nombre en la lista de roles
function esRolEntrenador(roles: Rol[] | undefined, rolId: string): boolean {
  return roles?.find((rol) => String(rol.id) === rolId)?.nombre === 'Entrenador'
}

// Validación en el navegador antes de llamar al servidor (el servidor vuelve
// a validar con zod; esto solo da el mensaje pegado al campo que falló).
// Al CREAR, documento y teléfono son obligatorios; al EDITAR no, para poder
// corregir cualquier otra cosa en usuarios antiguos que aún no los tienen
function validarUsuario(f: FormUsuario, modo: 'crear' | 'editar'): Record<string, string> {
  const errores: Record<string, string> = {}

  if (f.nombre.trim().length < 2) errores.nombre = 'El nombre debe tener al menos 2 caracteres'
  if (!/^\S+@\S+\.\S+$/.test(f.email.trim())) errores.email = 'El email no parece válido'
  if (!f.rolId) errores.rolId = 'Selecciona un rol'

  // Contraseña: obligatoria al crear; al editar solo se valida si se escribió
  if (modo === 'crear' && !f.password) {
    errores.password = 'La contraseña es obligatoria'
  } else if (f.password && (f.password.length < 8 || f.password.length > 72)) {
    errores.password = 'La contraseña debe tener entre 8 y 72 caracteres'
  }

  if (modo === 'crear' && !f.documento.trim()) errores.documento = 'El documento es obligatorio'

  // Teléfono: obligatorio al crear; si se escribió, debe tener formato válido
  const telefono = f.telefono.trim()
  if (!telefono) {
    if (modo === 'crear') errores.telefono = 'El teléfono es obligatorio'
  } else if (!REGEX_TELEFONO.test(telefono)) {
    errores.telefono = 'El teléfono no es válido (usa solo números, espacios, + o -)'
  }

  const telefonoEmergencia = f.contactoEmergenciaTelefono.trim()
  if (telefonoEmergencia && !REGEX_TELEFONO.test(telefonoEmergencia)) {
    errores.contactoEmergenciaTelefono = 'El teléfono no es válido (usa solo números, espacios, + o -)'
  }

  // Al ser AAAA-MM-DD, comparar los textos equivale a comparar las fechas
  if (f.fechaNacimiento && f.fechaNacimiento > hoyLocal()) {
    errores.fechaNacimiento = 'La fecha de nacimiento no puede ser futura'
  }

  // Mismo límite que el servidor
  if (f.especialidad.trim().length > 100) {
    errores.especialidad = 'La especialidad no puede superar los 100 caracteres'
  }

  return errores
}

// Convierte un usuario de la lista en los valores del formulario de edición.
// substring(0, 10) se queda con "AAAA-MM-DD", lo que espera <input type="date">
function aFormulario(u: Usuario): FormUsuario {
  return {
    nombre: u.nombre,
    email: u.email,
    password: '',
    rolId: String(u.rol.id),
    documento: u.documento ?? '',
    telefono: u.telefono ?? '',
    direccion: u.direccion ?? '',
    fechaNacimiento: u.fechaNacimiento?.substring(0, 10) ?? '',
    fechaIngreso: u.fechaIngreso?.substring(0, 10) ?? '',
    contactoEmergenciaNombre: u.contactoEmergenciaNombre ?? '',
    contactoEmergenciaTelefono: u.contactoEmergenciaTelefono ?? '',
    especialidad: u.especialidad ?? '',
  }
}

// Insignia de estado de la cuenta (la usan la tabla y las tarjetas)
function InsigniaEstado({ activo }: { activo: boolean }) {
  return activo ? (
    <span className="bg-green-700 text-white text-xs px-2 py-1 rounded whitespace-nowrap">Activo</span>
  ) : (
    <span className="bg-slate-600 text-white text-xs px-2 py-1 rounded whitespace-nowrap">Desactivado</span>
  )
}

// Los campos del formulario, compartidos por "Nuevo usuario" y "Editar
// usuario" para no escribirlos dos veces. Devuelve solo los campos (un
// fragmento): se colocan directamente en la rejilla del formulario que los
// contiene. "onCambio" recibe solo lo que cambió, por ejemplo { telefono: "300" }
interface CamposUsuarioProps {
  modo: 'crear' | 'editar'
  valores: FormUsuario
  onCambio: (cambios: Partial<FormUsuario>) => void
  errores: Record<string, string>
  roles: Rol[] | undefined
}

function CamposUsuario({ modo, valores, onCambio, errores, roles }: CamposUsuarioProps) {
  const esCrear = modo === 'crear'
  // La especialidad solo se pide cuando el rol elegido es Entrenador
  const esEntrenador = esRolEntrenador(roles, valores.rolId)
  // Clases de todos los campos: ancho completo y min-w-0 para que un campo
  // (por ejemplo un select con texto largo) nunca ensanche el formulario
  const clase = 'w-full min-w-0 p-2 rounded bg-slate-700 text-white'

  return (
    <>
      <Campo etiqueta="Nombre" className="col-span-2" obligatorio error={errores.nombre}>
        <input
          type="text"
          placeholder="Nombre completo"
          value={valores.nombre}
          onChange={(e) => onCambio({ nombre: e.target.value })}
          className={clase}
        />
      </Campo>

      <Campo etiqueta="Email" className="col-span-2" obligatorio error={errores.email}>
        <input
          type="email"
          placeholder="correo@ejemplo.com"
          value={valores.email}
          onChange={(e) => onCambio({ email: e.target.value })}
          className={clase}
        />
      </Campo>

      {/* Contraseña. autoComplete="new-password" evita que el navegador rellene
          el campo con una contraseña guardada: al EDITAR, un relleno automático
          cambiaría en silencio la contraseña de la persona */}
      <Campo
        etiqueta={esCrear ? 'Contraseña' : 'Nueva contraseña'}
        obligatorio={esCrear}
        error={errores.password}
        className="col-span-2 sm:col-span-1"
      >
        <input
          type="password"
          autoComplete="new-password"
          placeholder={esCrear ? 'Mínimo 8 caracteres' : 'Vacío = no cambiarla'}
          value={valores.password}
          onChange={(e) => onCambio({ password: e.target.value })}
          className={clase}
        />
      </Campo>

      <Campo etiqueta="Rol" obligatorio error={errores.rolId} className="col-span-2 sm:col-span-1">
        <select value={valores.rolId} onChange={(e) => onCambio({ rolId: e.target.value })} className={clase}>
          <option value="">Selecciona un rol</option>
          {roles?.map((rol) => (
            <option key={rol.id} value={rol.id}>
              {rol.nombre}
            </option>
          ))}
        </select>
      </Campo>

      {/* Solo para entrenadores: se muestra en el directorio que ven los clientes */}
      {esEntrenador && (
        <Campo etiqueta="Especialidad" className="col-span-2" error={errores.especialidad}>
          <input
            type="text"
            maxLength={100}
            placeholder="Ej. Musculación, funcional (opcional)"
            value={valores.especialidad}
            onChange={(e) => onCambio({ especialidad: e.target.value })}
            className={clase}
          />
        </Campo>
      )}

      <h3 className="col-span-2 text-white font-bold text-sm border-t border-slate-600 pt-3 mt-1">
        Datos personales
      </h3>

      <Campo etiqueta="Documento" obligatorio={esCrear} error={errores.documento}>
        <input
          type="text"
          placeholder="Documento"
          value={valores.documento}
          onChange={(e) => onCambio({ documento: e.target.value })}
          className={clase}
        />
      </Campo>

      <Campo etiqueta="Teléfono" obligatorio={esCrear} error={errores.telefono}>
        <input
          type="text"
          inputMode="tel"
          placeholder="Celular"
          value={valores.telefono}
          onChange={(e) => onCambio({ telefono: e.target.value })}
          className={clase}
        />
      </Campo>

      <Campo etiqueta="Dirección" className="col-span-2">
        <input
          type="text"
          placeholder="Dirección de residencia"
          value={valores.direccion}
          onChange={(e) => onCambio({ direccion: e.target.value })}
          className={clase}
        />
      </Campo>

      {/* max: el calendario no deja elegir una fecha futura de nacimiento */}
      <Campo etiqueta="Fecha de nacimiento" error={errores.fechaNacimiento}>
        <input
          type="date"
          max={hoyLocal()}
          value={valores.fechaNacimiento}
          onChange={(e) => onCambio({ fechaNacimiento: e.target.value })}
          className={clase}
        />
      </Campo>

      <Campo etiqueta="Fecha de ingreso">
        <input
          type="date"
          value={valores.fechaIngreso}
          onChange={(e) => onCambio({ fechaIngreso: e.target.value })}
          className={clase}
        />
      </Campo>

      <h3 className="col-span-2 text-white font-bold text-sm border-t border-slate-600 pt-3 mt-1">
        Contacto de emergencia
      </h3>

      <Campo etiqueta="Nombre del contacto">
        <input
          type="text"
          placeholder="Nombre"
          value={valores.contactoEmergenciaNombre}
          onChange={(e) => onCambio({ contactoEmergenciaNombre: e.target.value })}
          className={clase}
        />
      </Campo>

      <Campo etiqueta="Teléfono del contacto" error={errores.contactoEmergenciaTelefono}>
        <input
          type="text"
          inputMode="tel"
          placeholder="Celular"
          value={valores.contactoEmergenciaTelefono}
          onChange={(e) => onCambio({ contactoEmergenciaTelefono: e.target.value })}
          className={clase}
        />
      </Campo>
    </>
  )
}

// Sección "Horario semanal" del panel de edición de un entrenador. A diferencia
// del resto del formulario, los horarios NO esperan al botón "Guardar cambios":
// cada bloque que se agrega o se quita se guarda al instante, con su propia
// petición al servidor. "horarios" llega ya de la lista de usuarios, así que se
// actualiza sola cuando esa lista se refresca
interface SeccionHorarioProps {
  usuarioId: number
  horarios: Horario[]
  // Se llama después de cada cambio, para refrescar las listas
  onCambio: () => void
}

function SeccionHorario({ usuarioId, horarios, onCambio }: SeccionHorarioProps) {
  const { notificar, confirmar } = useNotification()

  // Valores del bloque que se está armando, su error y la bandera de "agregando"
  const [dia, setDia] = useState('LUNES')
  const [horaInicio, setHoraInicio] = useState('')
  const [horaFin, setHoraFin] = useState('')
  const [errorHorario, setErrorHorario] = useState('')
  const [agregando, setAgregando] = useState(false)

  const agregar = async () => {
    // Si ya hay un envío en curso, se ignora el segundo toque
    if (agregando) return

    // Mismas comprobaciones que el servidor. Las horas llegan como "HH:MM" con
    // cero a la izquierda, así que comparar los textos equivale a comparar las horas
    if (!horaInicio || !horaFin) {
      setErrorHorario('Indica la hora de inicio y la de fin')
      return
    }
    if (horaFin <= horaInicio) {
      setErrorHorario('La hora de fin debe ser posterior a la de inicio')
      return
    }

    setErrorHorario('')
    setAgregando(true)
    try {
      await api.post(`/usuarios/${usuarioId}/horarios`, { diaSemana: dia, horaInicio, horaFin })
      setHoraInicio('')
      setHoraFin('')
      onCambio()
      notificar('Horario agregado', 'exito')
    } catch (err) {
      // El servidor avisa, por ejemplo, de un bloque que se cruza con otro del
      // mismo día. Se muestra aquí mismo, junto a los campos que hay que corregir
      setErrorHorario(mensajeDeError(err, 'No se pudo agregar el horario'))
    } finally {
      setAgregando(false)
    }
  }

  const quitar = async (horario: Horario) => {
    const confirmado = await confirmar(
      `¿Quitar el bloque del ${etiquetaDia(horario.diaSemana)} de ${horario.horaInicio} a ${horario.horaFin}?`,
      { variante: 'peligro', textoAceptar: 'Quitar' }
    )
    if (!confirmado) return

    try {
      await api.delete(`/usuarios/${usuarioId}/horarios/${horario.id}`)
      onCambio()
      notificar('Horario eliminado', 'exito')
    } catch (err) {
      notificar(mensajeDeError(err, 'Error al quitar el horario'), 'error')
    }
  }

  // Esta sección vive DENTRO del formulario de edición, y un Enter en un campo de
  // hora enviaría ese formulario (guardaría los cambios sin querer). Por eso, en
  // los campos de hora, Enter agrega el bloque en vez de enviar el formulario.
  // Por la misma razón TODOS los botones de aquí son type="button": un botón sin
  // tipo, dentro de un formulario, envía el formulario
  const alPulsarTecla = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      agregar()
    }
  }

  const clase = 'w-full min-w-0 p-2 rounded bg-slate-700 text-white'

  return (
    <div className="col-span-2 border-t border-slate-600 pt-3 mt-1">
      <h3 className="text-white font-bold text-sm">Horario semanal</h3>
      <p className="text-slate-400 text-xs mb-3">
        Los cambios de horario se guardan al instante, sin pulsar «Guardar cambios».
      </p>

      {horarios.length === 0 ? (
        <p className="text-slate-400 text-sm mb-3">Sin horario asignado todavía.</p>
      ) : (
        <ul className="space-y-1 mb-3">
          {horarios.map((horario) => (
            <li
              key={horario.id}
              className="flex flex-wrap items-center justify-between gap-2 bg-slate-900 px-3 py-2 rounded text-sm text-slate-300"
            >
              <span>
                <span className="font-bold text-white">{etiquetaDia(horario.diaSemana)}</span>: {horario.horaInicio} -{' '}
                {horario.horaFin}
              </span>
              <button
                type="button"
                onClick={() => quitar(horario)}
                className="objetivo-tactil bg-red-600 text-white px-3 py-1 rounded hover:bg-red-700 text-xs"
              >
                Quitar
              </button>
            </li>
          ))}
        </ul>
      )}

      {/* Nuevo bloque: el día ocupa toda la fila, y Inicio y Fin quedan lado a lado */}
      <div className="grid grid-cols-2 gap-2">
        <Campo etiqueta="Día" className="col-span-2">
          <select value={dia} onChange={(e) => setDia(e.target.value)} className={clase}>
            {DIAS_SEMANA.map((d) => (
              <option key={d.valor} value={d.valor}>
                {d.etiqueta}
              </option>
            ))}
          </select>
        </Campo>
        <Campo etiqueta="Hora de inicio">
          <input
            type="time"
            value={horaInicio}
            onChange={(e) => setHoraInicio(e.target.value)}
            onKeyDown={alPulsarTecla}
            className={clase}
          />
        </Campo>
        <Campo etiqueta="Hora de fin">
          <input
            type="time"
            value={horaFin}
            onChange={(e) => setHoraFin(e.target.value)}
            onKeyDown={alPulsarTecla}
            className={clase}
          />
        </Campo>

        {errorHorario && (
          <p role="alert" className="col-span-2 text-red-400 text-xs">
            {errorHorario}
          </p>
        )}

        <button
          type="button"
          onClick={agregar}
          disabled={agregando}
          className="objetivo-tactil col-span-2 bg-blue-600 text-white px-3 py-2 rounded hover:bg-blue-700 text-sm disabled:opacity-50"
        >
          {agregando ? 'Agregando…' : 'Agregar bloque'}
        </button>
      </div>
    </div>
  )
}

function UsuariosPage() {
  const { notificar, confirmar } = useNotification()
  const queryClient = useQueryClient()

  // Panel "Nuevo usuario": abierto o cerrado, y lo escrito en él
  const [panelNuevoAbierto, setPanelNuevoAbierto] = useState(false)
  const [formNuevo, setFormNuevo] = useState<FormUsuario>(formVacio)
  // Panel "Editar usuario": está abierto mientras haya un usuario en
  // "usuarioEditando"; sus valores viven aparte, en "formEdit"
  const [usuarioEditando, setUsuarioEditando] = useState<Usuario | null>(null)
  const [formEdit, setFormEdit] = useState<FormUsuario>(formVacio)
  // Errores por campo (solo hay un panel abierto a la vez, así que se
  // comparten) y bandera de "guardando" para evitar dobles envíos
  const [errores, setErrores] = useState<Record<string, string>>({})
  const [guardando, setGuardando] = useState(false)

  const { data: roles } = useQuery<Rol[]>({
    queryKey: ['roles'],
    queryFn: async () => {
      const response = await api.get('/roles')
      return response.data
    },
  })

  const { data: usuarios, isLoading, isError } = useQuery<Usuario[]>({
    queryKey: ['usuarios'],
    queryFn: async () => {
      const response = await api.get('/usuarios')
      return response.data
    },
  })

  // Roles que se pueden asignar al personal. El rol Cliente queda fuera de los
  // dos formularios: las cuentas de cliente se crean desde la pantalla de Clientes
  const rolesDePersonal = roles?.filter((rol) => rol.nombre !== 'Cliente')

  // Cualquier cambio en un usuario puede cambiar lo que ve el directorio de
  // entrenadores (nombre, especialidad, foto, horarios, si está activo...), así
  // que se refrescan las dos listas juntas
  const refrescarListas = () => {
    queryClient.invalidateQueries({ queryKey: ['usuarios'] })
    queryClient.invalidateQueries({ queryKey: ['entrenadores'] })
  }

  // ===== Crear =====
  const abrirNuevo = () => {
    setErrores({})
    setPanelNuevoAbierto(true)
  }

  // "Cancelar" descarta lo escrito; la X y Escape solo cierran y conservan el
  // borrador, por si fue un cierre accidental
  const cancelarNuevo = () => {
    setFormNuevo(formVacio)
    setErrores({})
    setPanelNuevoAbierto(false)
  }

  const handleCrear = async (e: React.FormEvent) => {
    e.preventDefault()
    // Si ya hay un envío en curso, se ignora el segundo clic o Enter
    if (guardando) return

    const erroresNuevos = validarUsuario(formNuevo, 'crear')
    setErrores(erroresNuevos)
    if (Object.keys(erroresNuevos).length > 0) return

    setGuardando(true)
    try {
      // La especialidad solo se envía si el rol elegido es Entrenador: si se
      // escribió y luego se cambió el rol, el campo queda oculto pero no se guarda
      await api.post('/usuarios', {
        ...formNuevo,
        especialidad: esRolEntrenador(rolesDePersonal, formNuevo.rolId) ? formNuevo.especialidad : '',
      })
      setFormNuevo(formVacio)
      setPanelNuevoAbierto(false)
      refrescarListas()
      // La foto y el horario no se pueden agregar al crear (aún no existe el
      // usuario): se agregan desde Editar
      notificar('Usuario creado. Puedes agregarle la foto y el horario desde Editar.', 'exito')
    } catch (err) {
      notificar(mensajeDeError(err, 'Error al crear el usuario'), 'error')
    } finally {
      // finally se ejecuta con éxito o con error: el botón siempre se libera
      setGuardando(false)
    }
  }

  // ===== Editar =====
  const abrirEdicion = (usuario: Usuario) => {
    setErrores({})
    setUsuarioEditando(usuario)
    setFormEdit(aFormulario(usuario))
  }

  const handleActualizar = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!usuarioEditando || guardando) return

    const erroresNuevos = validarUsuario(formEdit, 'editar')
    setErrores(erroresNuevos)
    if (Object.keys(erroresNuevos).length > 0) return

    setGuardando(true)
    try {
      // La contraseña solo se envía si se escribió una nueva
      await api.put(`/usuarios/${usuarioEditando.id}`, {
        ...formEdit,
        password: formEdit.password || undefined,
      })
      setUsuarioEditando(null)
      refrescarListas()
      notificar('Usuario actualizado correctamente', 'exito')
    } catch (err) {
      notificar(mensajeDeError(err, 'Error al actualizar el usuario'), 'error')
    } finally {
      setGuardando(false)
    }
  }

  // Sube la foto en cuanto se elige la imagen (igual que en Clientes)
  const handleSeleccionarFoto = async (e: React.ChangeEvent<HTMLInputElement>, usuarioId: number) => {
    const archivo = e.target.files ? e.target.files[0] : null
    if (!archivo) return

    const formData = new FormData()
    formData.append('foto', archivo)

    try {
      await api.put(`/usuarios/${usuarioId}/foto`, formData)
      refrescarListas()
      notificar('Foto actualizada', 'exito')
    } catch (err) {
      notificar(mensajeDeError(err, 'Error al subir la foto'), 'error')
    } finally {
      // Vaciar el input permite volver a elegir el mismo archivo
      e.target.value = ''
    }
  }

  // ===== Desactivar / reactivar =====
  // Desactivar no borra nada: la persona pierde el acceso al instante, pero
  // sus pagos, gastos y cierres se conservan
  const handleCambiarEstado = async (usuario: Usuario) => {
    const desactivar = usuario.activo
    const confirmado = await confirmar(
      desactivar
        ? `¿Desactivar el acceso de ${usuario.nombre}? No podrá iniciar sesión, pero sus registros se conservan.`
        : `¿Reactivar el acceso de ${usuario.nombre}?`,
      {
        variante: desactivar ? 'peligro' : 'normal',
        textoAceptar: desactivar ? 'Desactivar' : 'Reactivar',
      }
    )
    if (!confirmado) return

    try {
      await api.put(`/usuarios/${usuario.id}/estado`, { activo: !usuario.activo })
      refrescarListas()
      notificar(desactivar ? 'Cuenta desactivada' : 'Cuenta reactivada', 'exito')
    } catch (err) {
      // Por ejemplo: "No puedes desactivar tu propia cuenta"
      notificar(mensajeDeError(err, 'Error al cambiar el estado de la cuenta'), 'error')
    }
  }

  // ===== Eliminar =====
  const handleEliminar = async (usuario: Usuario) => {
    const confirmado = await confirmar(`¿Eliminar a ${usuario.nombre} del sistema?`, {
      variante: 'peligro',
      textoAceptar: 'Eliminar',
    })
    if (!confirmado) return

    try {
      await api.delete(`/usuarios/${usuario.id}`)
      refrescarListas()
      notificar('Usuario eliminado', 'exito')
    } catch (err) {
      // El backend explica el motivo: por ejemplo, que el usuario ya tiene pagos
      // o cierres asociados (en ese caso la salida es desactivarlo)
      notificar(mensajeDeError(err, 'Error al eliminar el usuario'), 'error')
    }
  }

  // Opciones del menú "⋯ Más" de cada usuario. Editar es el botón visible;
  // aquí van las acciones secundarias, con Eliminar al final y en rojo
  const opcionesDe = (usuario: Usuario): OpcionMenu[] => [
    {
      etiqueta: usuario.activo ? 'Desactivar acceso' : 'Reactivar acceso',
      onClick: () => handleCambiarEstado(usuario),
    },
    { etiqueta: 'Eliminar usuario', onClick: () => handleEliminar(usuario), peligro: true },
  ]

  return (
    <div>
      {/* Título a la izquierda y botón de alta a la derecha */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <h1 className="text-3xl font-bold text-white">Usuarios del sistema</h1>
        <button onClick={abrirNuevo} className="bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700">
          + Nuevo usuario
        </button>
      </div>

      {/* ===== Panel: NUEVO USUARIO ===== */}
      <PanelLateral abierto={panelNuevoAbierto} titulo="Nuevo usuario del personal" onCerrar={() => setPanelNuevoAbierto(false)}>
        <form onSubmit={handleCrear} noValidate className="grid grid-cols-2 gap-3">
          <CamposUsuario
            modo="crear"
            valores={formNuevo}
            onCambio={(cambios) => setFormNuevo((anterior) => ({ ...anterior, ...cambios }))}
            errores={errores}
            roles={rolesDePersonal}
          />

          <div className="col-span-2 flex gap-2 mt-2">
            <button
              type="submit"
              disabled={guardando}
              className="bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700 disabled:opacity-50"
            >
              {guardando ? 'Guardando…' : 'Crear usuario'}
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

      {/* ===== Panel: EDITAR USUARIO =====
          Abierto mientras haya un usuario en "usuarioEditando". El
          "usuarioEditando &&" de dentro es necesario porque TypeScript no sabe
          que el panel cerrado no dibuja su contenido */}
      <PanelLateral abierto={usuarioEditando !== null} titulo="Editar usuario" onCerrar={() => setUsuarioEditando(null)}>
        {usuarioEditando && (
          <form onSubmit={handleActualizar} noValidate className="grid grid-cols-2 gap-3">
            {/* Foto y botón para cambiarla. "usuarioEditando" es una copia
                tomada al abrir el panel, así que su fotoUrl no se actualiza al
                subir una foto nueva; por eso la foto mostrada se toma de la
                lista, que sí se refresca tras subirla */}
            <div className="col-span-2 flex items-center gap-3">
              <Avatar
                nombre={usuarioEditando.nombre}
                fotoUrl={usuarios?.find((u) => u.id === usuarioEditando.id)?.fotoUrl ?? usuarioEditando.fotoUrl}
                tamano="grande"
              />
              <div>
                <label
                  htmlFor="foto-usuario"
                  className="bg-slate-600 text-white px-3 py-2 rounded hover:bg-slate-700 text-sm cursor-pointer inline-block"
                >
                  Cambiar foto
                </label>
                <input
                  id="foto-usuario"
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handleSeleccionarFoto(e, usuarioEditando.id)}
                />
                <p className="text-slate-400 text-xs mt-1">Se guarda al elegir la imagen.</p>
              </div>
            </div>

            <CamposUsuario
              modo="editar"
              valores={formEdit}
              onCambio={(cambios) => setFormEdit((anterior) => ({ ...anterior, ...cambios }))}
              errores={errores}
              roles={rolesDePersonal}
            />

            {/* Horario: depende del rol GUARDADO, porque el servidor solo acepta
                horarios para usuarios que ya son Entrenador. Si en el formulario se
                eligió Entrenador pero el cambio aún no se guarda, se avisa. Igual
                que con la foto, los horarios se toman de la lista (que sí se
                refresca) y no de la copia que se tomó al abrir el panel */}
            {usuarioEditando.rol.nombre === 'Entrenador' ? (
              <SeccionHorario
                usuarioId={usuarioEditando.id}
                horarios={usuarios?.find((u) => u.id === usuarioEditando.id)?.horarios ?? usuarioEditando.horarios ?? []}
                onCambio={refrescarListas}
              />
            ) : (
              esRolEntrenador(rolesDePersonal, formEdit.rolId) && (
                <p className="col-span-2 text-slate-400 text-xs">
                  Guarda los cambios para poder asignarle un horario como entrenador.
                </p>
              )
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
                onClick={() => setUsuarioEditando(null)}
                className="bg-slate-600 text-white px-4 py-2 rounded hover:bg-slate-700"
              >
                Cancelar
              </button>
            </div>
          </form>
        )}
      </PanelLateral>

      {isLoading && <p className="text-white">Cargando...</p>}
      {isError && <p className="text-red-400">Error al cargar los usuarios</p>}

      {usuarios && usuarios.length === 0 && (
        <div className="bg-slate-800 rounded p-8 text-center max-w-xl">
          <p className="text-slate-300 mb-4">Todavía no hay usuarios del personal.</p>
          <button onClick={abrirNuevo} className="bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700 text-sm">
            Crear el primer usuario
          </button>
        </div>
      )}

      {usuarios && usuarios.length > 0 && (
        <>
          {/* ===== Tabla: solo desde 768 px. En celular se ven las tarjetas =====
              Aquí NO se usa overflow-x-auto: un contenedor con scroll recortaría
              el menú "⋯ Más" cuando la tabla tiene pocas filas. Son pocas
              columnas, y el texto largo se parte en líneas */}
          <div className="hidden md:block">
            <table className="w-full text-left text-white">
              <thead>
                <tr className="border-b border-slate-700">
                  <th className="py-2">Usuario</th>
                  <th className="py-2">Rol</th>
                  <th className="py-2">Documento</th>
                  <th className="py-2">Teléfono</th>
                  <th className="py-2">Estado</th>
                  <th className="py-2">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {usuarios.map((usuario) => (
                  <tr key={usuario.id} className="border-b border-slate-800">
                    <td className="py-2 pr-4">
                      <div className="flex items-center gap-3">
                        <Avatar nombre={usuario.nombre} fotoUrl={usuario.fotoUrl} />
                        <div className="min-w-0">
                          <p>{usuario.nombre}</p>
                          <p className="text-slate-400 text-xs break-all">{usuario.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-2 pr-4">
                      {usuario.rol.nombre}
                      {/* La especialidad solo existe para los entrenadores */}
                      {usuario.especialidad && (
                        <span className="block text-slate-400 text-xs">{usuario.especialidad}</span>
                      )}
                    </td>
                    <td className="py-2 pr-4">{usuario.documento ?? '-'}</td>
                    <td className="py-2 pr-4">{usuario.telefono ?? '-'}</td>
                    <td className="py-2 pr-4">
                      <InsigniaEstado activo={usuario.activo} />
                    </td>
                    <td className="py-2">
                      {/* El flex va en un div interior: poner "flex" directamente
                          en un <td> lo saca del layout de la tabla */}
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => abrirEdicion(usuario)}
                          className="objetivo-tactil bg-blue-600 text-white px-3 py-1 rounded hover:bg-blue-700 text-sm"
                        >
                          Editar
                        </button>
                        <MenuFila opciones={opcionesDe(usuario)} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* ===== Vista de celular (menos de 768 px) =====
              Una tarjeta por usuario, con los mismos datos y acciones que la fila */}
          <div className="md:hidden space-y-3">
            {usuarios.map((usuario) => (
              <div key={usuario.id} className="bg-slate-800 rounded p-4 text-white text-sm">
                {/* Foto y datos principales. min-w-0 deja que un nombre largo se
                    parta; break-all parte un email largo, que no tiene espacios */}
                <div className="flex items-start gap-3">
                  <Avatar nombre={usuario.nombre} fotoUrl={usuario.fotoUrl} />
                  <div className="min-w-0 flex-1">
                    <p className="font-bold wrap-break-word">{usuario.nombre}</p>
                    <p className="text-slate-400 text-xs break-all">{usuario.email}</p>
                  </div>
                  <InsigniaEstado activo={usuario.activo} />
                </div>

                <p className="text-slate-300 mt-2">
                  Rol: {usuario.rol.nombre}
                  {usuario.especialidad ? ` · ${usuario.especialidad}` : ''}
                </p>
                {usuario.documento && <p className="text-slate-400 text-xs mt-1">Documento: {usuario.documento}</p>}
                {usuario.telefono && <p className="text-slate-400 text-xs mt-1">Teléfono: {usuario.telefono}</p>}

                {/* Editar a la izquierda y "⋯ Más" pegado al borde derecho: el
                    menú se despliega hacia la izquierda desde ese borde */}
                <div className="flex items-center gap-2 mt-3">
                  <button
                    onClick={() => abrirEdicion(usuario)}
                    className="objetivo-tactil bg-blue-600 text-white px-3 py-1 rounded hover:bg-blue-700 text-sm"
                  >
                    Editar
                  </button>
                  <div className="ml-auto">
                    <MenuFila opciones={opcionesDe(usuario)} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

export default UsuariosPage