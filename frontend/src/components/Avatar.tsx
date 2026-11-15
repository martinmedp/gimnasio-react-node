import { API_URL } from '../api'

// Avatar de una persona. Con foto la muestra; sin foto dibuja un círculo con
// las iniciales (primeras letras de las dos primeras palabras del nombre).
// "tamano" permite usarlo pequeño en listas y grande en los paneles de edición
interface AvatarProps {
  nombre: string
  fotoUrl: string | null
  tamano?: 'normal' | 'grande'
}

function Avatar({ nombre, fotoUrl, tamano = 'normal' }: AvatarProps) {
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

export default Avatar