import { Router } from 'express';
import { clearCookies } from '../utils/clear-cookies.js';

const router = Router();

router.get('/', (req, res) => {
    clearCookies(req, res);
    res.render('shell');
});

router.get('/__newtab', (req, res) => {
    res.render('index');
});

export default router;
