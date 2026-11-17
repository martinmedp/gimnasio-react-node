import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { POLITICA_VERSION, RESPONSABLE } from '../config/politicaDatos'

function Seccion({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="mb-6">
      <h2 className="text-white font-bold text-lg mb-2">{titulo}</h2>
      <div className="text-slate-300 text-sm space-y-2 wrap-break-word">{children}</div>
    </section>
  )
}

// Página PÚBLICA (no exige iniciar sesión): la política debe poder leerse
// antes de registrarse
function PoliticaDatosPage() {
  // Mientras queden datos sin completar, se avisa bien visible
  const incompleta = Object.values(RESPONSABLE).some((valor) => valor.includes('[COMPLETAR'))

  return (
    <div className="min-h-screen bg-slate-900 p-4 sm:p-6">
      <div className="max-w-3xl mx-auto">
        <Link to="/login" className="objetivo-tactil text-slate-400 hover:text-white text-sm inline-block mb-4">
          ← Ir al inicio de sesión
        </Link>

        <h1 className="text-2xl sm:text-3xl font-bold text-white mb-1">Política de tratamiento de datos personales</h1>
        <p className="text-slate-400 text-sm mb-6">Versión {POLITICA_VERSION}</p>

        {incompleta && (
          <div className="bg-red-900/40 border border-red-700 text-red-200 text-sm rounded p-3 mb-6">
            Esta política todavía tiene datos por completar. Edita <code className="break-all">src/config/politicaDatos.ts</code> antes de
            usarla con clientes reales.
          </div>
        )}

        <Seccion titulo="1. Responsable del tratamiento">
          <p>
            {RESPONSABLE.nombre}, identificado con {RESPONSABLE.identificacion}. Dirección: {RESPONSABLE.direccion}.
            Correo: {RESPONSABLE.correo}. Teléfono: {RESPONSABLE.telefono}.
          </p>
          <p>
            Esta política se adopta en cumplimiento de la Ley 1581 de 2012 y sus normas reglamentarias sobre
            protección de datos personales.
          </p>
        </Seccion>

        <Seccion titulo="2. Datos que recolectamos">
          <ul className="list-disc pl-5 space-y-1">
            <li>Identificación y contacto: nombre, documento, fecha de nacimiento, teléfono y correo electrónico.</li>
            <li>Fotografía.</li>
            <li>
              Datos de salud y condición física (datos sensibles): peso, estatura, porcentaje de grasa, medidas
              corporales y rutinas de entrenamiento.
            </li>
            <li>Datos del servicio: membresías, pagos y asistencia al gimnasio.</li>
          </ul>
        </Seccion>

        <Seccion titulo="3. Para qué usamos sus datos">
          <ul className="list-disc pl-5 space-y-1">
            <li>Gestionar su inscripción y su membresía.</li>
            <li>Controlar el acceso y registrar su asistencia.</li>
            <li>Registrar pagos y emitir recibos.</li>
            <li>Hacer seguimiento a su progreso físico y diseñar sus rutinas de entrenamiento.</li>
            <li>Contactarlo para avisos de vencimiento, renovaciones y cobros pendientes.</li>
            <li>Atender sus consultas y solicitudes, y cumplir obligaciones legales.</li>
          </ul>
        </Seccion>

        <Seccion titulo="4. Datos sensibles">
          <p>
            Los datos relacionados con su salud y condición física son datos sensibles. Usted no está obligado a
            autorizar su tratamiento ni a suministrarlos. Sin ellos no podremos ofrecerle el seguimiento de su
            progreso físico. Los usamos únicamente para las finalidades de seguimiento descritas arriba.
          </p>
        </Seccion>

        <Seccion titulo="5. Menores de edad">
          <p>Si el titular de los datos es menor de 18 años, la autorización debe ser otorgada por su padre, madre o representante legal.</p>
        </Seccion>

        <Seccion titulo="6. Sus derechos">
          <ul className="list-disc pl-5 space-y-1">
            <li>Conocer, actualizar y rectificar sus datos personales.</li>
            <li>Solicitar prueba de la autorización que nos dio.</li>
            <li>Ser informado sobre el uso que se ha dado a sus datos.</li>
            <li>Presentar quejas ante la Superintendencia de Industria y Comercio.</li>
            <li>Revocar la autorización y solicitar la supresión de sus datos, en los casos que la ley lo permite.</li>
            <li>Acceder de forma gratuita a sus datos personales.</li>
          </ul>
        </Seccion>

        <Seccion titulo="7. Cómo ejercer sus derechos">
          <p>
            Puede escribir a {RESPONSABLE.correo} o presentarse en {RESPONSABLE.direccion}. Atenderemos sus consultas
            y reclamos en los plazos que establece la ley.
          </p>
        </Seccion>

        <Seccion titulo="8. Conservación y seguridad">
          <p>
            Conservamos sus datos mientras sea cliente y durante el tiempo necesario para cumplir obligaciones
            legales o contables. Aplicamos medidas razonables de seguridad: acceso restringido por roles,
            contraseñas almacenadas de forma cifrada y copias de seguridad.
          </p>
        </Seccion>

        <Seccion titulo="9. Cambios a esta política">
          <p>Si la modificamos de forma importante, se lo informaremos y cambiará su versión.</p>
        </Seccion>
      </div>
    </div>
  )
}

export default PoliticaDatosPage