import { Router } from 'express';
import prisma from '../prisma';
import { verificarToken, verificarRol } from '../middleware/auth';

const router = Router();

const DIA_MS = 1000 * 60 * 60 * 24;

// Una tiquetera se considera "por agotarse" cuando le quedan este número
// de entradas o menos
const UMBRAL_ENTRADAS = 2;

// Cuántos días hacia adelante se mira por defecto, y el máximo permitido
const DIAS_POR_DEFECTO = 7;
const DIAS_MAXIMOS = 90;

// GET /vencimientos?dias=7 — las cuatro listas de seguimiento de membresías.
// Solo Administrador y Recepcionista (quienes gestionan las membresías)
router.get('/', verificarToken, verificarRol('Administrador', 'Recepcionista'), async (req, res) => {
  try {
    // ?dias debe ser un entero entre 1 y 90; cualquier otro valor se ignora
    // y se usa el de por defecto
    const diasPedidos = Number(req.query.dias ?? DIAS_POR_DEFECTO);
    const dias =
      Number.isInteger(diasPedidos) && diasPedidos >= 1 && diasPedidos <= DIAS_MAXIMOS
        ? diasPedidos
        : DIAS_POR_DEFECTO;

    const ahora = new Date();
    const limite = new Date(ahora.getTime() + dias * DIA_MS);

    // Todas las membresías activas, de la más reciente a la más antigua.
    // De los pagos solo se piden los NO anulados (basta saber si hay alguno)
    const membresias = await prisma.membresia.findMany({
      where: { estado: 'activa' },
      orderBy: { fechaInicio: 'desc' },
      include: {
        cliente: { select: { id: true, nombre: true, documento: true, telefono: true } },
        plan: { select: { nombre: true, tipo: true } },
        pagos: { where: { anulado: false }, select: { id: true } },
      },
    });

    // UNA membresía por cliente: la activa más reciente. Como la lista ya
    // viene ordenada de la más nueva a la más vieja, se queda con la
    // primera que ve de cada cliente. Así, quien renovó no aparece por su
    // membresía anterior (que sigue "activa" hasta que alguien la marque vencida)
    const clientesVistos = new Set<number>();
    const vigentes = membresias.filter((membresia) => {
      if (clientesVistos.has(membresia.clienteId)) return false;
      clientesVistos.add(membresia.clienteId);
      return true;
    });

    // Forma común de cada elemento de las listas
    const aElemento = (membresia: (typeof vigentes)[number]) => ({
      membresiaId: membresia.id,
      cliente: membresia.cliente,
      plan: membresia.plan,
      fechaInicio: membresia.fechaInicio,
      fechaFin: membresia.fechaFin,
      entradasRestantes: membresia.entradasRestantes,
      // Negativo = ya venció hace tantos días. null = sin fecha de fin
      diasParaVencer: membresia.fechaFin
        ? Math.ceil((membresia.fechaFin.getTime() - ahora.getTime()) / DIA_MS)
        : null,
    });

    // 1. Ya vencidas (el estado sigue "activa"): las más antiguas primero
    const vencidas = vigentes
      .filter((m) => m.fechaFin !== null && m.fechaFin < ahora)
      .sort((a, b) => a.fechaFin!.getTime() - b.fechaFin!.getTime())
      .map(aElemento);

    // 2. Por vencer en los próximos N días: las que vencen antes, primero
    const porVencer = vigentes
      .filter((m) => m.fechaFin !== null && m.fechaFin >= ahora && m.fechaFin <= limite)
      .sort((a, b) => a.fechaFin!.getTime() - b.fechaFin!.getTime())
      .map(aElemento);

    // 3. Tiqueteras por agotarse: les quedan pocas entradas y todavía no
    // están vencidas por fecha (las vencidas ya salen en la primera lista).
    // Las que tienen menos entradas, primero
    const tiqueterasPorAgotarse = vigentes
      .filter(
        (m) =>
          m.plan.tipo === 'tiquetera' &&
          m.entradasRestantes !== null &&
          m.entradasRestantes <= UMBRAL_ENTRADAS &&
          !(m.fechaFin !== null && m.fechaFin < ahora)
      )
      .sort((a, b) => (a.entradasRestantes ?? 0) - (b.entradasRestantes ?? 0))
      .map(aElemento);

    // 4. Sin ningún pago válido: las inscripciones más recientes, primero
    const sinPago = vigentes.filter((m) => m.pagos.length === 0).map(aElemento);

    res.json({
      parametros: { dias, umbralEntradas: UMBRAL_ENTRADAS },
      resumen: {
        vencidas: vencidas.length,
        porVencer: porVencer.length,
        tiqueterasPorAgotarse: tiqueterasPorAgotarse.length,
        sinPago: sinPago.length,
      },
      vencidas,
      porVencer,
      tiqueterasPorAgotarse,
      sinPago,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error al calcular los vencimientos' });
  }
});

export default router;