import crypto from 'node:crypto';
import { config } from '../config/env.js';
function base64UrlEncode(input) {
    return Buffer.from(input)
        .toString('base64')
        .replace(/=/g, '')
        .replace(/\+/g, '-')
        .replace(/\//g, '_');
}
function base64UrlDecode(input) {
    const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
    return Buffer.from(padded, 'base64').toString('utf-8');
}
export function signSandboxJwt(payload, expiresInSeconds = 3600) {
    const now = Math.floor(Date.now() / 1000);
    const fullPayload = {
        ...payload,
        iat: now,
        exp: now + expiresInSeconds,
    };
    const headerSegment = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
    const payloadSegment = base64UrlEncode(JSON.stringify(fullPayload));
    const signingInput = `${headerSegment}.${payloadSegment}`;
    const signature = crypto
        .createHmac('sha256', config.auth.jwtSecret)
        .update(signingInput)
        .digest();
    return `${signingInput}.${base64UrlEncode(signature)}`;
}
export function verifySandboxJwt(token) {
    const parts = token.split('.');
    if (parts.length !== 3)
        return null;
    const [headerSegment, payloadSegment, signatureSegment] = parts;
    const signingInput = `${headerSegment}.${payloadSegment}`;
    const expectedSig = base64UrlEncode(crypto.createHmac('sha256', config.auth.jwtSecret).update(signingInput).digest());
    const sigBuf = Buffer.from(signatureSegment);
    const expectedBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
        return null;
    }
    try {
        const claims = JSON.parse(base64UrlDecode(payloadSegment));
        const now = Math.floor(Date.now() / 1000);
        if (!claims.sub || !claims.role || !Array.isArray(claims.allowed_child_ids)) {
            return null;
        }
        if (typeof claims.exp !== 'number' || claims.exp < now) {
            return null;
        }
        return claims;
    }
    catch {
        return null;
    }
}
export async function requireParentAuth(c, next) {
    if (!config.auth.enforceJwt) {
        c.set('parentClaims', {
            sub: 'P-001',
            role: 'parent',
            allowed_child_ids: ['CH-001'],
            iat: Math.floor(Date.now() / 1000),
            exp: Math.floor(Date.now() / 1000) + 3600,
        });
        return next();
    }
    const authHeader = c.req.header('authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return c.json({ error: 'Autentikasi diperlukan: header Authorization Bearer JWT tidak ditemukan' }, 401);
    }
    const token = authHeader.slice('Bearer '.length).trim();
    const claims = verifySandboxJwt(token);
    if (!claims) {
        return c.json({ error: 'Token JWT tidak valid atau sudah kedaluwarsa' }, 401);
    }
    if (claims.role !== 'parent') {
        return c.json({ error: 'Akses ditolak (403 Forbidden): endpoint khusus peran orang tua' }, 403);
    }
    c.set('parentClaims', claims);
    return next();
}
