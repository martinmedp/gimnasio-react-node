import { cloneElement, useId } from 'react'

// Envoltorio "etiqueta + campo + error". Ventajas sobre un input suelto:
// - La etiqueta queda VINCULADA al campo (htmlFor/id): al pulsarla se enfoca el
//   campo y los lectores de pantalla la anuncian
// - "obligatorio" muestra un asterisco rojo
// - "error" pinta el borde en rojo y muestra el mensaje debajo del campo
// El campo (input, select...) entra como hijo y cloneElement le agrega los
// atributos necesarios sin tener que repetirlos en cada uno
interface CampoProps {
  etiqueta: string
  className?: string
  obligatorio?: boolean
  error?: string
  children: React.ReactElement<any>
}

function Campo({ etiqueta, className = '', obligatorio = false, error, children }: CampoProps) {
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
        // Se conservan las clases originales del campo y se añade el borde rojo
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

export default Campo