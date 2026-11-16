import type { GastoRegistro } from '../types/contabilidad'
import { formatearDinero, formatearFechaHora } from '../utils/formato'

interface TablaGastosProps {
  gastos: GastoRegistro[]
  // Muestra la columna que indica si el gasto ya fue cerrado o sigue pendiente
  mostrarCierre?: boolean
  // Opcional: si se pasa, aparece una columna de acciones con el botón
  // Eliminar, solo en los gastos pendientes de cierre. Si no se pasa
  // (como en CierresPage), la tabla se ve exactamente igual que antes
  onEliminar?: (gasto: GastoRegistro) => void
}

// Insignia de estado del gasto: la usan la tabla (escritorio) y las tarjetas
// (celular), así el estado se ve igual en las dos vistas. Los fondos de 700
// dan contraste suficiente al texto blanco
function EstadoGasto({ gasto }: { gasto: GastoRegistro }) {
  if (gasto.cierreCajaId) {
    return (
      <span className="bg-green-700 text-white text-xs px-2 py-1 rounded whitespace-nowrap">
        Cierre #{gasto.cierreCajaId}
      </span>
    )
  }

  return <span className="bg-yellow-700 text-white text-xs px-2 py-1 rounded">Pendiente</span>
}

// Tabla de gastos reutilizable: la usan la previsualización de un cierre,
// el detalle de un cierre y la pantalla de Gastos. Es la gemela de TablaPagos.
// Se dibuja de dos maneras con los mismos datos: tabla desde 768 px (md) y
// tarjetas por debajo de ese ancho
function TablaGastos({ gastos, mostrarCierre = false, onEliminar }: TablaGastosProps) {
  if (gastos.length === 0) {
    return <p className="text-slate-400 text-sm">No hay gastos para mostrar.</p>
  }

  return (
    <>
      {/* ===== Vista de escritorio y tableta (768 px o más) =====
          hidden md:block: oculta la tabla en celular. overflow-x-auto: si aun
          así no cabe, hace scroll dentro de este contenedor */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-left text-white text-sm">
          <thead>
            <tr className="border-b border-slate-700">
              <th className="py-2 pr-4">Fecha</th>
              <th className="py-2 pr-4">Categoría</th>
              <th className="py-2 pr-4">Descripción</th>
              <th className="py-2 pr-4">Método</th>
              <th className="py-2 pr-4 text-right">Monto</th>
              <th className="py-2 pr-4">Registrado por</th>
              {mostrarCierre && <th className="py-2 pr-4">Cierre</th>}
              {onEliminar && <th className="py-2">Acciones</th>}
            </tr>
          </thead>
          <tbody>
            {gastos.map((gasto) => (
              <tr key={gasto.id} className="border-b border-slate-800 align-top">
                <td className="py-2 pr-4 whitespace-nowrap">{formatearFechaHora(gasto.fecha)}</td>
                <td className="py-2 pr-4">{gasto.categoria.nombre}</td>
                <td className="py-2 pr-4 max-w-xs wrap-break-word whitespace-pre-wrap">{gasto.descripcion}</td>
                <td className="py-2 pr-4 capitalize">{gasto.metodoPago}</td>
                <td className="py-2 pr-4 text-right whitespace-nowrap">{formatearDinero(gasto.monto)}</td>
                <td className="py-2 pr-4">{gasto.registradoPor.nombre}</td>
                {mostrarCierre && (
                  <td className="py-2 pr-4">
                    <EstadoGasto gasto={gasto} />
                  </td>
                )}
                {onEliminar && (
                  <td className="py-2">
                    {/* Un gasto ya incluido en un cierre no se puede eliminar
                        (el backend también lo rechaza): solo mostramos el
                        botón si sigue pendiente */}
                    {gasto.cierreCajaId ? (
                      <span className="text-slate-400 text-xs">Cerrado</span>
                    ) : (
                      <button
                        onClick={() => onEliminar(gasto)}
                        className="bg-red-600 text-white px-3 py-1 rounded hover:bg-red-700 text-xs"
                      >
                        Eliminar
                      </button>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* ===== Vista de celular (menos de 768 px) =====
          Cada gasto es una tarjeta: categoría y monto arriba, la descripción
          debajo (puede ser larga) y el resto como línea de apoyo.
          md:hidden la oculta desde tableta, donde se ve la tabla */}
      <div className="md:hidden space-y-3">
        {gastos.map((gasto) => (
          <div key={gasto.id} className="bg-slate-800 rounded p-4 text-white text-sm">
            {/* min-w-0 deja que una categoría larga se parta en líneas en vez
                de empujar el monto */}
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-bold wrap-break-word">{gasto.categoria.nombre}</p>
                <p className="text-slate-400 text-xs capitalize">{gasto.metodoPago}</p>
              </div>
              <p className="font-bold whitespace-nowrap">{formatearDinero(gasto.monto)}</p>
            </div>

            {/* La descripción es texto libre: conserva los saltos de línea y
                parte las palabras muy largas */}
            <p className="text-slate-300 mt-2 whitespace-pre-wrap wrap-break-word">{gasto.descripcion}</p>

            <p className="text-slate-400 text-xs mt-2">
              {formatearFechaHora(gasto.fecha)} · Registrado por {gasto.registradoPor.nombre}
            </p>

            {mostrarCierre && (
              <div className="mt-2">
                <EstadoGasto gasto={gasto} />
              </div>
            )}

            {onEliminar && (
              <div className="mt-3">
                {gasto.cierreCajaId ? (
                  <span className="text-slate-400 text-xs">Cerrado</span>
                ) : (
                  <button
                    onClick={() => onEliminar(gasto)}
                    className="objetivo-tactil bg-red-600 text-white px-3 py-1 rounded hover:bg-red-700 text-sm"
                  >
                    Eliminar
                  </button>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </>
  )
}

export default TablaGastos