/**
 * Redacts known AMS paths and omits unrecognized URLs instead of exposing file identifiers.
 */
const sanitizeRequestPath = (url?: string): string => {
    if (!url || url.includes('\\')) {
        return '';
    }

    const path = url.split(/[?#]/)[0];
    const knownPath = /^https?:\/\/[^/?#@\s]+\/v1\/(?:skypetokenauth|objects(?:\/[^/?#\s]+\/(?:content\/(?:imgpsh|original)|views\/(?:imgpsh_fullsize_anim|original)(?:\/status)?))?)$/;
    return knownPath.test(path) ? path.replace(/\/objects\/[^/]+/, '/objects/{id}') : '';
};

export default sanitizeRequestPath;