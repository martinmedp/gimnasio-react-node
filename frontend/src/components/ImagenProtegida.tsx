import { useEffect, useState } from 'react'
import type { ImgHTMLAttributes, ReactNode } from 'react'
import api from '../api'

// Caché en memoria: "token|ruta" -> promesa de la dirección local (blob:) de la
// imagen. Guarda la PROMESA, no el resultado: si una pantalla pide la misma foto
// varias veces a la vez (por ejemplo, el mismo cliente en varias filas), solo se
// hace una petición. La clave incluye el token de sesión: al cerrar sesión y
// entrar otra persona, el token cambia y no se reutiliza nada de la anterior
const cache = new Map<string, Promise<string>>()

function cargarImagen(ruta: string): Promise<string> {
  const clave = `${localStorage.getItem('token') ?? ''}|${ruta}`
  const guardada = cache.get(clave)
  if (guardada) return guardada

  // "api" ya agrega el encabezado Authorization con el token. Se pide la
  // imagen como "blob" (datos binarios) y se convierte en una dirección local
  // que sí se puede poner en un <img>
  const nueva = api.get<Blob>(ruta, { responseType: 'blob' }).then((respuesta) => URL.createObjectURL(respuesta.data))

  // Si falla (sin permiso, archivo borrado...), se quita de la caché para que
  // el próximo intento vuelva a pedirla en vez de repetir el fallo
  nueva.catch(() => cache.delete(clave))

  cache.set(clave, nueva)
  return nueva
}

// Props: las de un <img> normal (className, onClick, alt...) menos "src", más:
// - ruta: la ruta guardada en la base, por ejemplo "/uploads/clientes/foto.jpg"
// - alternativa: qué mostrar si la imagen no se puede cargar (por defecto, nada)
interface ImagenProtegidaProps extends Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'> {
  ruta: string
  alternativa?: ReactNode
}

// Muestra una imagen que está detrás de la autenticación. Sustituye a
// <img src={`${API_URL}${ruta}`}>, que no puede enviar el token
function ImagenProtegida({ ruta, alternativa = null, alt, className, ...resto }: ImagenProtegidaProps) {
  const [direccion, setDireccion] = useState<string | null>(null)
  const [fallo, setFallo] = useState(false)

  useEffect(() => {
    // "vigente" evita actualizar el estado si la ruta cambió o el componente
    // se desmontó mientras la imagen todavía se estaba descargando
    let vigente = true
    setDireccion(null)
    setFallo(false)

    cargarImagen(ruta)
      .then((url) => {
        if (vigente) setDireccion(url)
      })
      .catch(() => {
        if (vigente) setFallo(true)
      })

    return () => {
      vigente = false
    }
  }, [ruta])

  if (fallo) return <>{alternativa}</>

  // Mientras llega, un recuadro gris que parpadea y conserva el tamaño
  if (direccion === null) {
    return <div aria-hidden="true" className={`${className ?? ''} bg-slate-700 animate-pulse`} />
  }

  return <img src={direccion} alt={alt} className={className} {...resto} />
}

export default ImagenProtegida