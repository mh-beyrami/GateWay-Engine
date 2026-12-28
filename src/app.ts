import express from 'express';
import path from 'path';
import viewRoutes from './routes/view.routes.js';
import engineRoutes from './routes/engine.routes.js';
import { proxyHandler, validateProxyNavigation } from './proxy/proxy.handler.js';
import { errorHandler } from './middlewares/error.middleware.js';
import { envConfig } from './config/env.config.js';
import { isBlockedAdUrl } from './utils/ad-blocker.js';
import { isDocumentRequest, renderGatewayError } from './utils/gateway-error.js';

const app = express();

app.set('view engine', 'ejs');
app.set('views', path.join(process.cwd(), 'views'));

app.use('/__static', express.static(path.join(process.cwd(), 'public'), {
    maxAge: '7d',
    etag: true,
    setHeaders: (res, _filePath, _stat) => {
        if (res.req?.url?.includes('?v=')) {
            res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
        }
    }
}));

app.use('/__p', (req, res, next) => {
    const targetRaw = req.originalUrl.slice('/__p/'.length);
    if (isBlockedAdUrl(targetRaw)) {
        const dest = req.get('sec-fetch-dest') || '';
        const accept = (req.get('accept') || '').toLowerCase();
        if (dest === 'script' || /\.js(?:[?#]|$)/i.test(targetRaw)) {
            return res.status(200).type('application/javascript').send('/* blocked */');
        }
        if (accept.includes('xml') || /vast|vmap|\.xml(?:[?#]|$)/i.test(targetRaw)) {
            return res.status(200).type('application/xml').send('<?xml version="1.0" encoding="UTF-8"?><VAST version="3.0"/>');
        }
        return res.status(204).end();
    }
    next();
}, validateProxyNavigation, proxyHandler);

app.use((req, res, next) => {
    const referer = req.headers.referer || '';
    let targetOrigin = '';

    if (referer.includes('/__p/')) {
        const match = referer.match(/\/__p\/(https?:\/\/[^\/\s?#]+)/);
        if (match) targetOrigin = match[1];
    }

    if (!targetOrigin && req.path === '/' && req.query.q) {
        targetOrigin = new URL(envConfig.defaultEngine).origin;
    }

    const isSystemRoute =
        req.path.startsWith('/__engine') ||
        req.path.startsWith('/__newtab') ||
        req.path.startsWith('/__browser-home') ||
        req.path.startsWith('/__static') ||
        req.path.startsWith('/__tg') ||
        req.path === '/manifest.webmanifest' ||
        req.path.startsWith('/apple-touch-icon') ||
        req.path === '/proxy-sw.js';

    if (targetOrigin && !isSystemRoute && !req.originalUrl.startsWith('/__p/')) {
        return res.redirect(307, `/__p/${targetOrigin}${req.originalUrl}`);
    }

    next();
});

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

app.use('/', viewRoutes);
app.use('/__engine', engineRoutes);

app.use((req, res, next) => {
    if (!isDocumentRequest(req)) return next();
    renderGatewayError(res, 404, {
        title: 'این صفحه در Gateway پیدا نشد',
        description: 'آدرس به Gateway رسید، اما چنین صفحه‌ای در برنامه وجود ندارد.',
        hint: 'به صفحهٔ شروع Gateway برگرد و آدرس سایت را دوباره وارد کن.',
        code: 'GATEWAY_HTTP_404'
    });
});

app.use(errorHandler);

export default app;
