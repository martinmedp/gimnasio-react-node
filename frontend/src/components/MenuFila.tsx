import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'

// Cada opción del menú puede ser un enlace (to) o una acción (onClick).
// "peligro" la pinta en rojo y la separa del resto (para Eliminar)
export interface OpcionMenu {
  etiqueta: string
  to?: string
  onClick?: () => void
  peligro?: boolean
}

// Alto aproximado de cada opción en píxeles (py-2 + texto sm) y margen extra
// del borde. Sirve para calcular si el menú cabe hacia abajo sin medirlo
const ALTO_OPCION = 38
const MARGEN_MENU = 12

function MenuFila({ opciones }: { opciones: OpcionMenu[] }) {
  const [abierto, setAbierto] = useState(false)
  // Si es true, el menú se despliega hacia arriba en vez de hacia abajo
  const [haciaArriba, setHaciaArriba] = useState(false)
  // Referencia al contenedor, para saber si un clic ocurrió dentro o fuera
  // y para medir en qué parte de la pantalla está el botón
  const contenedor = useRef<HTMLDivElement>(null)
  // NUEVO: referencia al botón "Más" (para devolverle el foco) y a cada
  // opción del menú (para moverse entre ellas con las flechas)
  const botonRef = useRef<HTMLButtonElement>(null)
  const itemsRef = useRef<(HTMLElement | null)[]>([])

  // Mientras el menú está abierto: se cierra al hacer clic fuera, con Escape
  // o al mover la pantalla (scroll/redimensionar), porque entonces la
  // posición calculada dejaría de ser correcta. Al cerrarse se quitan los
  // "oyentes" para no dejarlos activos
  useEffect(() => {
    if (!abierto) return
    const alHacerClic = (e: MouseEvent) => {
      if (contenedor.current && !contenedor.current.contains(e.target as Node)) {
        setAbierto(false)
      }
    }
    const alPulsarTecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAbierto(false)
        // NUEVO: con Escape el foco vuelve al botón "Más"
        botonRef.current?.focus({ preventScroll: true })
      }
    }
    const alMoverPantalla = () => setAbierto(false)

    document.addEventListener('mousedown', alHacerClic)
    document.addEventListener('keydown', alPulsarTecla)
    // true = también detecta el scroll de contenedores internos, no solo el de la página
    window.addEventListener('scroll', alMoverPantalla, true)
    window.addEventListener('resize', alMoverPantalla)
    return () => {
      document.removeEventListener('mousedown', alHacerClic)
      document.removeEventListener('keydown', alPulsarTecla)
      window.removeEventListener('scroll', alMoverPantalla, true)
      window.removeEventListener('resize', alMoverPantalla)
    }
  }, [abierto])

  // NUEVO: al abrirse, el foco pasa a la primera opción. preventScroll es
  // imprescindible: si enfocar provocara un scroll, el efecto de arriba
  // cerraría el menú en el mismo instante
  useEffect(() => {
    if (abierto) itemsRef.current[0]?.focus({ preventScroll: true })
  }, [abierto])

  // Si el rol no tiene ninguna opción extra, no se dibuja ni el botón
  if (opciones.length === 0) return null

  // Al pulsar "Más" se decide hacia dónde abrir el menú. Se mide el
  // espacio libre entre el botón y el borde inferior de la ventana: si el
  // menú no cabe debajo y arriba hay más espacio, se abre hacia arriba
  const alternarMenu = () => {
    if (!abierto && contenedor.current) {
      const caja = contenedor.current.getBoundingClientRect()
      const espacioAbajo = window.innerHeight - caja.bottom
      const espacioArriba = caja.top
      const altoMenu = opciones.length * ALTO_OPCION + MARGEN_MENU
      setHaciaArriba(espacioAbajo < altoMenu && espacioArriba > espacioAbajo)
    }
    setAbierto(!abierto)
  }

  // NUEVO: navegación con teclado dentro del menú.
  // Flecha abajo/arriba: siguiente/anterior (dando la vuelta al llegar al
  // extremo). Inicio/Fin: primera/última. Tab: cierra el menú y el foco
  // sigue su camino normal
  const alPulsarTeclaMenu = (e: React.KeyboardEvent) => {
    const items = itemsRef.current.filter((el): el is HTMLElement => el !== null)
    if (items.length === 0) return
    const actual = items.indexOf(document.activeElement as HTMLElement)

    let destino: number | null = null
    if (e.key === 'ArrowDown') destino = actual < 0 ? 0 : (actual + 1) % items.length
    else if (e.key === 'ArrowUp') destino = actual <= 0 ? items.length - 1 : actual - 1
    else if (e.key === 'Home') destino = 0
    else if (e.key === 'End') destino = items.length - 1
    else if (e.key === 'Tab') setAbierto(false)

    if (destino !== null) {
      // preventDefault evita que la flecha desplace la página
      e.preventDefault()
      items[destino].focus({ preventScroll: true })
    }
  }

  // Clases compartidas por todas las opciones; las de peligro añaden color
  // rojo y una línea que las separa de las demás. focus:bg-slate-700 hace
  // visible la opción enfocada con el teclado (igual que el hover)
  const claseOpcion = (peligro?: boolean) =>
    `objetivo-tactil-opcion block w-full text-left px-3 py-2 text-sm hover:bg-slate-700 focus:bg-slate-700 focus:outline-none ${peligro ? 'text-red-400 border-t border-slate-700' : 'text-white'
    }`



  return (
    <div ref={contenedor} className="relative">
      {/* aria-haspopup / aria-expanded: los lectores de pantalla anuncian que
          el botón abre un menú y si está abierto o cerrado */}
      <button
        ref={botonRef}
        type="button"
        onClick={alternarMenu}
        aria-haspopup="menu"
        aria-expanded={abierto}
        aria-label="Más acciones"
        className="objetivo-tactil bg-slate-700 text-white px-3 py-1 rounded hover:bg-slate-600 text-sm"
      >
        ⋯ Más
      </button>

      {abierto && (
        // Se alinea al borde derecho del botón para no salirse de la pantalla.
        // Hacia abajo: "mt-1" (separación por debajo del botón).
        // Hacia arriba: "bottom-full mb-1" (el menú termina justo encima del botón)
        <div
          role="menu"
          onKeyDown={alPulsarTeclaMenu}
          className={`absolute right-0 w-56 bg-slate-800 border border-slate-600 rounded shadow-lg z-40 overflow-hidden ${haciaArriba ? 'bottom-full mb-1' : 'mt-1'
            }`}
        >
          {opciones.map((op, i) =>
            op.to ? (
              <Link
                key={op.etiqueta}
                to={op.to}
                role="menuitem"
                ref={(el) => {
                  itemsRef.current[i] = el
                }}
                className={claseOpcion(op.peligro)}
              >
                {op.etiqueta}
              </Link>
            ) : (
              <button
                key={op.etiqueta}
                type="button"
                role="menuitem"
                ref={(el) => {
                  itemsRef.current[i] = el
                }}
                onClick={() => {
                  // Primero se cierra el menú y el foco vuelve al botón "Más";
                  // luego se ejecuta la acción. Así, si la acción abre el panel
                  // de edición, este recuerda al botón "Más" como origen y le
                  // devuelve el foco al cerrarse (la opción del menú ya no
                  // existiría para entonces)
                  setAbierto(false)
                  botonRef.current?.focus({ preventScroll: true })
                  op.onClick?.()
                }}
                className={claseOpcion(op.peligro)}
              >
                {op.etiqueta}
              </button>
            )
          )}
        </div>
      )}
    </div>
  )
}

export default MenuFila