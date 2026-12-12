"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const helmet_1 = __importDefault(require("helmet"));
const dotenv_1 = __importDefault(require("dotenv"));
const mongoose_1 = __importDefault(require("mongoose"));
const express_rate_limit_1 = __importDefault(require("express-rate-limit"));
const db_1 = __importDefault(require("./config/db"));
const authRoutes_1 = __importDefault(require("./routes/authRoutes"));
const userRoutes_1 = __importDefault(require("./routes/userRoutes"));
const fileRoutes_1 = __importDefault(require("./routes/fileRoutes"));
const notificationRoutes_1 = __importDefault(require("./routes/notificationRoutes"));
const aiRoutes_1 = __importDefault(require("./routes/aiRoutes"));
const errorMiddleware_1 = require("./middleware/errorMiddleware");
const sanitizeMiddleware_1 = require("./middleware/sanitizeMiddleware");
const authController_1 = require("./controllers/authController");
const logger_1 = require("./utils/logger");
dotenv_1.default.config();
// Connect to database
(0, db_1.default)().then(() => {
    (0, authController_1.seedAdmin)();
    (0, logger_1.trimExcessLogs)();
});
const app = (0, express_1.default)();
// Security Headers with 100% Android Mobile App & Cross-Origin Compatibility
app.use((0, helmet_1.default)({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    crossOriginEmbedderPolicy: false,
    contentSecurityPolicy: false, // Managed by Next.js frontend
    xFrameOptions: false, // Allow cross-origin iframe PDF previews from Cloudflare Pages / Vercel
}));
// Enable trust proxy for rate limiting behind Render load balancer
app.set('trust proxy', 1);
// Rate limiting for auth endpoints to prevent brute-forcing
const authLimiter = (0, express_rate_limit_1.default)({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 100, // Limit each IP to 100 requests per windowMs
    message: { message: 'Too many requests from this IP, please try again after 15 minutes' },
    standardHeaders: true,
    legacyHeaders: false,
});
// Middleware - CORS configuration supporting Vercel, Cloudflare Pages + Capacitor Android/iOS mobile app
const allowedOrigins = [
    process.env.FRONTEND_URL, // https://driveflowrupam.vercel.app
    process.env.CLOUDFLARE_FRONTEND_URL,
    'https://driveflowrupam.pages.dev',
    'https://driveflowrupam.vercel.app',
    'http://localhost', // Capacitor Android WebView
    'http://localhost:3000', // Local development
    'https://localhost', // Capacitor HTTPS variant
    'capacitor://localhost', // Capacitor iOS
    'ionic://localhost', // Ionic fallback
].filter(Boolean);
app.use((0, cors_1.default)({
    origin: (origin, callback) => {
        // Allow requests with no origin (mobile apps, curl, server-to-server)
        if (!origin)
            return callback(null, true);
        // Allow any localhost port (e.g. http://localhost:8080)
        if (/^https?:\/\/localhost(:\d+)?$/.test(origin))
            return callback(null, true);
        if (allowedOrigins.includes(origin))
            return callback(null, true);
        // Log blocked origin for debugging
        console.warn(`[CORS] Blocked origin: ${origin}`);
        return callback(new Error(`CORS: origin '${origin}' not allowed`));
    },
    credentials: true,
}));
app.use(express_1.default.json({ limit: '50mb' }));
app.use(express_1.default.urlencoded({ limit: '50mb', extended: true }));
app.use(sanitizeMiddleware_1.sanitizeNoSql);
app.use((req, res, next) => {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.url} | Origin: ${req.headers.origin || 'none'}`);
    next();
});
// Health check
app.get('/api/auth/health', async (_req, res) => {
    try {
        const isConnected = mongoose_1.default.connection.readyState === 1;
        if (isConnected && mongoose_1.default.connection.db) {
            await mongoose_1.default.connection.db.admin().ping();
            res.json({
                status: 'ok',
                database: 'connected',
                timestamp: new Date().toISOString()
            });
        }
        else {
            res.status(500).json({
                status: 'error',
                database: 'disconnected',
                timestamp: new Date().toISOString()
            });
        }
    }
    catch (error) {
        res.status(500).json({
            status: 'error',
            database: 'error',
            message: error.message,
            timestamp: new Date().toISOString()
        });
    }
});
// Routes
app.use('/api/auth', authLimiter, authRoutes_1.default);
app.use('/api/users', userRoutes_1.default);
app.use('/api/files', fileRoutes_1.default);
app.use('/api/notifications', notificationRoutes_1.default);
app.use('/api/ai', aiRoutes_1.default);
// Error Middleware
app.use(errorMiddleware_1.errorHandler);
const PORT = parseInt(process.env.PORT || '5000', 10);
app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on port ${PORT} across all network interfaces`);
});
//# sourceMappingURL=index.js.map