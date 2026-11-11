import { useEffect, useRef, useState } from 'react'

// Selector de todo lo que puede recibir el foco con Tab. Se usa para atrapar
// el foco dentro del panel
const FOCALIZABLES =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

// Props del panel:
// - abierto: si es false no se dibuja nada
// - titulo: texto de la cabecera del panel
// - onCerrar: se llama al pulsar la X o la tecla Escape
// - children: el contenido (por ejemplo, un formulario)
interface PanelLateralProps {
  abierto: boolean
  titulo: string
  onCerrar: () => void
  children: React.ReactNode
}

function PanelLateral({ abierto, titulo, onCerrar, children }: PanelLateralProps) {
  // "visible" arranca en false y pasa a true justo después de dibujar el
  // panel. Ese cambio de posición (fuera de pantalla -> dentro) es lo que
  // anima el deslizamiento con las clases transition y translate de Tailwind
  const [visible, setVisible] = useState(false)
  // Referencias al panel y a su zona de contenido (para manejar el foco)
  const panelRef = useRef<HTMLElement>(null)
  const contenidoRef = useRef<HTMLDivElement>(null)

  // Al abrir: se activa la animación. Al cerrar: se reinicia, para que la
  // próxima vez vuelva a deslizarse desde la derecha
  useEffect(() => {
    if (!abierto) {
      setVisible(false)
      return
    }
    // requestAnimationFrame espera a que el navegador pinte el panel en su
    // posición inicial antes de moverlo; sin esto no se vería la animación
    const marco = requestAnimationFrame(() => setVisible(true))
    return () => cancelAnimationFrame(marco)
  }, [abierto])

  // NUEVO: manejo del foco.
  // Al abrir: se recuerda qué elemento tenía el foco (el botón que abrió el
  // panel) y se enfoca el primer campo del formulario. Al cerrar, la función
  // de limpieza devuelve el foco a ese botón. Así quien navega con teclado
  // no se queda "perdido" al principio de la página.
  // preventScroll evita que el navegador desplace la pantalla al enfocar
  useEffect(() => {
    if (!abierto) return
    const previo = document.activeElement as HTMLElement | null
    const primerCampo = contenidoRef.current?.querySelector<HTMLElement>(
      'input:not([type="hidden"]):not([type="file"]), select, textarea'
    )
    // Si no hay ningún campo, se enfoca el propio panel
    const destino = primerCampo ?? panelRef.current
    destino?.focus({ preventScroll: true })
    return () => {
      // isConnected: solo se devuelve el foco si ese elemento sigue en la página
      if (previo && previo.isConnected) previo.focus({ preventScroll: true })
    }
  }, [abierto])

  // Cierra con la tecla Escape mientras el panel está abierto. El efecto
  // devuelve una función que quita el "oyente" al cerrar o desmontar
  useEffect(() => {
    if (!abierto) return
    const alPulsarTecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCerrar()
    }
    window.addEventListener('keydown', alPulsarTecla)
    return () => window.removeEventListener('keydown', alPulsarTecla)
  }, [abierto, onCerrar])

  // Bloquea el scroll de la página de fondo mientras el panel está abierto,
  // para que la rueda del ratón mueva el panel y no la lista de atrás
  useEffect(() => {
    if (!abierto) return
    const anterior = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = anterior
    }
  }, [abierto])

  // Los hooks de arriba siempre se ejecutan; recién aquí se decide no dibujar
  if (!abierto) return null

  // NUEVO: atrapa el foco dentro del panel. Con Tab en el último elemento se
  // vuelve al primero, y con Shift+Tab en el primero se salta al último; así
  // el foco nunca se escapa hacia la página que está detrás del fondo oscuro
  const alPulsarTecla = (e: React.KeyboardEvent) => {
    if (e.key !== 'Tab' || !panelRef.current) return

    // getClientRects().length > 0 descarta lo invisible (por ejemplo, el
    // input de archivo oculto con "hidden")
    const lista = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCALIZABLES)).filter(
      (el) => el.getClientRects().length > 0
    )
    if (lista.length === 0) {
      e.preventDefault()
      return
    }

    const primero = lista[0]
    const ultimo = lista[lista.length - 1]
    const activo = document.activeElement

    if (e.shiftKey && (activo === primero || activo === panelRef.current)) {
      e.preventDefault()
      ultimo.focus()
    } else if (!e.shiftKey && activo === ultimo) {
      e.preventDefault()
      primero.focus()
    }
  }

  return (
    <div className="fixed inset-0 z-50">
      {/* Fondo oscuro. Pulsarlo NO cierra el panel a propósito: evita perder
          lo escrito en un formulario por un clic accidental fuera del panel */}
      <div
        className={`absolute inset-0 bg-black/60 transition-opacity duration-300 ${visible ? 'opacity-100' : 'opacity-0'
          }`}
      />

      {/* El panel: pegado a la derecha, de alto completo. Cuando "visible" es
          false se desplaza fuera de la pantalla (translate-x-full).
          tabIndex={-1} permite enfocarlo por código sin que entre en el orden
          del Tab; outline-none quita el recuadro de foco de ese caso */}
      <aside
        ref={panelRef}
        tabIndex={-1}
        onKeyDown={alPulsarTecla}
        role="dialog"
        aria-modal="true"
        aria-label={titulo}
        className={`absolute right-0 top-0 h-full w-full max-w-xl bg-slate-800 shadow-xl flex flex-col outline-none transition-transform duration-300 ${visible ? 'translate-x-0' : 'translate-x-full'
          }`}
      >
        {/* Cabecera fija: título y botón de cerrar */}
        <div className="flex items-center justify-between p-4 border-b border-slate-700">
          <h2 className="text-xl font-bold text-white">{titulo}</h2>
          <button
            type="button"
            onClick={onCerrar}
            aria-label="Cerrar"
            className="objetivo-tactil text-slate-400 hover:text-white text-2xl leading-none px-2"
          >
            ×
          </button>
        </div>

        {/* Contenido con su propio scroll: si el formulario es largo, solo
            se desplaza esta zona y la cabecera queda siempre visible */}
        <div ref={contenidoRef} className="flex-1 overflow-y-auto p-4">
          {children}
        </div>
      </aside>
    </div>
  )
}

export default PanelLateral