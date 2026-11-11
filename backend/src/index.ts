import 'dotenv/config';
import './entorno';

import express, { NextFunction, Request, Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import path from 'path';
import { ErrorDeSubida } from './utils/subidas';
import clientesRouter from './routes/clientes';
import authRouter from './routes/auth';
import medidasRouter from './routes/medidas';
import ejerciciosRouter from './routes/ejercicios';
import seccionesCuerpoRouter from './routes/seccionesCuerpo';
import rutinasRouter from './routes/rutinas';
import usuariosRouter from './routes/usuarios';
import rolesRouter from './routes/roles';
import planesRouter from './routes/planes';
import membresiasRouter from './routes/membresias';
import asistenciasRouter from './routes/asistencias';
import entrenadoresRouter from './routes/entrenadores';
import pagosRouter from './routes/pagos';
import cierresRouter from './routes/cierres';
import categoriasGastoRouter from './routes/categoriasGasto';
import gastosRouter from './routes/gastos';
import estadisticasRouter from './routes/estadisticas';
import { validarCuerpo } from './utils/validar';
import { esquemaRegistroCliente } from './utils/esquemas';
import respaldosRouter from './routes/respaldos';
import { iniciarProgramador } from './utils/programador';
import vencimientosRouter from './routes/vencimientos';
import prisma from './prisma';

const app = express();
const PORT = Number(process.env.PORT ?? 3000);

// Cabeceras de seguridad estándar. Excepción necesaria: se permite que el
// frontend (otro origen) cargue las imágenes de /uploads
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));

// CORS: solo el frontend puede usar la API desde un navegador
//app.use(cors({ origin: [process.env.FRONTEND_URL ?? 'http://localhost:5173'] }));

// Orígenes (direcciones de la página) a los que se les permite hablar con la
// API. Siempre se permite el frontend configurado (FRONTEND_URL o, si no
// existe, localhost:5173)
const origenesPermitidos: (string | RegExp)[] = [process.env.FRONTEND_URL ?? 'http://localhost:5173'];

// Solo en desarrollo (cuando NO es producción) se permite además el acceso
// desde otros equipos de la red local, para probar la app desde el celular.
// La expresión regular acepta las direcciones privadas habituales
// (192.168.x.x, 10.x.x.x y 172.16-31.x.x) con el puerto 5173 de Vite
if (process.env.NODE_ENV !== 'production') {
  origenesPermitidos.push(
    /^http:\/\/(localhost|127\.0\.0\.1|192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}):5173$/
  );
}

app.use(cors({ origin: origenesPermitidos }));

app.use(express.json());

// Límite de intentos en el login: 10 fallidos cada 15 minutos por dirección
const limitadorLogin = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Demasiados intentos fallidos. Intenta de nuevo en unos 15 minutos.' },
});

// Límite en el registro público: 5 solicitudes por hora por dirección
const limitadorRegistro = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Demasiados registros desde este equipo. Intenta de nuevo más tarde.' },
});

app.use('/auth/login', limitadorLogin);
app.use('/auth/registro-cliente', limitadorRegistro);
// El registro público no tiene token que verificar, así que su validación
// va aquí, justo después del límite de intentos y antes del router de auth
// Registro público: valida (incluida la aceptación de la política) y, cuando
// el registro termina bien, deja constancia de la autorización. Se hace al
// terminar la respuesta (evento "finish") para no tener que tocar la ruta
// de registro. Si por algún motivo falla este paso, queda registrado en la
// consola y el cliente aparece en Clientes como "Sin autorización", donde el
// personal puede regularizarlo
app.post('/auth/registro-cliente', validarCuerpo(esquemaRegistroCliente), (req, res, next) => {
  res.on('finish', async () => {
    if (res.statusCode !== 201) return;
    try {
      const documento = String(req.body.documento);
      await prisma.cliente.updateMany({
        where: { OR: [{ documento }, { documento: documento.trim() }], autorizacionDatosEn: null },
        data: {
          autorizacionDatosEn: new Date(),
          autorizacionVersion: String(req.body.politicaVersion),
          autorizacionOrigen: 'autoregistro',
        },
      });
    } catch (error) {
      console.error('[autorización] No se pudo registrar la autorización del nuevo cliente:', error);
    }
  });
  next();
});

app.use('/uploads', express.static(path.join(__dirname, '../uploads')));

app.get('/health', (req, res) => {
  res.json({ status: 'ok', message: 'Backend funcionando correctamente' });
});

app.use('/clientes', clientesRouter);
app.use('/auth', authRouter);
app.use('/medidas', medidasRouter);
app.use('/ejercicios', ejerciciosRouter);
app.use('/secciones-cuerpo', seccionesCuerpoRouter);
app.use('/rutinas', rutinasRouter);
app.use('/usuarios', usuariosRouter);
app.use('/roles', rolesRouter);
app.use('/planes', planesRouter);
app.use('/membresias', membresiasRouter);
app.use('/asistencias', asistenciasRouter);
app.use('/entrenadores', entrenadoresRouter);
app.use('/pagos', pagosRouter);
app.use('/cierres', cierresRouter);
app.use('/categorias-gasto', categoriasGastoRouter);
app.use('/gastos', gastosRouter);
app.use('/estadisticas', estadisticasRouter);
app.use('/respaldos', respaldosRouter);
app.use('/vencimientos', vencimientosRouter);

// Manejador de errores de subida de archivos. Express reconoce un
// manejador de errores porque tiene CUATRO parámetros, y debe ir DESPUÉS
// de todas las rutas. Convierte los rechazos de Multer (tipo no permitido,
// archivo demasiado grande) en respuestas 400 con un mensaje claro
app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
  if (err instanceof ErrorDeSubida) {
    return res.status(400).json({ error: err.message });
  }
  if (err instanceof multer.MulterError) {
    const mensaje =
      err.code === 'LIMIT_FILE_SIZE' ? 'La imagen supera el tamaño máximo de 5 MB' : 'Error al procesar el archivo';
    return res.status(400).json({ error: mensaje });
  }
  // Cualquier otro error sigue su camino normal
  next(err);
});

/* app.listen(PORT, () => {
  console.log(`Servidor corriendo en http://localhost:${PORT}`);
});
 */
app.listen(PORT, () => {
  console.log(`Servidor corriendo en http://localhost:${PORT}`);

  // Arranca el reloj de los respaldos programados (lee la configuración de
  // la base). Si falla, solo se avisa: el resto del sistema sigue funcionando
  iniciarProgramador().catch((error) => {
    console.error('No se pudo iniciar el programador de respaldos:', error);
  });
});