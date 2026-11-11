import { Router } from 'express';
import bcrypt from 'bcrypt';
import prisma from '../prisma';
import { verificarToken, verificarRol, verificarPropioCliente } from '../middleware/auth';
import { crearSubidaDeImagenes } from '../utils/subidas';
import { validarCuerpo } from '../utils/validar';
import { esquemaCuentaCliente, esquemaClaveCliente } from '../utils/esquemas';
import { Prisma } from '@prisma/client';
import { esquemaAutorizacionPersonal } from '../utils/esquemas';

const router = Router();

/* const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, path.join(__dirname, '../../uploads/clientes'));
  },
  filename: (req, file, cb) => {
    const nombreUnico = `${Date.now()}-${file.originalname}`;
    cb(null, nombreUnico);
  },
}); */
// const upload = multer({ storage });


// Subida de fotos con validación de tipo y tamaño (ver utils/subidas.ts)
const upload = crearSubidaDeImagenes('clientes');

const DIAS_ALERTA_VENCIMIENTO = 5;

function calcularAlerta(fechaFin: Date | null): 'proxima' | 'vencida' | null {
  if (!fechaFin) return null;
  const hoy = new Date();
  const diffMs = fechaFin.getTime() - hoy.getTime();
  const diffDias = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
  if (diffDias < 0) return 'vencida';
  if (diffDias <= DIAS_ALERTA_VENCIMIENTO) return 'proxima';
  return null;
}

router.get('/', verificarToken, verificarRol('Administrador', 'Recepcionista', 'Entrenador'), async (req, res) => {
  try {
    const clientes = await prisma.cliente.findMany({
      include: {
        // orderBy + take: 1 trae SOLO la membresía activa más reciente
        // de cada cliente (la de fechaInicio más alta), no todas.
        // Así, si hay una vieja vencida y una nueva vigente, ignoramos
        // la vieja para efectos de la alerta
        membresias: { orderBy: { fechaInicio: 'desc' }, take: 1 },
        usuario: { select: { email: true, activo: true } },
      },
    });

    const clientesConAlerta = clientes.map((cliente) => {
      // Como ahora traemos como máximo 1 membresía, tomamos esa (o
      // undefined si no tiene ninguna activa) en vez de recorrer un arreglo
      const membresiaReciente = cliente.membresias[0];
      // La membresía más reciente decide: vencida (marcada por el personal) =
      // rojo; activa = según su fecha de fin; cancelada = sin alerta
      let alerta: 'proxima' | 'vencida' | null = null;
      if (membresiaReciente?.estado === 'vencida') alerta = 'vencida';
      else if (membresiaReciente?.estado === 'activa') alerta = calcularAlerta(membresiaReciente.fechaFin);
      const { membresias, ...clienteSinMembresias } = cliente;

      return {
        ...clienteSinMembresias,
        alertaMembresia: alerta !== null,
        alertaMembresiaVencida: alerta === 'vencida',
      };
    });

    res.json(clientesConAlerta);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error al obtener los clientes' });
  }
});

// GET /clientes/buscar — lista PAGINADA y con búsqueda, para la pantalla de
// Clientes. Parámetros opcionales:
//   ?texto=nicolas mora    palabras a buscar (todas deben coincidir)
//   &cuenta=pendientes     pendientes | activas | sin (sin cuenta de acceso)
//   &pagina=2              número de página (desde 1)
//   &porPagina=20          10, 20 o 50
// Administrador, Recepcionista y Entrenador (los que ven la lista de clientes)
router.get('/buscar', verificarToken, verificarRol('Administrador', 'Recepcionista', 'Entrenador'), async (req, res) => {
  try {
    const texto = typeof req.query.texto === 'string' ? req.query.texto.trim() : '';
    const cuenta = typeof req.query.cuenta === 'string' ? req.query.cuenta : '';

    // Valores no válidos se reemplazan por los de por defecto, en lugar de dar error
    const porPaginaPedido = Number(req.query.porPagina ?? 20);
    const porPagina = [10, 20, 50].includes(porPaginaPedido) ? porPaginaPedido : 20;
    const paginaPedida = Number(req.query.pagina ?? 1);
    const pagina = Number.isInteger(paginaPedida) && paginaPedida >= 1 ? paginaPedida : 1;

    const where: Prisma.ClienteWhereInput = {};

    // Búsqueda: cada palabra debe aparecer en el nombre, el documento, el
    // teléfono o el correo. "contains" en MySQL no distingue mayúsculas ni
    // tildes. Se limita a 5 palabras para no armar consultas enormes
    const palabras = texto.split(/\s+/).filter(Boolean).slice(0, 5);
    if (palabras.length > 0) {
      where.AND = palabras.map((palabra) => ({
        OR: [
          { nombre: { contains: palabra } },
          { documento: { contains: palabra } },
          { telefono: { contains: palabra } },
          { email: { contains: palabra } },
        ],
      }));
    }

    // Filtro por cuenta de acceso (la relación con Usuario es opcional,
    // por eso se usa "is": { is: null } = clientes sin cuenta)
    if (cuenta === 'pendientes') where.usuario = { is: { activo: false } };
    else if (cuenta === 'activas') where.usuario = { is: { activo: true } };
    else if (cuenta === 'sin') where.usuario = { is: null };

    // Las tres consultas se lanzan a la vez: el total (para saber cuántas
    // páginas hay), la página pedida y cuántas solicitudes esperan activación
    const [total, clientes, pendientesDeActivar] = await Promise.all([
      prisma.cliente.count({ where }),
      prisma.cliente.findMany({
        where,
        orderBy: { nombre: 'asc' },
        skip: (pagina - 1) * porPagina,
        take: porPagina,
        include: {
          // Solo la membresía activa más reciente de cada cliente
          membresias: { orderBy: { fechaInicio: 'desc' }, take: 1 },
          usuario: { select: { email: true, activo: true } },
        },
      }),
      // Independiente de la búsqueda y los filtros: siempre cuenta todas
      prisma.cliente.count({ where: { usuario: { is: { activo: false } } } }),
    ]);

    // Alertas de vencimiento: mismo cálculo que la lista completa
    const conAlerta = clientes.map((cliente) => {
      const membresiaReciente = cliente.membresias[0];
      // La membresía más reciente decide: vencida (marcada por el personal) =
      // rojo; activa = según su fecha de fin; cancelada = sin alerta
      let alerta: 'proxima' | 'vencida' | null = null;
      if (membresiaReciente?.estado === 'vencida') alerta = 'vencida';
      else if (membresiaReciente?.estado === 'activa') alerta = calcularAlerta(membresiaReciente.fechaFin);
      const { membresias, ...resto } = cliente;

      return {
        ...resto,
        alertaMembresia: alerta !== null,
        alertaMembresiaVencida: alerta === 'vencida',
      };
    });

    res.json({
      clientes: conAlerta,
      total,
      pagina,
      porPagina,
      totalPaginas: Math.max(1, Math.ceil(total / porPagina)),
      pendientesDeActivar,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error al buscar los clientes' });
  }
});

router.get('/:id', verificarToken, verificarRol('Administrador', 'Recepcionista', 'Entrenador', 'Cliente'),
  verificarPropioCliente((req) => Number(req.params.id)),
  async (req, res) => {
    try {
      const { id } = req.params;

      const cliente = await prisma.cliente.findUnique({
        where: { id: Number(id) },
        include: { usuario: { select: { email: true, activo: true } } },
      });

      if (!cliente) {
        return res.status(404).json({ error: 'Cliente no encontrado' });
      }

      res.json(cliente);
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: 'Error al obtener el cliente' });
    }
  }
);

router.post(
  '/',
  verificarToken,
  verificarRol('Administrador', 'Recepcionista'),
  // Sin la confirmación de que el cliente autorizó el tratamiento de sus
  // datos, no se crea el cliente
  validarCuerpo(esquemaAutorizacionPersonal),
  async (req, res) => {
    try {
      const { nombre, documento, telefono, email, fechaNacimiento, estatura, politicaVersion } = req.body;

      if (!nombre || !documento) {
        return res.status(400).json({ error: 'Nombre y documento son obligatorios' });
      }

      const nuevoCliente = await prisma.cliente.create({
        data: {
          nombre,
          documento,
          telefono: telefono || null,
          email: email || null,
          fechaNacimiento: fechaNacimiento ? new Date(fechaNacimiento) : null,
          estatura: estatura && !isNaN(Number(estatura)) ? Number(estatura) : null,
          // Constancia de la autorización
          autorizacionDatosEn: new Date(),
          autorizacionVersion: String(politicaVersion),
          autorizacionOrigen: 'personal',
        },
      });

      res.status(201).json(nuevoCliente);
    } catch (error: any) {
      if (error.code === 'P2002') {
        return res.status(409).json({ error: 'Ya existe un cliente con ese documento' });
      }
      console.error(error);
      res.status(500).json({ error: 'Error al crear el cliente' });
    }
  }
);

// POST /clientes/:id/autorizacion — el personal deja constancia de que un
// cliente YA existente autorizó el tratamiento de sus datos (clientes
// anteriores a esta función). Solo si todavía no tiene una registrada:
// nunca pisa una autorización existente
router.post(
  '/:id/autorizacion',
  verificarToken,
  verificarRol('Administrador', 'Recepcionista'),
  validarCuerpo(esquemaAutorizacionPersonal),
  async (req, res) => {
    try {
      const id = Number(req.params.id);

      // El filtro autorizacionDatosEn: null hace que solo se actualice si
      // aún no tiene autorización
      const resultado = await prisma.cliente.updateMany({
        where: { id, autorizacionDatosEn: null },
        data: {
          autorizacionDatosEn: new Date(),
          autorizacionVersion: String(req.body.politicaVersion),
          autorizacionOrigen: 'personal',
        },
      });

      if (resultado.count === 0) {
        const existe = await prisma.cliente.findUnique({ where: { id }, select: { id: true } });
        if (!existe) return res.status(404).json({ error: 'Cliente no encontrado' });
        return res.status(409).json({ error: 'Este cliente ya tiene una autorización registrada' });
      }

      res.json({ mensaje: 'Autorización registrada' });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: 'Error al registrar la autorización' });
    }
  }
);

router.put('/:id', verificarToken, verificarRol('Administrador', 'Recepcionista'), async (req, res) => {
  try {
    const { id } = req.params;
    const { nombre, documento, telefono, email, fechaNacimiento, estatura, estado } = req.body;

    const clienteActualizado = await prisma.cliente.update({
      where: { id: Number(id) },
      data: {
        nombre,
        documento,
        telefono: telefono || null,
        email: email || null,
        fechaNacimiento: fechaNacimiento ? new Date(fechaNacimiento) : null,
        estatura: estatura && !isNaN(Number(estatura)) ? Number(estatura) : null,
        estado,
      },
    });

    res.json(clienteActualizado);
  } catch (error: any) {
    if (error.code === 'P2025') {
      return res.status(404).json({ error: 'Cliente no encontrado' });
    }
    if (error.code === 'P2002') {
      return res.status(409).json({ error: 'Ya existe un cliente con ese documento' });
    }
    console.error(error);
    res.status(500).json({ error: 'Error al actualizar el cliente' });
  }
});

router.put(
  '/:id/foto',
  verificarToken,
  verificarRol('Administrador', 'Recepcionista', 'Entrenador', 'Cliente'),
  verificarPropioCliente((req) => Number(req.params.id)),
  upload.single('foto'),
  async (req, res) => {
    try {
      const { id } = req.params;

      if (!req.file) {
        return res.status(400).json({ error: 'No se envió ninguna imagen' });
      }

      const fotoUrl = `/uploads/clientes/${req.file.filename}`;

      const clienteActualizado = await prisma.cliente.update({
        where: { id: Number(id) },
        data: { fotoUrl },
      });

      res.json(clienteActualizado);
    } catch (error: any) {
      if (error.code === 'P2025') {
        return res.status(404).json({ error: 'Cliente no encontrado' });
      }
      console.error(error);
      res.status(500).json({ error: 'Error al actualizar la foto' });
    }
  }
);

// POST /clientes/:id/cuenta — crea una cuenta de acceso para un cliente
// que YA EXISTE y todavía no tiene ninguna (no pasó por el auto-registro).
// Queda con exactamente los mismos campos que una cuenta auto-registrada:
// rol Cliente, vinculada a este Cliente, y ACTIVA de una vez (a diferencia
// del auto-registro, aquí es el propio Administrador quien la está dando
// de alta, así que no tiene sentido dejarla pendiente de su propia aprobación).
// Administrador
// router.post('/:id/cuenta', verificarToken, verificarRol('Administrador'), async (req, res) => {
router.post('/:id/cuenta', verificarToken, verificarRol('Administrador'), validarCuerpo(esquemaCuentaCliente), async (req, res) => {
  try {
    const { id } = req.params;
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email y contraseña son obligatorios' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'La contraseña debe tener al menos 6 caracteres' });
    }

    const cliente = await prisma.cliente.findUnique({
      where: { id: Number(id) },
      include: { usuario: true },
    });

    if (!cliente) {
      return res.status(404).json({ error: 'Cliente no encontrado' });
    }
    if (cliente.usuario) {
      return res.status(409).json({ error: 'Este cliente ya tiene una cuenta de acceso' });
    }

    const rolCliente = await prisma.rol.findUnique({ where: { nombre: 'Cliente' } });
    if (!rolCliente) {
      return res.status(500).json({ error: 'El rol Cliente no está configurado en el sistema' });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const nuevoUsuario = await prisma.usuario.create({
      data: {
        nombre: cliente.nombre,
        email,
        password: passwordHash,
        rolId: rolCliente.id,
        clienteId: cliente.id,
        activo: true, // creada por el Administrador: activa de inmediato, sin pasar por aprobación
      },
      select: { email: true, activo: true },
    });

    res.status(201).json(nuevoUsuario);
  } catch (error: any) {
    if (error.code === 'P2002') {
      return res.status(409).json({ error: 'Ya existe una cuenta con ese email' });
    }
    console.error(error);
    res.status(500).json({ error: 'Error al crear la cuenta de acceso' });
  }
});

router.put('/:id/cuenta/estado', verificarToken, verificarRol('Administrador'), async (req, res) => {
  try {
    const { id } = req.params;
    const { activo } = req.body;

    const usuarioVinculado = await prisma.usuario.findUnique({
      where: { clienteId: Number(id) },
    });

    if (!usuarioVinculado) {
      return res.status(404).json({ error: 'Este cliente no tiene una cuenta de acceso' });
    }

    const usuarioActualizado = await prisma.usuario.update({
      where: { id: usuarioVinculado.id },
      data: { activo: !!activo },
      select: { email: true, activo: true },
    });

    res.json(usuarioActualizado);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error al cambiar el estado de la cuenta' });
  }
});

// router.put('/:id/cuenta/password', verificarToken, verificarRol('Administrador'), async (req, res) => {
router.put('/:id/cuenta/password', verificarToken, verificarRol('Administrador'), validarCuerpo(esquemaClaveCliente), async (req, res) => {
  try {
    const { id } = req.params;
    const { password } = req.body;

    if (!password || password.length < 6) {
      return res.status(400).json({ error: 'La contraseña debe tener al menos 6 caracteres' });
    }

    const usuarioVinculado = await prisma.usuario.findUnique({
      where: { clienteId: Number(id) },
    });

    if (!usuarioVinculado) {
      return res.status(404).json({ error: 'Este cliente no tiene una cuenta de acceso' });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    await prisma.usuario.update({
      where: { id: usuarioVinculado.id },
      data: { password: passwordHash },
    });

    res.json({ mensaje: 'Contraseña actualizada correctamente' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error al restablecer la contraseña' });
  }
});

router.delete('/:id', verificarToken, verificarRol('Administrador'), async (req, res) => {
  try {
    const { id } = req.params;

    await prisma.cliente.delete({
      where: { id: Number(id) },
    });

    res.status(204).send();
  } catch (error: any) {
    if (error.code === 'P2025') {
      return res.status(404).json({ error: 'Cliente no encontrado' });
    }
    if (error.code === 'P2003') {
      return res.status(409).json({ error: 'No se puede eliminar: el cliente tiene registros relacionados (membresías, asistencias o rutinas)' });
    }
    console.error(error);
    res.status(500).json({ error: 'Error al eliminar el cliente' });
  }
});

export default router;