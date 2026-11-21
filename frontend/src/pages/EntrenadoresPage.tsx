import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import api from '../api'
import { mensajeDeError } from '../utils/errores'
import Avatar from '../components/Avatar'

// Un bloque del horario semanal, tal como lo devuelve GET /entrenadores.
// Las horas son texto "HH:MM" de 24 horas
interface Horario {
  id: number
  diaSemana: string
  horaInicio: string
  horaFin: string
}

// Un entrenador del directorio. Ahora los entrenadores son usuarios con rol
// Entrenador, pero el servidor SOLO envía estos campos públicos: nombre,
// especialidad, foto y horarios. Ni el correo, ni el teléfono, ni el documento,
// ni ningún otro dato personal llegan a esta pantalla (que ven todos los roles,
// incluido el Cliente)
interface Entrenador {
  id: number
  nombre: string
  especialidad: string | null
  fotoUrl: string | null
  horarios: Horario[]
}

// Los días tal como los guarda la base (sin tildes) y cómo se muestran. El
// orden es el de la semana, empezando en lunes
const DIAS_SEMANA = [
  { valor: 'LUNES', etiqueta: 'Lunes' },
  { valor: 'MARTES', etiqueta: 'Martes' },
  { valor: 'MIERCOLES', etiqueta: 'Miércoles' },
  { valor: 'JUEVES', etiqueta: 'Jueves' },
  { valor: 'VIERNES', etiqueta: 'Viernes' },
  { valor: 'SABADO', etiqueta: 'Sábado' },
  { valor: 'DOMINGO', etiqueta: 'Domingo' },
]

// Agrupa los bloques por día, en el orden de la semana, y deja fuera los días
// sin bloques. Dentro de cada día los ordena por hora de inicio. Se ordena aquí
// y no se confía en el orden que llega del servidor: es poco trabajo y evita
// que un cambio allá desordene la pantalla. Como las horas son "HH:MM" con cero
// a la izquierda, comparar los textos equivale a comparar las horas
function agruparPorDia(horarios: Horario[]) {
  return DIAS_SEMANA.map((dia) => ({
    dia,
    bloques: horarios
      .filter((horario) => horario.diaSemana === dia.valor)
      .sort((a, b) => a.horaInicio.localeCompare(b.horaInicio)),
  })).filter((grupo) => grupo.bloques.length > 0)
}

// El día de hoy, en el mismo formato que la base. getDay() cuenta desde el
// domingo (0), y la lista empieza en lunes: (getDay() + 6) % 7 lo traduce
function diaDeHoy(): string {
  return DIAS_SEMANA[(new Date().getDay() + 6) % 7].valor
}

function EntrenadoresPage() {
  const { usuario } = useAuth()
  const esAdministrador = usuario?.rol === 'Administrador'

  // La clave ['entrenadores'] es la misma que invalida UsuariosPage cada vez
  // que algo cambia allí (foto, especialidad, horarios, activar...), así que
  // este directorio se actualiza solo
  const { data: entrenadores, isLoading, isError, error } = useQuery<Entrenador[]>({
    queryKey: ['entrenadores'],
    queryFn: async () => {
      const response = await api.get('/entrenadores')
      return response.data
    },
  })

  const hoy = diaDeHoy()

  return (
    <div>
      {/* Título y, solo para el Administrador, el acceso a donde se gestionan
          las personas. Los demás roles consultan y nada más */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
        <h1 className="text-3xl font-bold text-white">Entrenadores</h1>
        {esAdministrador && (
          <Link
            to="/usuarios"
            className="objetivo-tactil bg-slate-600 text-white px-4 py-2 rounded hover:bg-slate-700 text-sm"
          >
            Gestionar en Usuarios
          </Link>
        )}
      </div>
      <p className="text-slate-400 text-sm mb-6 max-w-3xl">
        Disponibilidad semanal del equipo de entrenadores.
        {esAdministrador &&
          ' Los entrenadores son usuarios con rol Entrenador: se crean, se editan y se les asigna el horario desde Usuarios. Aquí solo aparecen las cuentas activas.'}
      </p>

      {isLoading && <p className="text-white">Cargando...</p>}
      {isError && <p className="text-red-400">{mensajeDeError(error, 'Error al cargar los entrenadores')}</p>}

      {/* Estado vacío: al Administrador se le dice cómo agregar uno */}
      {entrenadores && entrenadores.length === 0 && (
        <div className="bg-slate-800 rounded p-8 text-center max-w-xl">
          <p className="text-slate-300">
            {esAdministrador
              ? 'Todavía no hay entrenadores activos. Crea un usuario con rol Entrenador desde Usuarios y asígnale su horario.'
              : 'Todavía no hay entrenadores registrados.'}
          </p>
        </div>
      )}

      {/* Una columna en celular y tableta, dos desde 1024 px (lg). minmax(0,1fr)
          impide que el contenido de una tarjeta ensanche la columna */}
      <div className="grid grid-cols-[minmax(0,1fr)] lg:grid-cols-2 gap-4">
        {entrenadores?.map((entrenador) => {
          const dias = agruparPorDia(entrenador.horarios)

          return (
            <div key={entrenador.id} className="bg-slate-800 rounded p-4">
              {/* Foto (o iniciales) a la izquierda; nombre y especialidad a la
                  derecha. min-w-0 deja que un nombre largo se parta en líneas */}
              <div className="flex items-center gap-3 mb-3">
                <Avatar nombre={entrenador.nombre} fotoUrl={entrenador.fotoUrl} tamano="grande" />
                <div className="min-w-0">
                  <p className="text-white font-bold text-lg wrap-break-word">{entrenador.nombre}</p>
                  {entrenador.especialidad && <p className="text-slate-400 text-sm">{entrenador.especialidad}</p>}
                </div>
              </div>

              {dias.length === 0 ? (
                <p className="text-slate-400 text-sm">Sin horario asignado todavía.</p>
              ) : (
                <ul className="text-sm text-slate-300 space-y-1">
                  {dias.map(({ dia, bloques }) => (
                    <li
                      key={dia.valor}
                      className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 bg-slate-900 px-3 py-2 rounded"
                    >
                      <span>
                        <span className="font-bold text-white">{dia.etiqueta}</span>
                        {/* Marca el día de hoy, para ver de un vistazo quién está disponible */}
                        {dia.valor === hoy && (
                          <span className="ml-2 bg-blue-600 text-white text-xs px-2 py-0.5 rounded">Hoy</span>
                        )}
                      </span>
                      {/* Los bloques del día, en una línea: "05:00 - 13:00, 14:00 - 18:00" */}
                      <span>{bloques.map((bloque) => `${bloque.horaInicio} - ${bloque.horaFin}`).join(', ')}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

export default EntrenadoresPage