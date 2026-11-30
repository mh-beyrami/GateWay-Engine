import type { Request, Response } from 'express';

export function clearCookies(req: Request, res: Response): void {
    res.set('Clear-Site-Data', '"cookies"').set('Cache-Control', 'no-store');
    for (const cookie of (req.headers.cookie ?? '').split(';')) {
        const separator = cookie.indexOf('=');
        const name = separator < 0 ? '' : cookie.slice(0, separator).trim();
        if (/^[!#$%&'*+\-.^_`|~\w]+$/.test(name)) {
            res.clearCookie(name, { path: '/', secure: name.startsWith('__Secure-') || name.startsWith('__Host-') });
        }
    }
}
