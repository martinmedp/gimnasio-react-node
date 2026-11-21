import { Router, Response } from 'express';
import bcrypt from 'bcrypt';
import fs from 'fs';
import path from 'path';
import prisma from '../prisma';
import { verificarToken, verificarRol, type RequestConUsuario } from '../middleware/auth';
import { validarCuerpo } from '../utils/validar';
import { esquemaUsuarioNuevo, esquemaUsuarioEdicion, esquemaEstadoUsuario, esquemaHorario } from '../utils/esquemas';
import { crearSubidaDeImagenes } from '../utils/subidas';

const router = Router();

// Valida el parámetro :id de TODAS las rutas de este archivo (editar, foto,
// estado, eliminar) en un solo lugar. Si no es un número entero, responde 400
// con un mensaje claro, en vez de dejar que Prisma falle y salga un 500 genérico
router.param('id', (req, res, next, valor) => {
  if (!/^\d+$/.test(valor)) {
    return res.status(400).json({ error: 'Id de usuario no válido' });
  }
  next();
});


// Subidor de fotos del personal: valida tipo y tamaño y guarda en
// backend/uploads/usuarios (la carpeta se crea sola si no existe)
const upload = crearSubidaDeImagenes('usuarios');

// Borra del disco una foto de usuario a partir de su ruta pública
// ("/uploads/usuarios/archivo.jpg"). path.basename se queda solo con el
// nombre del archivo, así que un valor raro guardado en la base nunca puede
// apuntar fuera de la carpeta de fotos. NUNCA lanza error: una foto que no
// se pudo borrar no debe tumbar la petición
async function borrarFoto(fotoUrl: string | null | undefined) {
  if (!fotoUrl) return;
  try {
    await fs.promises.unlink(path.join(__dirname, '../../uploads/usuarios', path.basename(fotoUrl)));
  } catch {
    // Si el archivo ya no existe, no hay nada que borrar
  }
}

// Un error P2002 es "valor repetido en un campo único". Ahora hay dos campos
// únicos (email y documento); error.meta.target dice cuál fue
function mensajeDeDuplicado(error: any): string {
  const campo = String(error.meta?.target ?? '');
  return campo.includes('documento') ? 'Ya existe un usuario con ese documento' : 'Ya existe un usuario con ese email';
}

// Igual que con :id, un :horarioId que no sea un número entero responde 400
router.param('horarioId', (req, res, next, valor) => {
  if (!/^\d+$/.test(valor)) {
    return res.status(400).json({ error: 'Id de horario no válido' });
  }
  next();
});


// GET /usuarios — lista SOLO cuentas de personal (Administrador,
// Recepcionista, Entrenador). Las cuentas de Cliente ahora se gestionan
// desde la pantalla de Clientes, no aquí — por eso las excluimos con
// "not: { nombre: 'Cliente' }" dentro del filtro por rol relacionado.
// Como no hay "select", los datos personales nuevos viajan automáticamente
router.get('/', verificarToken, verificarRol('Administrador'), async (req, res) => {
  try {
    const usuarios = await prisma.usuario.findMany({
      where: { rol: { nombre: { not: 'Cliente' } } },
      // Los horarios van ordenados: por día (el enum de MySQL respeta el orden
      // LUNES a DOMINGO) y luego por hora de inicio
      include: { rol: true, horarios: { orderBy: [{ diaSemana: 'asc' }, { horaInicio: 'asc' }] } },
      orderBy: { nombre: 'asc' },
    });

    const usuariosSinPassword = usuarios.map(({ password, ...resto }) => resto);

    res.json(usuariosSinPassword);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error al obtener los usuarios' });
  }
});

router.post('/', verificarToken, verificarRol('Administrador'), validarCuerpo(esquemaUsuarioNuevo), async (req, res) => {
  try {
    // validarCuerpo ya comprobó el cuerpo, pero no reemplaza req.body. Volver
    // a pasarlo por el esquema entrega los datos "limpios": texto sin espacios
    // sobrantes, "" convertido en null y las fechas ya como Date
    const { password, ...resto } = esquemaUsuarioNuevo.parse(req.body);

    const rolSeleccionado = await prisma.rol.findUnique({ where: { id: resto.rolId } });
    if (!rolSeleccionado) {
      return res.status(400).json({ error: 'El rol seleccionado no existe' });
    }
    if (rolSeleccionado.nombre === 'Cliente') {
      return res.status(400).json({ error: 'Los usuarios Cliente se crean mediante el registro público, no aquí' });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    // "resto" trae nombre, email, rolId y todos los datos personales
    const nuevoUsuario = await prisma.usuario.create({
      data: { ...resto, password: passwordHash, activo: true },
      include: { rol: true },
    });

    const { password: _sinUsar, ...usuarioSinPassword } = nuevoUsuario;
    res.status(201).json(usuarioSinPassword);
  } catch (error: any) {
    if (error.code === 'P2002') {
      return res.status(409).json({ error: mensajeDeDuplicado(error) });
    }
    console.error(error);
    res.status(500).json({ error: 'Error al crear el usuario' });
  }
});

router.put('/:id', verificarToken, verificarRol('Administrador'), validarCuerpo(esquemaUsuarioEdicion), async (req, res) => {
  try {
    const { id } = req.params;
    const { password, ...resto } = esquemaUsuarioEdicion.parse(req.body);

    // Prisma ignora los campos undefined: un dato que no vino en la petición
    // no se toca, y uno que vino vacío (null) se borra
    const datosActualizar: any = { ...resto };

    if (password) {
      datosActualizar.password = await bcrypt.hash(password, 10);
    }

    const usuarioActualizado = await prisma.usuario.update({
      where: { id: Number(id) },
      data: datosActualizar,
      include: { rol: true },
    });

    const { password: _sinUsar, ...usuarioSinPassword } = usuarioActualizado;
    res.json(usuarioSinPassword);
  } catch (error: any) {
    if (error.code === 'P2025') {
      return res.status(404).json({ error: 'Usuario no encontrado' });
    }
    if (error.code === 'P2002') {
      return res.status(409).json({ error: mensajeDeDuplicado(error) });
    }
    console.error(error);
    res.status(500).json({ error: 'Error al actualizar el usuario' });
  }
});

// PUT /usuarios/:id/foto — cambia la foto de un usuario del personal. Solo el
// Administrador. Multer ya guardó el archivo en disco cuando llega aquí, así
// que si algo falla después hay que borrarlo, para no dejar fotos huérfanas
router.put('/:id/foto', verificarToken, verificarRol('Administrador'), upload.single('foto'), async (req, res) => {
  const fotoNueva = req.file ? `/uploads/usuarios/${req.file.filename}` : null;

  try {
    if (!fotoNueva) {
      return res.status(400).json({ error: 'No se envió ninguna imagen' });
    }

    const id = Number(req.params.id);
    const actual = await prisma.usuario.findUnique({
      where: { id },
      select: { fotoUrl: true, rol: { select: { nombre: true } } },
    });

    if (!actual) {
      await borrarFoto(fotoNueva);
      return res.status(404).json({ error: 'Usuario no encontrado' });
    }
    // Las cuentas de Cliente guardan su foto en su ficha de Cliente
    if (actual.rol.nombre === 'Cliente') {
      await borrarFoto(fotoNueva);
      return res.status(400).json({ error: 'La foto de un cliente se cambia desde la pantalla de Clientes' });
    }

    const usuarioActualizado = await prisma.usuario.update({
      where: { id },
      data: { fotoUrl: fotoNueva },
      include: { rol: true },
    });

    // La foto anterior ya no se usa: se borra del disco (menos datos
    // personales guardados de los necesarios)
    await borrarFoto(actual.fotoUrl);

    const { password: _sinUsar, ...usuarioSinPassword } = usuarioActualizado;
    res.json(usuarioSinPassword);
  } catch (error) {
    await borrarFoto(fotoNueva);
    console.error(error);
    res.status(500).json({ error: 'Error al actualizar la foto' });
  }
});

// PUT /usuarios/:id/estado — activa o desactiva la cuenta de una persona del
// personal. Desactivar NO borra nada: la cuenta y sus registros (pagos,
// gastos, cierres) siguen existiendo, pero la persona pierde el acceso de
// inmediato. Es la alternativa a eliminar, que no se puede cuando el usuario
// ya tiene registros asociados
router.put(
  '/:id/estado',
  verificarToken,
  verificarRol('Administrador'),
  validarCuerpo(esquemaEstadoUsuario),
  async (req: RequestConUsuario, res: Response) => {
    try {
      const id = Number(req.params.id);
      const { activo } = esquemaEstadoUsuario.parse(req.body);

      const objetivo = await prisma.usuario.findUnique({
        where: { id },
        select: { rol: { select: { nombre: true } } },
      });

      if (!objetivo) {
        return res.status(404).json({ error: 'Usuario no encontrado' });
      }
      // Las cuentas de Cliente se activan y desactivan desde su ficha en Clientes
      if (objetivo.rol.nombre === 'Cliente') {
        return res
          .status(400)
          .json({ error: 'La cuenta de un cliente se activa o desactiva desde la pantalla de Clientes' });
      }
      // Nadie puede desactivar su propia cuenta. Como quien hace la petición es
      // un Administrador activo (verificarToken lo comprueba), esta única regla
      // basta para que el sistema nunca se quede sin un Administrador activo
      if (!activo && req.usuario?.id === id) {
        return res.status(400).json({ error: 'No puedes desactivar tu propia cuenta' });
      }

      const usuarioActualizado = await prisma.usuario.update({
        where: { id },
        data: { activo },
        include: { rol: true },
      });

      const { password: _sinUsar, ...usuarioSinPassword } = usuarioActualizado;
      res.json(usuarioSinPassword);
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: 'Error al cambiar el estado de la cuenta' });
    }
  }
);

// POST /usuarios/:id/horarios — agrega un bloque de horario a un usuario con
// rol Entrenador. Solo el Administrador
router.post(
  '/:id/horarios',
  verificarToken,
  verificarRol('Administrador'),
  validarCuerpo(esquemaHorario),
  async (req, res) => {
    try {
      const usuarioId = Number(req.params.id);
      // Se vuelve a pasar el cuerpo por el esquema para obtener los datos limpios
      const { diaSemana, horaInicio, horaFin } = esquemaHorario.parse(req.body);

      const usuario = await prisma.usuario.findUnique({
        where: { id: usuarioId },
        select: { rol: { select: { nombre: true } } },
      });
      if (!usuario) {
        return res.status(404).json({ error: 'Usuario no encontrado' });
      }
      if (usuario.rol.nombre !== 'Entrenador') {
        return res.status(400).json({ error: 'Solo los usuarios con rol Entrenador tienen horario' });
      }

      // Dos bloques del mismo día se cruzan si uno empieza antes de que termine
      // el otro y termina después de que empiece el otro. Uno que termina
      // justo cuando empieza el siguiente (13:00 y 13:00) NO se cruza
      const cruce = await prisma.horarioEntrenador.findFirst({
        where: { usuarioId, diaSemana, horaInicio: { lt: horaFin }, horaFin: { gt: horaInicio } },
      });
      if (cruce) {
        return res
          .status(409)
          .json({ error: `Se cruza con otro bloque del mismo día (${cruce.horaInicio} - ${cruce.horaFin})` });
      }

      const nuevoHorario = await prisma.horarioEntrenador.create({
        data: { usuarioId, diaSemana, horaInicio, horaFin },
      });
      res.status(201).json(nuevoHorario);
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: 'Error al agregar el horario' });
    }
  }
);

// DELETE /usuarios/:id/horarios/:horarioId — quita un bloque de horario. El
// bloque debe pertenecer a ese usuario: así un id equivocado no borra el de otro
router.delete('/:id/horarios/:horarioId', verificarToken, verificarRol('Administrador'), async (req, res) => {
  try {
    const { count } = await prisma.horarioEntrenador.deleteMany({
      where: { id: Number(req.params.horarioId), usuarioId: Number(req.params.id) },
    });
    if (count === 0) {
      return res.status(404).json({ error: 'Horario no encontrado' });
    }
    res.status(204).send();
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error al eliminar el horario' });
  }
});

router.delete('/:id', verificarToken, verificarRol('Administrador'), async (req: RequestConUsuario, res: Response) => {
  try {
    const id = Number(req.params.id);

    // Nadie puede eliminar su propia cuenta: por la misma razón de arriba,
    // el sistema no debe poder quedarse sin Administradores
    if (req.usuario?.id === id) {
      return res.status(400).json({ error: 'No puedes eliminar tu propia cuenta' });
    }

    // Se lee la foto antes de borrar, para poder quitar el archivo después
    const usuario = await prisma.usuario.findUnique({ where: { id }, select: { fotoUrl: true } });

    await prisma.usuario.delete({ where: { id } });

    await borrarFoto(usuario?.fotoUrl);

    res.status(204).send();
  } catch (error: any) {
    if (error.code === 'P2025') {
      return res.status(404).json({ error: 'Usuario no encontrado' });
    }
    // P2003: otras tablas apuntan a este usuario (pagos, gastos, cierres...)
    if (error.code === 'P2003') {
      return res.status(409).json({
        error: 'No se puede eliminar: este usuario tiene registros asociados (pagos, gastos, cierres u otros)',
      });
    }
    console.error(error);
    res.status(500).json({ error: 'Error al eliminar el usuario' });
  }
});

export default router;