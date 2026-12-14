import AMSCreateObjectResponse from "./AMSCreateObjectResponse";
import AMSFileInfo from "./AMSFileInfo";
import AMSViewStatusResponse from "./AMSViewStatusResponse";
import FileMetadata from "./FileMetadata";
import GlobalConfiguration from "./GlobalConfiguration";
import OmnichannelChatToken from "./OmnichannelChatToken";
import { AMSError } from "./AMSError";

enum AmsApiOperation {
    Create = "Create",
    Upload = "Upload"
}

enum DocumentTypes {
    CreateDocumentType = 'sharing/file',
    UploadDocumentType = 'original',
    CreateImageType = 'pish/image',
    UploadImageType = 'imgpsh'
}

enum HeadersName {
    Accept = 'Accept',
    AcceptEncoding = 'Accept-Encoding',
    BehaviorOverride = 'BehaviorOverride',
    Authorization = 'Authorization',
    ClientVersion = 'X-MS-Client-Version',
    ContentType = 'Content-Type'
}

enum MIMEType {
    applicationFormUrlEncoded = 'application/x-www-form-urlencoded',
    applicationJson = 'application/json'
}

enum AMSFileStatus {
    Expired = 'expired',
    Failed = 'failed',
    InProgress = 'in progress',
    Malware = 'malware',
    Ready = 'ready'
}

interface AMSHeaders {
    [HeadersName.Authorization]: string;
    [HeadersName.ClientVersion]: string;
    [HeadersName.ContentType]?: string;
    [HeadersName.Accept]?: string;
    [HeadersName.AcceptEncoding]?: string;
}

const defaultSupportedImagesMimeTypes = ["image/jpeg", "image/png", "image/gif", "image/heic", "image/webp"];

const patchChatToken = (chatToken: OmnichannelChatToken) => {
    // Temporary
    if (!chatToken.regionGTMS) {
        chatToken.regionGTMS = {
            ams: 'https://us-api.asm.skype.com'
        }
    }
}

// AMS host families. A view location on one of these hosts can receive the skype token even when its
// region differs from the AMS endpoint in the chat token.
const trustedAMSHostSuffixes = ['.asm.skype.com', '.asyncgw.teams.microsoft.com'];

// Sovereign AMS hosts (GCC and GCC High) are single hosts, so match them exactly.
const trustedAMSHosts = ['api.ams.gcc.teams.microsoft.com', 'api.ams.gov.teams.microsoft.us'];

// Strict parser that does not depend on URL, which React Native does not fully implement.
// It rejects userinfo, backslashes, percent-encoding, whitespace and other characters that
// a URL parser could read as a different host, so anything unusual fails closed.
const parseHttpOrigin = (url: string): { protocol: string, hostname: string, origin: string } | undefined => {
    const match = /^(https?):\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)*)(?::(\d{1,5}))?(?:[/?#]|$)/i.exec(url);
    if (!match) {
        return undefined;
    }

    const protocol = match[1].toLowerCase();
    const hostname = match[2].toLowerCase();
    const port = match[3] && match[3] !== (protocol === 'https' ? '443' : '80') ? `:${match[3]}` : '';
    return { protocol, hostname, origin: `${protocol}://${hostname}${port}` };
}

const isTrustedViewLocation = (viewLocation: string, chatToken: OmnichannelChatToken): boolean => {
    const view = typeof viewLocation === 'string' ? parseHttpOrigin(viewLocation) : undefined;
    if (!view) {
        return false;
    }

    const amsEndpoint = chatToken.amsEndpoint || chatToken.regionGTMS?.ams;
    const endpoint = typeof amsEndpoint === 'string' ? parseHttpOrigin(amsEndpoint) : undefined;
    if (endpoint && endpoint.origin === view.origin) {
        return true;
    }

    return view.origin === `https://${view.hostname}` && (
        trustedAMSHosts.includes(view.hostname) ||
        trustedAMSHostSuffixes.some((suffix) => view.hostname.endsWith(suffix))
    );
}

const createDefaultHeaders = (token: string): AMSHeaders => {
    return {
        [HeadersName.Authorization]: `skype_token ${token}`,
        [HeadersName.ClientVersion]: 'os=Windows; osVer=10; proc=Win32; lcid=en-us; deviceType=1; country=IN; clientName=swc; clientVer=912/0.106.0.34//swc'
    }
}

const defineSupportedImagesMimeTypes = (supportedImagesMimeTypes?: string[]) => {
    return (supportedImagesMimeTypes && supportedImagesMimeTypes.length > 0) ?
        supportedImagesMimeTypes :
        defaultSupportedImagesMimeTypes;
}

const defineTypeForOperation = (fileType: string, apiOperation: string, supportedImagesMimeTypes?: string[]) => {
    const mimeTypes = defineSupportedImagesMimeTypes(supportedImagesMimeTypes);

    if (mimeTypes.includes(fileType.toLowerCase())) {
        return apiOperation === AmsApiOperation.Create ? DocumentTypes.CreateImageType : DocumentTypes.UploadImageType;
    }

    return apiOperation === AmsApiOperation.Create ? DocumentTypes.CreateDocumentType : DocumentTypes.UploadDocumentType;
}

const getErrorMessage = (error: unknown, fallback: string): string => {
    if (typeof error === 'object' && error !== null && 'message' in error && typeof error.message === 'string') {
        return error.message || fallback;
    }

    return fallback;
}

const skypeTokenAuth = async (chatToken: OmnichannelChatToken): Promise<Response> => {
    GlobalConfiguration.debug && console.log(`[API][skypeTokenAuth]`);

    patchChatToken(chatToken);

    const url = `${chatToken.amsEndpoint || chatToken.regionGTMS?.ams}/v1/skypetokenauth`;

    const headers = {
        [HeadersName.Authorization]: `skype_token ${chatToken.token}`,
        [HeadersName.Accept]: MIMEType.applicationJson,
        [HeadersName.BehaviorOverride]: 'redirectAs404',
        [HeadersName.ContentType]: MIMEType.applicationFormUrlEncoded
    }

    const request = {
        headers,
        method: 'POST',
        body: `skypetoken=${chatToken.token}`
    }

    try {
        const response = await fetch(url, request);
        if (!response.ok) {
            throw new AMSError(`AMSAuth: ${response.status} ${response.statusText}`, url, undefined, response.status);
        }
        return response;
    } catch (error) {
        !GlobalConfiguration.silentError && console.log(error);
        if (error instanceof AMSError) {
            throw error;
        }
        throw new AMSError(getErrorMessage(error, 'AMSAuth'), url, error);
    }
}

const createObject = async (id: string, file: File, chatToken: OmnichannelChatToken, supportedImagesMimeTypes?: string[]): Promise<AMSCreateObjectResponse> => {
    GlobalConfiguration.debug && console.log(`[API][createObject]`);

    const permissions = {
        [id]: ['read']
    };
    const typeObject = defineTypeForOperation(file.type, AmsApiOperation.Create, supportedImagesMimeTypes);
    const body = {
        filename: file.name,
        permissions,
        type: typeObject
    };
    patchChatToken(chatToken);

    const url = `${chatToken.amsEndpoint || chatToken?.regionGTMS?.ams}/v1/objects`;
    const headers = {
        ...createDefaultHeaders(chatToken.token),
        [HeadersName.ContentType]: MIMEType.applicationJson
    };

    const request = {
        headers,
        method: 'POST',
        body: JSON.stringify(body),
        credentials: 'include'
    };

    try {
        const response = await fetch(url, request as any);  // eslint-disable-line @typescript-eslint/no-explicit-any
        if (!response.ok) {
            throw new AMSError(`AMSCreateObjectFailed: ${response.status} ${response.statusText}`, url, undefined, response.status);
        }
        const jsonResponse = await response.json();
        return jsonResponse; // returns document id
    } catch (error) {
        !GlobalConfiguration.silentError && console.log(error);
        if (error instanceof AMSError) {
            throw error;
        }
        throw new AMSError(getErrorMessage(error, 'AMSCreateObjectFailed'), url, error);
    }
}

const uploadDocument = async (documentId: string, file: File | AMSFileInfo, chatToken: OmnichannelChatToken, supportedImagesMimeTypes?: string[]): Promise<FileMetadata> => {
    GlobalConfiguration.debug && console.log(`[API][uploadDocument]`);

    patchChatToken(chatToken);

    const typeObject = defineTypeForOperation(file.type, AmsApiOperation.Upload, supportedImagesMimeTypes);
    const url = `${chatToken.amsEndpoint || chatToken?.regionGTMS?.ams}/v1/objects/${encodeURIComponent(documentId)}/content/${typeObject}`;
    const headers = {
        ...createDefaultHeaders(chatToken.token),
        [HeadersName.ContentType]: MIMEType.applicationFormUrlEncoded
    };

    const request = {
        headers,
        method: 'PUT',
        body: (file as any).data ? (file as AMSFileInfo).data : file as File  // eslint-disable-line @typescript-eslint/no-explicit-any
    };
    try {
        const response = await fetch(url, request as RequestInit);
        if (!response.ok) {
            throw new AMSError(`AMSUploadDocumentFailed: ${response.status} ${response.statusText}`, url, undefined, response.status);
        }
        const fileMetadata = {
            name: file.name,
            size: file.size,
            type: file.type,
            id: documentId,
            url,
            fileSharingProtocolType: 0 // AMSBasedFileSharing
        }
        return fileMetadata;
    } catch (error) {
        !GlobalConfiguration.silentError && console.log(error);
        if (error instanceof AMSError) {
            throw error;
        }
        throw new AMSError(getErrorMessage(error, 'AMSUploadDocumentFailed'), url, error);
    }
}

const getViewStatus = async (fileMetadata: FileMetadata, chatToken: OmnichannelChatToken, supportedImagesMimeTypes?: string[]): Promise<AMSViewStatusResponse> => {
    GlobalConfiguration.debug && console.log(`[API][getViewStatus]`);

    patchChatToken(chatToken);

    const url = `${chatToken.amsEndpoint || chatToken?.regionGTMS?.ams}/v1/objects/${encodeURIComponent(fileMetadata.id)}/views/${defineSupportedImagesMimeTypes(supportedImagesMimeTypes).includes(fileMetadata.type) ? 'imgpsh_fullsize_anim' : 'original'}/status`;

    const headers = createDefaultHeaders(chatToken.token);

    const request: any = {  // eslint-disable-line @typescript-eslint/no-explicit-any
        headers,
        method: 'GET',
    };

    try {
        const response = await fetch(url, request);
        if (!response.ok) {
            throw new AMSError(`AMSGetViewStatusFailed: ${response.status} ${response.statusText}`, url, undefined, response.status);
        }
        const jsonResponse = await response.json();

        const { content_state, view_state, view_location } = jsonResponse;

        if (!view_location) {
            throw new AMSError('view_location is empty', url, undefined, undefined, 'AMSViewLocationMissing');
        }

        if (view_state && view_state !== AMSFileStatus.Ready.toString()) {
            !GlobalConfiguration.silentError && console.error('view_state is not ready');
        }

        if (content_state === AMSFileStatus.Expired.toString()) {
            throw new AMSError('content_state is expired', url, undefined, undefined, 'AMSContentExpired');
        }

        return jsonResponse;
    } catch (error) {
        !GlobalConfiguration.silentError && console.log(error);
        if (error instanceof AMSError) {
            throw error;
        }
        throw new AMSError(getErrorMessage(error, 'AMSGetViewStatusFailed'), url, error);
    }
}

const getView = async (fileMetadata: FileMetadata, viewLocation: string, chatToken: OmnichannelChatToken, supportedImagesMimeTypes?: string[]): Promise<Blob> => {
    GlobalConfiguration.debug && console.log(`[API][getView]`);

    patchChatToken(chatToken);

    const url = viewLocation;

    if (!isTrustedViewLocation(url, chatToken)) {
        throw new AMSError('AMSGetViewFailed: view location is not a trusted AMS origin', typeof url === 'string' ? parseHttpOrigin(url)?.origin ?? '' : '');
    }

    const headers = createDefaultHeaders(chatToken.token);

    if (defineSupportedImagesMimeTypes(supportedImagesMimeTypes).includes(fileMetadata.type)) {
        headers[HeadersName.Accept] = 'image/webp,image/ *,*/*;q=0.8';
        headers[HeadersName.AcceptEncoding] = 'gzip, deflate, sdch, br';
    }

    const request: any = {  // eslint-disable-line @typescript-eslint/no-explicit-any
        headers,
        method: 'GET',
    };

    try {
        const response = await fetch(url, request);
        if (!response.ok) {
            throw new AMSError(`AMSGetViewFailed: ${response.status} ${response.statusText}`, url, undefined, response.status);
        }
        const blobResponse = await response.blob();
        return blobResponse;
    } catch (error) {
        !GlobalConfiguration.silentError && console.log(error);
        if (error instanceof AMSError) {
            throw error;
        }
        throw new AMSError(getErrorMessage(error, 'AMSGetViewFailed'), url, error);
    }
}

export default {
    skypeTokenAuth,
    createObject,
    uploadDocument,
    getViewStatus,
    getView
};
