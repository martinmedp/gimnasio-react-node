import type { PagoRegistro, ResumenMetodo } from '../types/contabilidad'
import { formatearDinero, formatearFechaHora } from '../utils/formato'

interface TablaPagosProps {
  pagos: PagoRegistro[]
  // Muestra la columna de estado: anulado, ya cerrado o pendiente
  mostrarCierre?: boolean
}

// NUEVO: insignia de estado del pago. Antes estaba escrita dentro de la
// celda de la tabla; ahora la usan la tabla (escritorio) y las tarjetas
// (celular), así el estado se ve igual en las dos vistas. Los fondos de
// 700 (en vez de 600) dan contraste suficiente al texto blanco
function EstadoPago({ pago }: { pago: PagoRegistro }) {
  if (pago.anulado) {
    return (
      <>
        <span className="bg-red-700 text-white text-xs px-2 py-1 rounded">Anulado</span>
        {pago.motivoAnulacion && (
          <span className="block text-red-300 text-xs mt-1 max-w-48 wrap-break-word">
            {pago.motivoAnulacion}
          </span>
        )}
      </>
    )
  }

  if (pago.cierreCajaId) {
    return (
      <span className="bg-green-700 text-white text-xs px-2 py-1 rounded whitespace-nowrap">
        Cierre #{pago.cierreCajaId}
      </span>
    )
  }

  return <span className="bg-yellow-700 text-white text-xs px-2 py-1 rounded">Pendiente</span>
}

// Tabla de pagos reutilizable: la usan la pantalla de Pagos, la
// previsualización de un cierre y el detalle de un cierre.
// Se dibuja de dos maneras con los mismos datos: tabla desde 768 px
// (md) y tarjetas por debajo de ese ancho
function TablaPagos({ pagos, mostrarCierre = false }: TablaPagosProps) {
  if (pagos.length === 0) {
    return <p className="text-slate-400 text-sm">No hay pagos para mostrar.</p>
  }

  return (
    <>
      {/* ===== Vista de escritorio y tableta (768 px o más) =====
          hidden md:block: oculta la tabla en celular. overflow-x-auto: si
          aun así no cabe, hace scroll dentro de este contenedor en vez de
          romper todo el diseño */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-left text-white text-sm">
          <thead>
            <tr className="border-b border-slate-700">
              <th className="py-2 pr-4">Fecha</th>
              <th className="py-2 pr-4">Cliente</th>
              <th className="py-2 pr-4">Plan</th>
              <th className="py-2 pr-4">Método</th>
              <th className="py-2 pr-4 text-right">Monto</th>
              <th className="py-2 pr-4">Registrado por</th>
              {mostrarCierre && <th className="py-2">Estado</th>}
            </tr>
          </thead>
          <tbody>
            {pagos.map((pago) => (
              // Un pago anulado se ve atenuado y con el monto tachado: sigue
              // en la lista como rastro, pero se nota que no cuenta
              <tr key={pago.id} className={`border-b border-slate-800 align-top ${pago.anulado ? 'opacity-60' : ''}`}>
                <td className="py-2 pr-4 whitespace-nowrap">{formatearFechaHora(pago.fecha)}</td>
                <td className="py-2 pr-4">
                  {pago.membresia.cliente.nombre}
                  {/* slate-400 en vez de slate-500: mejor contraste */}
                  <span className="block text-slate-400 text-xs">{pago.membresia.cliente.documento}</span>
                </td>
                <td className="py-2 pr-4">{pago.membresia.plan.nombre}</td>
                <td className="py-2 pr-4 capitalize">{pago.metodoPago}</td>
                <td className={`py-2 pr-4 text-right whitespace-nowrap ${pago.anulado ? 'line-through' : ''}`}>
                  {formatearDinero(pago.monto)}
                </td>
                <td className="py-2 pr-4">{pago.registradoPor.nombre}</td>
                {mostrarCierre && (
                  <td className="py-2">
                    <EstadoPago pago={pago} />
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* ===== Vista de celular (menos de 768 px) =====
          Cada pago es una tarjeta: cliente y monto arriba, el resto debajo.
          md:hidden la oculta desde tableta, donde se ve la tabla */}
      <div className="md:hidden space-y-3">
        {pagos.map((pago) => (
          <div
            key={pago.id}
            className={`bg-slate-800 rounded p-4 text-white text-sm ${pago.anulado ? 'opacity-60' : ''}`}
          >
            {/* Cliente a la izquierda y monto a la derecha. min-w-0 deja que
                un nombre largo se parta en líneas en vez de empujar el monto */}
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-bold wrap-break-word">{pago.membresia.cliente.nombre}</p>
                <p className="text-slate-400 text-xs">{pago.membresia.cliente.documento}</p>
              </div>
              <p className={`font-bold whitespace-nowrap ${pago.anulado ? 'line-through' : ''}`}>
                {formatearDinero(pago.monto)}
              </p>
            </div>

            <p className="text-slate-300 mt-2">
              {pago.membresia.plan.nombre} · <span className="capitalize">{pago.metodoPago}</span>
            </p>
            <p className="text-slate-400 text-xs mt-1">
              {formatearFechaHora(pago.fecha)} · Registrado por {pago.registradoPor.nombre}
            </p>

            {mostrarCierre && (
              <div className="mt-2">
                <EstadoPago pago={pago} />
              </div>
            )}
          </div>
        ))}
      </div>
    </>
  )
}

// Etiquetas con el desglose de un total por método de pago,
// por ejemplo: "Efectivo: $240.000 (3)"
export function ChipsMetodo({ porMetodo }: { porMetodo: ResumenMetodo[] }) {
  if (porMetodo.length === 0) return null

  return (
    <div className="flex flex-wrap gap-2">
      {porMetodo.map((metodo) => (
        <span
          key={metodo.metodoPago}
          className="bg-slate-700 text-slate-200 text-sm px-3 py-1 rounded capitalize"
        >
          {metodo.metodoPago}: {formatearDinero(metodo.total)} ({metodo.cantidad})
        </span>
      ))}
    </div>
  )
}

export default TablaPagos