import { z } from 'zod';

// ============ Finanzas ============

// Los únicos métodos de pago que existen. Los cierres de caja dependen de
// que el efectivo se llame exactamente "efectivo": con la lista cerrada,
// ya no puede entrar un "Efectivo", "cash" o cualquier otro texto
export const METODOS_PAGO = ['efectivo', 'tarjeta', 'transferencia'] as const;

const metodoPago = z.enum(METODOS_PAGO, {
  errorMap: () => ({ message: 'El método de pago debe ser efectivo, tarjeta o transferencia' }),
});

// Cuerpo de POST /gastos. Los formularios mandan los números como texto
// ("50000"), por eso se usa coerce: convierte a número antes de comprobar
export const esquemaGasto = z.object({
  categoriaId: z.coerce
    .number({ invalid_type_error: 'Selecciona una categoría' })
    .int('Categoría no válida')
    .positive('Selecciona una categoría'),
  descripcion: z
    .string({ required_error: 'La descripción es obligatoria', invalid_type_error: 'La descripción debe ser texto' })
    .trim()
    .min(3, 'La descripción debe tener al menos 3 caracteres')
    .max(2000, 'La descripción no puede superar los 2000 caracteres'),
  monto: z.coerce
    .number({ invalid_type_error: 'El monto es obligatorio y debe ser un número' })
    .positive('El monto debe ser mayor a 0')
    .max(1_000_000_000, 'El monto es demasiado alto'),
  metodoPago,
});

// Cuerpo de POST /membresias/:id/pagos: el monto no se manda (lo calcula
// el backend con el precio del plan), solo el método
export const esquemaPagoMembresia = z.object({ metodoPago });

// ============ Cuentas y contraseñas ============

// Regla única para toda contraseña NUEVA. El máximo de 72 existe porque
// bcrypt ignora en silencio lo que pase de 72 bytes
const contrasena = z
  .string({ required_error: 'La contraseña es obligatoria', invalid_type_error: 'La contraseña debe ser texto' })
  .min(8, 'La contraseña debe tener al menos 8 caracteres')
  .max(72, 'La contraseña no puede superar los 72 caracteres');

const correo = z
  .string({ required_error: 'El correo es obligatorio', invalid_type_error: 'El correo debe ser texto' })
  .trim()
  .email('El correo no es válido');

const nombre = z
  .string({ required_error: 'El nombre es obligatorio', invalid_type_error: 'El nombre debe ser texto' })
  .trim()
  .min(2, 'El nombre debe tener al menos 2 caracteres')
  .max(100, 'El nombre no puede superar los 100 caracteres');

// Cuerpo de POST /auth/registro-cliente (registro público)
export const esquemaRegistroCliente = z.object({
  nombre,
  documento: z
    .string({ required_error: 'El documento es obligatorio', invalid_type_error: 'El documento debe ser texto' })
    .trim()
    .min(1, 'El documento es obligatorio')
    .max(30, 'El documento es demasiado largo'),
  email: correo,
  password: contrasena,
  // z.literal(true) rechaza cualquier valor que no sea exactamente "true"
  aceptaTratamientoDatos: z.literal(true, {
    errorMap: () => ({ message: 'Debes aceptar la política de tratamiento de datos personales para registrarte' }),
  }),
  // Versión del texto que se aceptó: queda guardada como constancia
  politicaVersion: z.string({ required_error: 'Falta la versión de la política' }).trim().min(1).max(50),
});

// El rol llega como texto desde el <select>, por eso coerce
const rolId = z.coerce
  .number({ invalid_type_error: 'Selecciona un rol' })
  .int('Rol no válido')
  .positive('Selecciona un rol');

// ===== Datos personales del personal (documento, teléfono, dirección...) =====
// Todos son opcionales en el esquema. Los formularios mandan "" cuando un
// campo queda sin llenar, y cada ayudante lo convierte en null ("sin dato").
// Un campo AUSENTE (undefined) se deja como está: en una edición significa
// "no tocar este dato", mientras que "" significa "borrarlo"

// Texto libre opcional, con un largo máximo
const textoOpcional = (max: number, mensaje: string) =>
  z
    .string({ invalid_type_error: 'El dato debe ser texto' })
    .trim()
    .max(max, mensaje)
    .nullish()
    .transform((valor) => (valor === undefined ? undefined : valor ? valor : null));

// Teléfono opcional: de 7 a 20 caracteres entre dígitos, espacios,
// paréntesis, + y -
const telefonoOpcional = z
  .string({ invalid_type_error: 'El teléfono debe ser texto' })
  .trim()
  .refine((valor) => valor === '' || /^[\d\s()+-]{7,20}$/.test(valor), {
    message: 'El teléfono no es válido (usa solo números, espacios, + o -)',
  })
  .nullish()
  .transform((valor) => (valor === undefined ? undefined : valor ? valor : null));

// ¿Es una fecha real con formato AAAA-MM-DD? Comparar con toISOString evita
// que JavaScript "corrija" en silencio una fecha imposible: 2026-02-31
// pasaría a ser el 3 de marzo sin avisar
function esFechaReal(valor: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
  const fecha = new Date(valor);
  return !Number.isNaN(fecha.getTime()) && fecha.toISOString().slice(0, 10) === valor;
}

// Fecha opcional. Llega como texto "AAAA-MM-DD" (lo que manda un
// <input type="date">) y sale como Date. "permitirFutura" es false para la
// fecha de nacimiento y true para la de ingreso (alguien puede empezar el
// mes que viene)
function fechaOpcional(nombreCampo: string, permitirFutura: boolean) {
  return z
    .string({ invalid_type_error: `La ${nombreCampo} debe ser una fecha` })
    .trim()
    .superRefine((valor, ctx) => {
      if (valor === '') return; // vacío = sin dato, se acepta
      const mensajeInvalida = `La ${nombreCampo} no es una fecha válida`;
      if (!esFechaReal(valor) || new Date(valor).getFullYear() < 1900) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: mensajeInvalida });
        return;
      }
      if (!permitirFutura && new Date(valor).getTime() > Date.now()) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: `La ${nombreCampo} no puede ser futura` });
      }
    })
    .nullish()
    .transform((valor) => (valor === undefined ? undefined : valor ? new Date(valor) : null));
}

// Los datos personales del personal, reutilizados al crear y al editar
const datosPersonalesPersonal = {
  documento: textoOpcional(30, 'El documento es demasiado largo'),
  telefono: telefonoOpcional,
  direccion: textoOpcional(200, 'La dirección no puede superar los 200 caracteres'),
  fechaNacimiento: fechaOpcional('fecha de nacimiento', false),
  fechaIngreso: fechaOpcional('fecha de ingreso', true),
  contactoEmergenciaNombre: textoOpcional(100, 'El nombre del contacto de emergencia no puede superar los 100 caracteres'),
  contactoEmergenciaTelefono: telefonoOpcional,
  // Solo tiene sentido para el rol Entrenador, pero se acepta siempre: es opcional
  especialidad: textoOpcional(100, 'La especialidad no puede superar los 100 caracteres'),
};

// Cuerpo de POST /usuarios (crear personal)
export const esquemaUsuarioNuevo = z.object({
  nombre,
  email: correo,
  password: contrasena,
  rolId,
  ...datosPersonalesPersonal,
});

// Cuerpo de PUT /usuarios/:id. Aquí la contraseña es opcional: vacía o
// ausente significa "no cambiarla"; si viene, debe cumplir la regla
export const esquemaUsuarioEdicion = z.object({
  nombre,
  email: correo,
  rolId,
  password: z
    .string()
    .optional()
    .refine((valor) => !valor || (valor.length >= 8 && valor.length <= 72), {
      message: 'La contraseña debe tener entre 8 y 72 caracteres',
    }),
  ...datosPersonalesPersonal,
});

// Cuerpo de POST /clientes/:id/cuenta (el Administrador crea la cuenta
// de acceso de un cliente existente)
export const esquemaCuentaCliente = z.object({
  email: correo,
  password: contrasena,
});

// Cuerpo de PUT /clientes/:id/cuenta/password (restablecer la clave)
export const esquemaClaveCliente = z.object({
  password: contrasena,
});

// Cuerpo de las acciones en que el PERSONAL deja constancia de que el
// cliente autorizó el tratamiento de sus datos (alta de cliente y
// regularización de clientes antiguos)
export const esquemaAutorizacionPersonal = z.object({
  autorizacion: z.literal(true, {
    errorMap: () => ({ message: 'Debes confirmar que el cliente autorizó el tratamiento de sus datos personales' }),
  }),
  politicaVersion: z.string({ required_error: 'Falta la versión de la política' }).trim().min(1).max(50),
});

// Cuerpo de PUT /usuarios/:id/estado (activar o desactivar una cuenta del personal)
export const esquemaEstadoUsuario = z.object({
  activo: z.boolean({
    required_error: 'Indica si la cuenta debe quedar activa',
    invalid_type_error: 'El estado debe ser verdadero o falso',
  }),
});

// ===== Horario de los entrenadores =====
export const DIAS_SEMANA = ['LUNES', 'MARTES', 'MIERCOLES', 'JUEVES', 'VIERNES', 'SABADO', 'DOMINGO'] as const;

// "HH:MM" en formato de 24 horas, el que entrega un <input type="time">
const hora = z
  .string({ required_error: 'La hora es obligatoria', invalid_type_error: 'La hora debe ser texto' })
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'La hora debe tener el formato HH:MM (24 horas)');

// Cuerpo de POST /usuarios/:id/horarios. Como las horas son texto con ceros a
// la izquierda ("05:00"), comparar los textos equivale a comparar las horas
export const esquemaHorario = z
  .object({
    diaSemana: z.enum(DIAS_SEMANA, { errorMap: () => ({ message: 'Día de la semana no válido' }) }),
    horaInicio: hora,
    horaFin: hora,
  })
  .refine((d) => d.horaFin > d.horaInicio, {
    message: 'La hora de fin debe ser posterior a la de inicio',
    path: ['horaFin'],
  });