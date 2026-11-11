import { useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../api'
import { POLITICA_VERSION } from '../config/politicaDatos'
import { mensajeDeError } from '../utils/errores'

function RegistroClientePage() {
  const [nombre, setNombre] = useState('')
  const [documento, setDocumento] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmar, setConfirmar] = useState('')
  const [acepta, setAcepta] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')
  const [registrado, setRegistrado] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')

    if (password.length < 8) {
      setError('La contraseña debe tener al menos 8 caracteres')
      return
    }
    if (password !== confirmar) {
      setError('Las contraseñas no coinciden')
      return
    }
    if (!acepta) {
      setError('Debes aceptar la política de tratamiento de datos personales')
      return
    }

    setEnviando(true)
    try {
      await api.post('/auth/registro-cliente', {
        nombre,
        documento,
        email,
        password,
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
      setEnviando(false)
    }
  }

  if (registrado) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
        <div className="bg-slate-800 p-8 rounded-lg w-full max-w-sm text-center">
          <h1 className="text-2xl font-bold text-white mb-3">Solicitud enviada</h1>
          <p className="text-slate-300 text-sm mb-6">
            Tu cuenta quedará activa cuando el gimnasio apruebe tu solicitud. Después podrás iniciar sesión con tu correo
            y tu contraseña.
          </p>
          <Link to="/login" className="text-blue-400 hover:underline text-sm">
            Ir al inicio de sesión
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
      <form onSubmit={handleSubmit} className="bg-slate-800 p-8 rounded-lg w-full max-w-sm">
        <h1 className="text-2xl font-bold text-white mb-6">Crear cuenta</h1>

        {error && <p className="text-red-400 text-sm mb-4">{error}</p>}

        <input
          type="text"
          placeholder="Nombre completo"
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          className="w-full p-2 mb-3 rounded bg-slate-700 text-white"
        />
        <input
          type="text"
          placeholder="Documento de identidad"
          value={documento}
          onChange={(e) => setDocumento(e.target.value)}
          className="w-full p-2 mb-3 rounded bg-slate-700 text-white"
        />
        <input
          type="email"
          placeholder="Correo electrónico"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="w-full p-2 mb-3 rounded bg-slate-700 text-white"
        />
        <input
          type="password"
          placeholder="Contraseña (mínimo 8 caracteres)"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="w-full p-2 mb-3 rounded bg-slate-700 text-white"
        />
        <input
          type="password"
          placeholder="Confirmar contraseña"
          value={confirmar}
          onChange={(e) => setConfirmar(e.target.value)}
          className="w-full p-2 mb-4 rounded bg-slate-700 text-white"
        />

        {/* El enlace se abre en otra pestaña para no perder lo escrito en el formulario */}
        <label className="flex items-start gap-2 text-slate-300 text-sm mb-4">
          <input type="checkbox" checked={acepta} onChange={(e) => setAcepta(e.target.checked)} className="mt-1" />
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

        <button
          type="submit"
          disabled={!acepta || enviando}
          className="w-full bg-blue-600 text-white p-2 rounded hover:bg-blue-700 disabled:opacity-50"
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