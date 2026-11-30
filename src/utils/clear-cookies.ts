import type { Request, Response } from 'express';

export function clearCookies(req: Request, res: Response): void {
    res.set('Clear-Site-Data', '"cookies"').set('Cache-Control', 'no-store');
    let count = 0;
    let bytes = 0;
    for (const cookie of (req.headers.cookie ?? '').split(';')) {
        const separator = cookie.indexOf('=');
        const name = separator < 0 ? '' : cookie.slice(0, separator).trim();
        if (/^[!#$%&'*+\-.^_`|~\w]+$/.test(name)) {
            const size = Buffer.byteLength(name, 'utf8') + 100;
            if (count >= 20 || bytes + size > 4000) {
                res.set('X-Gateway-Cookies-Remaining', '1');
                break;
            }
            res.clearCookie(name, { path: '/', secure: name.startsWith('__Secure-') || name.startsWith('__Host-') });
            count++;
            bytes += size;
        }
    }
}
