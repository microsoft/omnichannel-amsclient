/**
 * Redacts known AMS paths and omits unrecognized URLs instead of exposing file identifiers.
 */
const sanitizeRequestPath = (url?: string): string => {
    if (!url) {
        return '';
    }

    const path = url.split(/[?#]/)[0];
    if (path.includes('\\')) {
        return '';
    }
    if (/[\u0000-\u001F\u007F]/.test(path)) { // eslint-disable-line no-control-regex
        return '';
    }

    let parsed: URL;
    try {
        parsed = new URL(path);
    } catch {
        return '';
    }

    if (!/^https?:$/.test(parsed.protocol) || parsed.username || parsed.password) {
        return '';
    }

    const knownPath = /^\/v1\/(?:skypetokenauth|objects(?:\/[^/]+\/(?:content\/(?:imgpsh|original)|views\/(?:imgpsh_fullsize_anim|original)(?:\/status)?))?)$/;
    return knownPath.test(parsed.pathname)
        ? parsed.origin + parsed.pathname.replace(/\/objects\/[^/]+/, '/objects/{id}') : '';
};

export default sanitizeRequestPath;