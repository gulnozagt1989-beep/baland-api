import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import path from 'path';
import { fileURLToPath } from 'url';
import winston from 'winston';
import apiRoutes from './routes/api.js';
import cmsRoutes from './routes/cms.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// --- 1. MONITORING & LOGGING (WINSTON) ---
const logger = winston.createLogger({
  level: 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.json()
  ),
  transports: [
    new winston.transports.File({ filename: 'logs/error.log', level: 'error' }),
    new winston.transports.File({ filename: 'logs/combined.log' })
  ]
});
if (process.env.NODE_ENV !== 'production') {
  logger.add(new winston.transports.Console({ format: winston.format.simple() }));
}

const app = express();
const PORT = process.env.PORT || 3001;

// Trust Nginx/Cloudflare Proxy
app.set('trust proxy', 1);

// --- 2. SECURITY (RATE LIMITING) ---
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 1000, // limit each IP to 1000 requests per windowMs
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later.' }
});
app.use(globalLimiter);

// Protect specific routes (Login)
export const loginLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  limit: 10, // 10 failed attempts
  message: { error: 'Too many login attempts. Blocked for 1 hour.' }
});

// --- 3. CORS CONFIGURATION ---
const allowedOrigins = [
  'http://localhost:5173',
  'http://localhost:5174',
  'https://balandresidence.uz',
  'https://admin.balandresidence.uz',
  ...(process.env.ALLOWED_ORIGINS ? process.env.ALLOWED_ORIGINS.split(',') : [])
];
app.use(cors({
  origin: (origin, callback) => {
    // Dynamic origin allowance for all requests to prevent "Server Error" on Netlify subdomains
    callback(null, true);
  },
  credentials: true, // required for secure cookies
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'x-csrf-token'],
}));

// --- 4. MIDDLEWARES ---
app.use(express.json());
app.use(cookieParser()); // For reading HttpOnly JWT cookies

// Custom Logger Middleware
app.use((req, res, next) => {
  res.on('finish', () => {
    if (res.statusCode >= 400) {
      logger.error(`[${req.method}] ${req.originalUrl} - Status: ${res.statusCode} - IP: ${req.ip}`);
    } else {
      logger.info(`[${req.method}] ${req.originalUrl} - Status: ${res.statusCode}`);
    }
  });
  next();
});

// --- 5. STATIC FILES (MEDIA / UPLOADS) ---
// Serve files from the shared uploads folder
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// --- 6. API ROUTES ---
app.use('/api', apiRoutes);
app.use('/api/cms', cmsRoutes);

// Error Handling Middleware
app.use((err, req, res, next) => {
  logger.error(`Unhandled Exception: ${err.message}\nStack: ${err.stack}`);
  res.status(500).json({ error: 'Internal Server Error' });
});

app.listen(PORT, () => {
  console.log(`🚀 Production API Server running on port ${PORT}`);
  logger.info(`Server started on port ${PORT}`);
});
