import { Router } from 'express';
import prisma from '../prisma';
import { verificarToken } from '../middleware/auth';

const router = Router();

// GET /entrenadores — directorio de entrenadores con su horario. Sin
// restricción de rol más allá de estar logueado: cualquier usuario (incluido
// Cliente) puede consultar la disponibilidad.
//
// Los entrenadores ahora son usuarios con rol Entrenador, y un Usuario guarda
// datos personales del trabajador (correo, documento, dirección, fecha de
// nacimiento, contacto de emergencia...) que un cliente NO debe ver. Por eso
// se usa "select": solo viajan los campos que se escriben aquí. Un campo nuevo
// de Usuario no sale al directorio por accidente, a diferencia de "include",
// que devolvería todo. Solo aparecen las cuentas activas
router.get('/', verificarToken, async (req, res) => {
  try {
    const entrenadores = await prisma.usuario.findMany({
      where: { activo: true, rol: { nombre: 'Entrenador' } },
      select: {
        id: true,
        nombre: true,
        especialidad: true,
        fotoUrl: true,
        horarios: {
          select: { id: true, diaSemana: true, horaInicio: true, horaFin: true },
          orderBy: [{ diaSemana: 'asc' }, { horaInicio: 'asc' }],
        },
      },
      orderBy: { nombre: 'asc' },
    });
    res.json(entrenadores);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error al obtener los entrenadores' });
  }
});

export default router;