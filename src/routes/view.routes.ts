import { Router } from 'express';
import path from 'path';
import { clearCookies } from '../utils/clear-cookies.js';
import { envConfig } from '../config/env.config.js';

const router = Router();

router.get('/', (req, res) => {
    clearCookies(req, res);
    res.render('shell');
});

router.get('/__newtab', (_req, res) => {
    res.render('index');
});

router.get('/__browser-home', (_req, res) => {
    res.type('html').send('<!doctype html><title>Gateway</title>');
});

router.get('/__tg', (_req, res) => {
    res.set('Cache-Control', 'no-store').render('tg', {
        tgProjectRef: envConfig.tgProjectRef,
        tgAccessKey: envConfig.tgAccessKey
    });
});

router.get(/^\/apple-touch-icon(?:-precomposed)?\.png$/, (_req, res) => {
    res.sendFile(path.join(process.cwd(), 'public', 'icons', 'icon-adaptive-180.png'));
});

router.get('/manifest.webmanifest', (_req, res) => {
    res.type('application/manifest+json').send(JSON.stringify({
        name: 'GraphCalc',
        short_name: 'GraphCalc',
        start_url: '/',
        display: 'standalone',
        background_color: '#ffffff',
        theme_color: '#212121',
        icons: [
            { src: '/__static/icons/icon-adaptive-180.png?v=4', sizes: '180x180', type: 'image/png' },
            { src: '/__static/icons/icon-adaptive-512.png?v=4', sizes: '512x512', type: 'image/png', purpose: 'any' }
        ]
    }));
});

router.get('/proxy-sw.js', (_req, res) => {
    res.set({
        'Service-Worker-Allowed': '/',
        'Cache-Control': 'no-cache'
    });
    res.sendFile(path.join(process.cwd(), 'public', 'proxy-sw.js'));
});

router.get(/^\/k(?:\/.*)?$/, (_req, res) => {
    res.redirect(302, '/__tg');
});

export default router;
