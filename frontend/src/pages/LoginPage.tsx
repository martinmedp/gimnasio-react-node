import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import api from '../api'
import { useAuth } from '../context/AuthContext'
import Campo from '../components/Campo'

function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  // Evita enviar dos veces el formulario (doble toque o Enter repetido)
  const [enviando, setEnviando] = useState(false)

  // Si llegamos aquí porque la sesión expiró (lo marca api.ts), mostramos
  // un aviso. Se lee en el valor inicial del estado (sin efectos
  // secundarios) y la marca se borra aparte, en el efecto de abajo
  const [aviso] = useState(() =>
    sessionStorage.getItem('sesionExpirada') === '1'
      ? 'Tu sesión expiró. Inicia sesión de nuevo para continuar.'
      : ''
  )

  useEffect(() => {
    sessionStorage.removeItem('sesionExpirada')
  }, [])

  const { login } = useAuth()
  const navigate = useNavigate()

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (enviando) return
    setError('')
    setEnviando(true)

    try {
      const response = await api.post('/auth/login', { email, password })
      login(response.data.token, response.data.usuario)
      navigate('/')
    } catch (err: any) {
      // Sin respuesta del servidor (apagado, dirección equivocada o
      // bloqueado por CORS) el problema no son las credenciales
      if (!err.response) {
        setError('No se pudo conectar con el servidor. Revisa que el backend esté en marcha y la dirección sea correcta.')
        return
      }

      // Si el backend explicó el motivo, se muestra tal cual. "Credenciales
      // inválidas" solo corresponde a un 401; cualquier otro código indica
      // otro problema, y mostrarlo ayuda a encontrarlo
      const estado = err.response.status
      setError(
        err.response.data?.error ||
        (estado === 401 ? 'Credenciales inválidas' : `Error inesperado del servidor (código ${estado})`)
      )
    } finally {
      // finally se ejecuta con éxito o con error: el botón siempre se libera
      setEnviando(false)
    }
  }

  return (
    // p-4: margen alrededor del formulario en pantallas estrechas
    <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
      {/* w-full max-w-sm: ocupa todo el ancho disponible hasta un máximo de
          384 px (antes era un ancho fijo de 320 px) */}
      <form onSubmit={handleSubmit} className="bg-slate-800 p-6 sm:p-8 rounded-lg w-full max-w-sm">
        <h1 className="text-2xl font-bold text-white mb-6">Iniciar sesión</h1>

        {aviso && <p className="text-yellow-300 text-sm mb-4">{aviso}</p>}
        {/* role="alert": los lectores de pantalla anuncian el error al aparecer */}
        {error && (
          <p role="alert" className="text-red-400 mb-4">
            {error}
          </p>
        )}

        <div className="space-y-4">
          {/* autoComplete le dice al navegador qué es cada campo, para que el
              gestor de contraseñas del teléfono lo rellene bien */}
          <Campo etiqueta="Email">
            <input
              type="email"
              autoComplete="email"
              placeholder="correo@ejemplo.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full p-2 rounded bg-slate-700 text-white"
            />
          </Campo>

          <Campo etiqueta="Contraseña">
            <input
              type="password"
              autoComplete="current-password"
              placeholder="Tu contraseña"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full p-2 rounded bg-slate-700 text-white"
            />
          </Campo>
        </div>

        <button
          type="submit"
          disabled={enviando}
          className="objetivo-tactil w-full mt-6 bg-blue-600 text-white p-2 rounded hover:bg-blue-700 disabled:opacity-50"
        >
          {enviando ? 'Entrando…' : 'Entrar'}
        </button>

        <p className="text-slate-400 text-sm text-center mt-4">
          ¿Eres nuevo?{' '}
          <Link to="/registro" className="text-blue-400 hover:underline">
            Crea tu cuenta aquí
          </Link>
        </p>
      </form>
    </div>
  )
}

export default LoginPage