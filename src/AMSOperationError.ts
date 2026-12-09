import { AMSError } from "./AMSError";
import sanitizeRequestPath from "./utils/sanitizeRequestPath";

/**
 * Error thrown by FramedClient and FramedlessClient operations.
 * `message` is the operation name (for example 'createObject') to stay compatible with earlier versions.
 * `status` is the HTTP status code returned by AMS, when one was received.
 * `requestUrl` has object ids, query strings and fragments removed so it is safe to log.
 */
export interface AMSOperationError extends Error {
    status?: number;
    requestUrl?: string;
    reason?: 'AMSViewLocationMissing' | 'AMSContentExpired';
}

export interface AMSOperationErrorDetails {
    message?: string;
    status?: number;
    requestUrl?: string;
    reason?: AMSOperationError['reason'];
}

export const extractErrorDetails = (error: unknown): AMSOperationErrorDetails => {
    const details: AMSOperationErrorDetails = {
        message: 'AMS operation failed'
    };

    if (error instanceof AMSError) {
        if (error.message === 'view_location is empty') {
            details.reason = 'AMSViewLocationMissing';
        } else if (error.message === 'content_state is expired') {
            details.reason = 'AMSContentExpired';
        }
        if (details.reason) {
            details.message = details.reason;
        }
        details.requestUrl = sanitizeRequestPath(error.requestUrl);
        if (typeof error.status === 'number') {
            details.status = error.status;
            details.message += `: ${error.status}`;
        }
    }

    return details;
};

export const createOperationError = (operation: string, details?: AMSOperationErrorDetails): AMSOperationError => {
    const operationError: AMSOperationError = new Error(operation);

    if (details?.reason === 'AMSViewLocationMissing' || details?.reason === 'AMSContentExpired') {
        operationError.reason = details.reason;
    }
    if (typeof details?.status === 'number') {
        operationError.status = details.status;
    }

    if (details?.requestUrl) {
        // Sanitized again because framed details can come from a different iframe build.
        const requestUrl = sanitizeRequestPath(details.requestUrl);
        if (requestUrl) {
            operationError.requestUrl = requestUrl;
        }
    }

    return operationError;
};
