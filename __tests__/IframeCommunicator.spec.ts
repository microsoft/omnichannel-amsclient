/**
 * @jest-environment jsdom
 */

import API from "../src/API";
import { AMSError } from "../src/AMSError";
import AMSLogger from "../src/AMSLogger";
import FramedClient, { LoadIframeState } from "../src/FramedClient";
import FramedlessClient from "../src/FramedlessClient";
import IframeCommunicator from "../src/IframeCommunicator";
import PostMessageEventName from "../src/PostMessageEventName";
import PostMessageEventStatus from "../src/PostMessageEventStatus";
import PostMessageEventType from "../src/PostMessageEventType";

describe('IframeCommunicator', () => {
    const clientId = 'clientId';
    const chatToken = { chatId: 'chatId', token: 'token' };
    const fileMetadata = { fileSharingProtocolType: 0, id: 'id', name: 'name.txt', size: 0, type: 'text/plain', url: 'url' };
    const file = new File([""], "filename.txt", { type: 'text/plain' });

    const cases: [PostMessageEventName, keyof typeof API, Record<string, unknown>][] = [
        [PostMessageEventName.SkypeTokenAuth, 'skypeTokenAuth', {}],
        [PostMessageEventName.CreateObject, 'createObject', { id: 'id', file }],
        [PostMessageEventName.UploadDocument, 'uploadDocument', { documentId: 'id', file }],
        [PostMessageEventName.GetViewStatus, 'getViewStatus', { fileMetadata }],
        [PostMessageEventName.GetView, 'getView', { fileMetadata, viewLocation: 'viewLocation' }]
    ];

    beforeEach(() => {
        jest.restoreAllMocks();
        jest.spyOn(console, 'log').mockImplementation(() => {});
    });

    it.each([
        ['framed', 'native'], ['framedless', 'native'],
        ['framed', 'unknown-path'], ['framedless', 'unknown-path'],
        ['framed', 'backslash'], ['framedless', 'backslash'],
        ['framed', 'encoded-embedded-upper'], ['framedless', 'encoded-embedded-upper'],
        ['framed', 'encoded-embedded-lower'], ['framedless', 'encoded-embedded-lower'],
        ['framed', 'encoded-leading-upper'], ['framedless', 'encoded-leading-upper'],
        ['framed', 'encoded-leading-lower'], ['framedless', 'encoded-leading-lower'],
        ['framed', 'missing-view'], ['framedless', 'missing-view'],
        ['framed', 'expired'], ['framedless', 'expired'],
        ['framed', 'native-missing-view'], ['framedless', 'native-missing-view'],
        ['framed', 'native-expired'], ['framedless', 'native-expired'],
        ['framed', 'non-string'], ['framedless', 'non-string'],
        ['framed', 'foreign-host'], ['framedless', 'foreign-host']
    ] as const)('%s %s failure redacts response details and telemetry', async (mode, failureKind) => {
        const telemetry = jest.fn();
        const logger = new AMSLogger({ logClientSdkTelemetryEvent: telemetry });
        const client = mode === 'framed' ? new FramedClient(logger) : new FramedlessClient(logger);
        const replies: unknown[] = [];
        if (client instanceof FramedClient) {
            client['loadIframeState'] = LoadIframeState.Loaded;
            const communicator = new IframeCommunicator(client['clientId']);
            communicator.enableTelemetry();
            client['targetWindow'] = window;
            jest.spyOn(window, 'postMessage').mockImplementation((data: unknown) => {
                void communicator.handleEvent({ data } as MessageEvent);
            });
            jest.spyOn(communicator, 'postMessage').mockImplementation((eventType, eventName, data, eventStatus) => {
                replies.push(data);
                void client.handleEvent({
                    origin: window.location.origin, source: window,
                    data: { clientId: client['clientId'], eventType, eventName, eventStatus, ...data }
                } as unknown as MessageEvent);
            });
        }
        const viewLocations = {
            native: 'https://us-api.asm.skype.com/v1/objects/synthetic-object-id/views/original?sig=synthetic-secret',
            'unknown-path': 'https://us-api.asm.skype.com/view/synthetic-object-id?sig=synthetic-secret',
            backslash: 'https://us-api.asm.skype.com/v1/objects\\synthetic-secret?sig=synthetic-secret',
            'encoded-embedded-upper': 'https://us-api.asm.skype.com/v1/objects%5Csynthetic-secret',
            'encoded-embedded-lower': 'https://us-api.asm.skype.com/v1/objects%5csynthetic-secret',
            'encoded-leading-upper': 'https://us-api.asm.skype.com/%5Csynthetic-secret/v1/objects',
            'encoded-leading-lower': 'https://us-api.asm.skype.com/%5csynthetic-secret/v1/objects',
            'missing-view': 'https://us-api.asm.skype.com/view/synthetic-object-id',
            expired: 'https://us-api.asm.skype.com/view/synthetic-object-id',
            'native-missing-view': 'https://us-api.asm.skype.com/view/synthetic-object-id',
            'native-expired': 'https://us-api.asm.skype.com/view/synthetic-object-id',
            'foreign-host': 'https://attacker.example/v1/objects/synthetic-object-id/views/original?sig=synthetic-secret',
            'non-string': {} as unknown as string
        };
        const viewLocation = viewLocations[failureKind];
        const reasonCollision = failureKind.startsWith('native-');
        const nativeFailure = failureKind === 'native' || failureKind === 'non-string' || failureKind === 'foreign-host' || reasonCollision || failureKind.startsWith('encoded-');
        const reason = failureKind === 'missing-view' ? 'AMSViewLocationMissing'
            : failureKind === 'expired' ? 'AMSContentExpired' : undefined;
        global.fetch = reason
            ? jest.fn().mockResolvedValue({ ok: true, json: async () => ({
                view_location: failureKind === 'missing-view' ? '' : viewLocation,
                content_state: 'expired', view_state: 'ready'
            }) })
            : nativeFailure
            ? jest.fn().mockRejectedValue(new TypeError(reasonCollision
                ? failureKind === 'native-expired' ? 'content_state is expired' : 'view_location is empty'
                : `Failed to fetch ${viewLocation}`))
            : jest.fn().mockResolvedValue({ ok: false, status: 401, statusText: 'Unauthorized' });
        let failure: unknown;
        try {
            if (reason || reasonCollision) {
                await client.getViewStatus(fileMetadata, chatToken);
            } else {
                await client.getView(fileMetadata, viewLocation, chatToken);
            }
        } catch (error) {
            failure = error;
        }
        const requestUrl = reason || reasonCollision ? 'https://us-api.asm.skype.com/v1/objects/{id}/views/original/status'
            : failureKind === 'native'
            ? 'https://us-api.asm.skype.com/v1/objects/{id}/views/original' : '';
        expect(failure).toMatchObject({ message: reason || reasonCollision ? 'getViewStatus' : 'getView' });
        if (!reason && !reasonCollision) {
            if (failureKind === 'non-string' || failureKind === 'foreign-host') {
                expect(global.fetch).not.toHaveBeenCalled();
            } else {
                expect(global.fetch).toHaveBeenCalledTimes(1);
            }
        }
        if (reason) {
            expect(failure).toHaveProperty('reason', reason);
        } else {
            expect(failure).not.toHaveProperty('reason');
        }
        if (failureKind !== 'native' && !reason && !reasonCollision) {
            expect(failure).not.toHaveProperty('requestUrl');
        }
        expect(telemetry).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
            Event: reason || reasonCollision ? 'AMSGetViewStatusFailed' : 'AMSGetViewFailed', RequestPath: requestUrl,
            ExceptionDetails: reason || (nativeFailure ? 'AMS operation failed' : 'AMS operation failed: 401')
        }));
        const serialized = JSON.stringify({ failure, replies, telemetry: telemetry.mock.calls });
        expect(serialized).not.toContain('synthetic-object-id');
        expect(serialized).not.toContain('synthetic-secret');
        if (client instanceof FramedClient) {
            expect(client['requestCallbacks']).toEqual({});
        }
    });

    it.each([
        ['framed', 200], ['framed', 401], ['framed', 404], ['framed', 500],
        ['framedless', 200], ['framedless', 401], ['framedless', 404], ['framedless', 500]
    ] as const)('%s HTTP %s after a passed scan preserves the transport outcome', async (mode, status) => {
        const client = mode === 'framed' ? new FramedClient() : new FramedlessClient();
        if (client instanceof FramedClient) {
            client['loadIframeState'] = LoadIframeState.Loaded;
            const communicator = new IframeCommunicator(client['clientId']);
            client['targetWindow'] = window;
            jest.spyOn(window, 'postMessage').mockImplementation((data: unknown) => {
                void communicator.handleEvent({ data } as MessageEvent);
            });
            jest.spyOn(communicator, 'postMessage').mockImplementation((eventType, eventName, data, eventStatus) => {
                void client.handleEvent({
                    origin: window.location.origin,
                    source: window,
                    data: { clientId: client['clientId'], eventType, eventName, eventStatus, ...data }
                } as unknown as MessageEvent);
            });
        }
        const blob = new Blob(['fixture image'], { type: 'image/png' });
        const readBlob = jest.fn().mockResolvedValue(blob);
        global.fetch = jest.fn()
            .mockResolvedValueOnce({
                ok: true,
                json: async () => ({
                    view_state: 'ready', content_state: 'ready',
                    view_location: 'https://us-api.asm.skype.com/v1/objects/object-id/views/original',
                    scan: { status: 'passed' }
                })
            })
            .mockResolvedValueOnce({ ok: status === 200, status, statusText: 'fixture', blob: readBlob });
        const view = await client.getViewStatus(fileMetadata, chatToken);
        if (!view) throw new Error('Expected a view status response');
        expect(view).toMatchObject({ scan: { status: 'passed' } });
        const result = client.getView(fileMetadata, view.view_location, chatToken);

        if (status === 200) {
            await expect(result).resolves.toBe(blob);
            expect(blob.type).toBe('image/png');
            expect(readBlob).toHaveBeenCalledTimes(1);
        } else {
            await expect(result).rejects.toMatchObject({
                message: 'getView', status,
                requestUrl: 'https://us-api.asm.skype.com/v1/objects/{id}/views/original'
            });
            expect(readBlob).not.toHaveBeenCalled();
        }
        expect(fetch).toHaveBeenCalledTimes(2);
        if (client instanceof FramedClient) {
            expect(client['requestCallbacks']).toEqual({});
        }
    });

    it.each(cases)('%s failure should reply with requestId and HTTP status', async (eventName, apiName, request) => {
        const communicator = new IframeCommunicator(clientId);
        const postMessage = jest.spyOn(communicator, 'postMessage').mockImplementation(() => {});
        jest.spyOn(API, apiName).mockRejectedValue(new AMSError('AMS failed: 401 Unauthorized', 'https://ams/v1/objects', undefined, 401));

        await communicator.handleEvent({
            data: { clientId, runtimeId: 'runtimeId', requestId: 'requestId', eventType: PostMessageEventType.Request, eventName, replyOnFailure: true, chatToken, ...request }
        } as any);

        expect(postMessage).toHaveBeenCalledWith(
            PostMessageEventType.Response,
            eventName,
            expect.objectContaining({
                requestId: 'requestId',
                eventStatus: PostMessageEventStatus.Failure,
                error: expect.objectContaining({ status: 401 })
            }),
            PostMessageEventStatus.Failure
        );
    });

    it.each(cases)('%s failure from a legacy parent keeps its existing reply shape', async (eventName, apiName, request) => {
        const communicator = new IframeCommunicator(clientId);
        const postMessage = jest.spyOn(communicator, 'postMessage').mockImplementation(() => {});
        jest.spyOn(API, apiName).mockRejectedValue(new AMSError('AMS failed: 401 Unauthorized', 'https://ams/v1/objects', undefined, 401));

        await communicator.handleEvent({
            data: { clientId, runtimeId: 'runtimeId', requestId: 'requestId', eventType: PostMessageEventType.Request, eventName, chatToken, ...request }
        } as any);

        const isView = eventName === PostMessageEventName.GetViewStatus || eventName === PostMessageEventName.GetView;
        expect(postMessage).toHaveBeenCalledWith(
            PostMessageEventType.Response,
            eventName,
            isView ? {} : expect.objectContaining({ requestId: 'requestId', eventStatus: PostMessageEventStatus.Failure }),
            PostMessageEventStatus.Failure
        );
    });

    it.each(cases.slice(3))('%s failure round trip rejects with status instead of resolving file data', async (eventName, apiName, request) => {
        const client = new FramedClient();
        const sendRequest = jest.fn();
        (client as any).targetWindow = window;
        jest.spyOn(window, 'postMessage').mockImplementation(sendRequest as any);
        const resolve = jest.fn();
        const reject = jest.fn();

        client.postMessage(PostMessageEventType.Request, eventName, { chatToken, ...request }, resolve, reject);

        const requestData = sendRequest.mock.calls[0][0];
        const communicator = new IframeCommunicator(requestData.clientId);
        const sendResponse = jest.spyOn(communicator, 'postMessage').mockImplementation(() => {});
        jest.spyOn(API, apiName).mockRejectedValue(new AMSError('AMS failed: 401 Unauthorized', 'https://ams/v1/objects/object-id/views/original?secret=value', undefined, 401));

        await communicator.handleEvent({ data: requestData } as MessageEvent);
        const [eventType, responseEventName, data, eventStatus] = sendResponse.mock.calls[0];
        await client.handleEvent({
            origin: window.location.origin,
            source: window,
            data: { clientId: requestData.clientId, eventType, eventName: responseEventName, eventStatus, ...data }
        } as unknown as MessageEvent);

        expect(resolve).not.toHaveBeenCalled();
        expect(reject).toHaveBeenCalledTimes(1);
        expect(reject.mock.calls[0][0]).toMatchObject({
            message: apiName,
            status: 401,
            requestUrl: 'https://ams/v1/objects/{id}/views/original'
        });
        expect((client as any).requestCallbacks).toEqual({});
    });
});
