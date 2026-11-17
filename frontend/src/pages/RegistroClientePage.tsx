import { useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../api'
import { POLITICA_VERSION } from '../config/politicaDatos'
import { mensajeDeError } from '../utils/errores'
import Campo from '../components/Campo'

interface FormRegistro {
  nombre: string
  documento: string
  email: string
  password: string
  confirmar: string
}

const formVacio: FormRegistro = { nombre: '', documento: '', email: '', password: '', confirmar: '' }

// Validación en el navegador antes de llamar al servidor, con las mismas
// reglas que el servidor (nombre de 2 a 100 caracteres, documento de hasta 30,
// correo válido y contraseña de 8 a 72). El servidor sigue validando; esto da
// el mensaje pegado al campo que falló. Devuelve { campo: mensaje }; si está
// vacío, todo está bien
function validarRegistro(f: FormRegistro): Record<string, string> {
  const errores: Record<string, string> = {}

  const nombre = f.nombre.trim()
  if (nombre.length < 2) errores.nombre = 'El nombre debe tener al menos 2 caracteres'
  else if (nombre.length > 100) errores.nombre = 'El nombre no puede superar los 100 caracteres'

  const documento = f.documento.trim()
  if (documento === '') errores.documento = 'El documento es obligatorio'
  else if (documento.length > 30) errores.documento = 'El documento es demasiado largo'

  if (!/^\S+@\S+\.\S+$/.test(f.email.trim())) errores.email = 'El correo no es válido'

  // La contraseña NO se recorta con trim: los espacios cuentan
  if (f.password.length < 8 || f.password.length > 72) {
    errores.password = 'La contraseña debe tener entre 8 y 72 caracteres'
  }
  if (f.confirmar !== f.password) errores.confirmar = 'Las contraseñas no coinciden'

  return errores
}

function RegistroClientePage() {
  const [form, setForm] = useState<FormRegistro>(formVacio)
  const [acepta, setAcepta] = useState(false)
  const [enviando, setEnviando] = useState(false)
  // Errores por campo y error general (el que explica el servidor)
  const [errores, setErrores] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [registrado, setRegistrado] = useState(false)

  // Actualiza un campo y borra su error: al corregirlo, el aviso rojo
  // desaparece sin esperar al siguiente envío
  const cambiar = (campo: keyof FormRegistro, valor: string) => {
    setForm((anterior) => ({ ...anterior, [campo]: valor }))
    setErrores((anteriores) => ({ ...anteriores, [campo]: '' }))
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    // Si ya hay un envío en curso, se ignora el segundo toque o Enter
    if (enviando) return
    setError('')

    const erroresNuevos = validarRegistro(form)
    setErrores(erroresNuevos)
    if (Object.keys(erroresNuevos).length > 0) return

    // El botón ya está desactivado sin la casilla, pero esto cubre un envío con Enter
    if (!acepta) {
      setError('Debes aceptar la política de tratamiento de datos personales')
      return
    }

    setEnviando(true)
    try {
      await api.post('/auth/registro-cliente', {
        nombre: form.nombre.trim(),
        documento: form.documento.trim(),
        email: form.email.trim(),
        password: form.password,
        aceptaTratamientoDatos: true,
        politicaVersion: POLITICA_VERSION,
      })
      setRegistrado(true)
    } catch (err: any) {
      if (!err.response) {
        setError('No se pudo conectar con el servidor. Inténtalo de nuevo en unos minutos.')
      } else {
        setError(mensajeDeError(err, 'No se pudo completar el registro'))
      }
    } finally {
      // finally se ejecuta con éxito o con error: el botón siempre se libera
      setEnviando(false)
    }
  }

  if (registrado) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
        <div className="bg-slate-800 p-6 sm:p-8 rounded-lg w-full max-w-sm text-center">
          <h1 className="text-2xl font-bold text-white mb-3">Solicitud enviada</h1>
          <p className="text-slate-300 text-sm mb-6">
            Tu cuenta quedará activa cuando el gimnasio apruebe tu solicitud. Después podrás iniciar sesión con tu correo
            y tu contraseña.
          </p>
          <Link to="/login" className="objetivo-tactil text-blue-400 hover:underline text-sm">
            Ir al inicio de sesión
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
      {/* noValidate: la validación la hace validarRegistro, con mensajes en español
          y pegados a cada campo (la burbuja nativa del navegador taparía los nuestros) */}
      <form
        onSubmit={handleSubmit}
        noValidate
        className="bg-slate-800 p-6 sm:p-8 rounded-lg w-full max-w-sm"
      >
        <h1 className="text-2xl font-bold text-white mb-6">Crear cuenta</h1>

        {/* autoComplete le dice al navegador qué es cada campo: "name" y "email"
            los rellena con los datos del teléfono, y "new-password" hace que el
            gestor de contraseñas proponga una clave nueva en vez de rellenar una
            antigua */}
        <div className="space-y-3">
          <Campo etiqueta="Nombre completo" obligatorio error={errores.nombre}>
            <input
              type="text"
              autoComplete="name"
              placeholder="Nombre y apellido"
              value={form.nombre}
              onChange={(e) => cambiar('nombre', e.target.value)}
              className="w-full p-2 rounded bg-slate-700 text-white"
            />
          </Campo>

          <Campo etiqueta="Documento de identidad" obligatorio error={errores.documento}>
            <input
              type="text"
              autoComplete="off"
              placeholder="Número de documento"
              value={form.documento}
              onChange={(e) => cambiar('documento', e.target.value)}
              className="w-full p-2 rounded bg-slate-700 text-white"
            />
          </Campo>

          <Campo etiqueta="Correo electrónico" obligatorio error={errores.email}>
            <input
              type="email"
              autoComplete="email"
              placeholder="correo@ejemplo.com"
              value={form.email}
              onChange={(e) => cambiar('email', e.target.value)}
              className="w-full p-2 rounded bg-slate-700 text-white"
            />
          </Campo>

          <Campo etiqueta="Contraseña" obligatorio error={errores.password}>
            <input
              type="password"
              autoComplete="new-password"
              placeholder="Mínimo 8 caracteres"
              value={form.password}
              onChange={(e) => cambiar('password', e.target.value)}
              className="w-full p-2 rounded bg-slate-700 text-white"
            />
          </Campo>

          <Campo etiqueta="Confirmar contraseña" obligatorio error={errores.confirmar}>
            <input
              type="password"
              autoComplete="new-password"
              placeholder="Repite la contraseña"
              value={form.confirmar}
              onChange={(e) => cambiar('confirmar', e.target.value)}
              className="w-full p-2 rounded bg-slate-700 text-white"
            />
          </Campo>
        </div>

        {/* El enlace se abre en otra pestaña para no perder lo escrito en el
            formulario. La casilla es más grande (w-5 h-5) y no se encoge (shrink-0):
            es más fácil de tocar con el dedo */}
        <label className="flex items-start gap-3 text-slate-300 text-sm mt-5 mb-4 py-1">
          <input
            type="checkbox"
            checked={acepta}
            onChange={(e) => setAcepta(e.target.checked)}
            className="mt-0.5 w-5 h-5 shrink-0"
          />
          <span>
            He leído y acepto la{' '}
            <a
              href="/politica-de-datos"
              target="_blank"
              rel="noopener noreferrer"
              className="text-blue-400 underline"
            >
              política de tratamiento de datos personales
            </a>
            , incluido el tratamiento de mis datos de salud y condición física.
          </span>
        </label>

        {/* El error general va justo encima del botón, donde mira quien acaba de
            pulsarlo; arriba del formulario quedaría fuera de la pantalla con el
            teclado abierto. role="alert": los lectores de pantalla lo anuncian */}
        {error && (
          <p role="alert" className="text-red-400 text-sm mb-4">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={!acepta || enviando}
          className="objetivo-tactil w-full bg-blue-600 text-white p-2 rounded hover:bg-blue-700 disabled:opacity-50"
        >
          {enviando ? 'Enviando...' : 'Registrarme'}
        </button>

        <p className="text-slate-400 text-sm text-center mt-4">
          ¿Ya tienes cuenta?{' '}
          <Link to="/login" className="text-blue-400 hover:underline">
            Inicia sesión
          </Link>
        </p>
      </form>
    </div>
  )
}

export default RegistroClientePage