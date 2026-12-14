/**
 * @jest-environment jsdom
 */

import FramedClient, { LoadIframeState } from "../src/FramedClient";
import createAMSClient from "../src/createAMSClient";
import PostMessageEventName from "../src/PostMessageEventName";
import PostMessageEventStatus from "../src/PostMessageEventStatus";
import PostMessageEventType from "../src/PostMessageEventType";
import platform from "../src/utils/platform";


describe('FramedClient', () => {

    beforeEach(() => {
        jest.clearAllMocks();
    });

    it.each([
        ['https://oc-cdn-public.azureedge.net/livechatwidget/amsclient', require('../package.json').version],
        ['https://oc-cdn-ocprod.azureedge.net/livechatwidget/amsclient', require('../package.json').version],
        ['https://custom.example.com/ams', require('../package.json').version],
    ])('loads the iframe from %s with version %s', async (baseUrl, version) => {
        const client = new FramedClient(undefined, { baseUrl, multiClient: true });
        const loading = (client as any).loadIframe();
        const iframe = document.getElementById((client as any).iframeId) as HTMLIFrameElement;
        expect(iframe.src).toContain(`${baseUrl}/${version}/iframe.html?`);
        expect(iframe.src).not.toContain('/latest/');
        window.dispatchEvent(new MessageEvent('message', {
            origin: new URL(baseUrl).origin,
            source: iframe.contentWindow,
            data: { clientId: (client as any).clientId, eventType: PostMessageEventType.Response,
                eventName: PostMessageEventName.IframeLoaded, eventStatus: PostMessageEventStatus.Success }
        }));
        await loading;
        client.dispose();
    });

    it('rejects a loaded iframe that does not send its handshake and reports telemetry', async () => {
        jest.useFakeTimers();
        const baseUrl = 'https://oc-cdn-public.azureedge.net/livechatwidget/amsclient';
        const logger = { log: jest.fn() };
        const client = new FramedClient(logger as any, { baseUrl, multiClient: true });
        const loading = (client as any).loadIframe();
        const iframe = document.getElementById((client as any).iframeId) as HTMLIFrameElement;
        const result = expect(loading).rejects.toThrow(`${baseUrl}/${require('../package.json').version}/iframe.html did not complete the handshake`);
        iframe.dispatchEvent(new Event('load'));
        jest.advanceTimersByTime(10000);
        await result;
        expect(logger.log).toHaveBeenCalledWith(expect.anything(), expect.anything(),
            expect.objectContaining({ ExceptionDetails: expect.stringContaining('did not complete the handshake') }));
        expect(document.getElementById(iframe.id)).toBeNull();
        jest.useRealTimers();
    });

    it.each(['origin', 'source', 'clientId'])('ignores a handshake with the wrong %s until setup times out', async (wrongField) => {
        jest.useFakeTimers();
        const baseUrl = 'https://oc-cdn-public.azureedge.net/livechatwidget/amsclient';
        const client = new FramedClient(undefined, { baseUrl, multiClient: true });
        const loading = client.setup();
        const settled = jest.fn();
        void loading.then(settled, settled);
        const iframe = document.getElementById((client as any).iframeId) as HTMLIFrameElement;
        const result = expect(loading).rejects.toThrow('did not complete the handshake within 10000ms');

        try {
            window.dispatchEvent(new MessageEvent('message', {
                origin: wrongField === 'origin' ? 'https://other.example.com' : new URL(baseUrl).origin,
                source: wrongField === 'source' ? window : iframe.contentWindow,
                data: {
                    clientId: wrongField === 'clientId' ? 'another-client' : (client as any).clientId,
                    eventType: PostMessageEventType.Response,
                    eventName: PostMessageEventName.IframeLoaded,
                    eventStatus: PostMessageEventStatus.Success
                }
            }));
            await Promise.resolve();
            await Promise.resolve();
            expect(settled).not.toHaveBeenCalled();
            jest.advanceTimersByTime(10000);
            await result;
        } finally {
            client.dispose();
            jest.useRealTimers();
        }
    });

    it('does not retain an untrusted source when setup times out', async () => {
        jest.useFakeTimers();
        const baseUrl = 'https://oc-cdn-public.azureedge.net/livechatwidget/amsclient';
        const client = new FramedClient(undefined, { baseUrl, multiClient: true });
        const loading = client.setup();
        const result = expect(loading).rejects.toThrow('did not complete the handshake');
        try {
            window.dispatchEvent(new MessageEvent('message', {
                origin: new URL(baseUrl).origin,
                source: window,
                data: { clientId: (client as any).clientId, eventType: PostMessageEventType.Response,
                    eventName: PostMessageEventName.IframeLoaded, eventStatus: PostMessageEventStatus.Success }
            }));
            const targetWasUnset = (client as any).targetWindow === undefined;
            jest.advanceTimersByTime(10000);
            await result;
            expect(targetWasUnset).toBe(true);
            expect((client as any).targetWindow === undefined).toBe(true);
        } finally {
            client.dispose();
            jest.useRealTimers();
        }
    });

    it('clears a stale target when the iframe fails to load', async () => {
        const client = new FramedClient(undefined, { baseUrl: 'https://example.test/ams', multiClient: true });
        const loading = client.setup();
        const iframe = document.getElementById((client as any).iframeId) as HTMLIFrameElement;
        (client as any).targetWindow = window;
        iframe.dispatchEvent(new Event('error'));
        await expect(loading).rejects.toThrow('failed to load');
        expect((client as any).targetWindow === undefined).toBe(true);
        client.dispose();
    });

    it('ignores responses from another window after a successful handshake', async () => {
        const baseUrl = 'https://oc-cdn-public.azureedge.net/livechatwidget/amsclient';
        const client = new FramedClient(undefined, { baseUrl, multiClient: true });
        const loading = client.setup();
        const iframe = document.getElementById((client as any).iframeId) as HTMLIFrameElement;
        const iframeWindow = iframe.contentWindow;
        const clientId = (client as any).clientId;
        window.dispatchEvent(new MessageEvent('message', {
            origin: new URL(baseUrl).origin, source: iframeWindow,
            data: { clientId, eventType: PostMessageEventType.Response,
                eventName: PostMessageEventName.IframeLoaded, eventStatus: PostMessageEventStatus.Success }
        }));
        await loading;
        const resolve = jest.fn();
        (client as any).requestCallbacks['request'] = { resolve, reject: jest.fn() };
        window.dispatchEvent(new MessageEvent('message', {
            origin: new URL(baseUrl).origin, source: window,
            data: { clientId, requestId: 'request', eventType: PostMessageEventType.Response,
                eventName: PostMessageEventName.GetViewStatus, response: {} }
        }));
        expect((client as any).targetWindow === iframeWindow).toBe(true);
        expect(resolve).not.toHaveBeenCalled();
        client.dispose();
    });

    it('loads the installed version on the default CDN when no base URL is supplied', async () => {
        const loading = createAMSClient({ framedMode: true, multiClient: true });
        const iframe = document.querySelector('iframe') as HTMLIFrameElement;
        const url = new URL(iframe.src);
        expect(url.pathname).toBe(`/livechatwidget/amsclient/${require('../package.json').version}/iframe.html`);
        expect(url.origin).toBe('https://oc-cdn-ocprod.azureedge.net');
        window.dispatchEvent(new MessageEvent('message', {
            origin: url.origin,
            source: iframe.contentWindow,
            data: { clientId: url.searchParams.get('clientId'), eventType: PostMessageEventType.Response,
                eventName: PostMessageEventName.IframeLoaded, eventStatus: PostMessageEventStatus.Success }
        }));
        const client = await loading;
        expect(client).toBeInstanceOf(FramedClient);
        if (client instanceof FramedClient) client.dispose();
    });

    it('rejects an iframe error and can retry the same exact version', async () => {
        const baseUrl = 'https://oc-cdn-public.azureedge.net/livechatwidget/amsclient';
        const client = new FramedClient(undefined, { baseUrl, multiClient: true });
        const handleEvent = jest.spyOn(client, 'handleEvent');
        const loading = client.setup();
        const iframe = document.getElementById((client as any).iframeId) as HTMLIFrameElement;
        iframe.dispatchEvent(new Event('error'));
        const message = `${baseUrl}/${require('../package.json').version}/iframe.html failed to load`;
        await expect(loading).rejects.toThrow(message);
        const retry = client.setup();
        const retryIframe = document.getElementById((client as any).iframeId) as HTMLIFrameElement;
        expect(retryIframe.src).toContain(`${baseUrl}/${require('../package.json').version}/iframe.html?`);
        window.dispatchEvent(new MessageEvent('message', {
            origin: new URL(baseUrl).origin,
            source: retryIframe.contentWindow,
            data: { clientId: (client as any).clientId, eventType: PostMessageEventType.Response,
                eventName: PostMessageEventName.IframeLoaded, eventStatus: PostMessageEventStatus.Success }
        }));
        await expect(retry).resolves.toBeUndefined();
        expect(handleEvent).toHaveBeenCalledTimes(1);
        client.dispose();
        window.dispatchEvent(new MessageEvent('message', { data: { clientId: (client as any).clientId } }));
        expect(handleEvent).toHaveBeenCalledTimes(1);
        const afterDispose = client.setup();
        const newIframe = document.getElementById((client as any).iframeId) as HTMLIFrameElement;
        window.dispatchEvent(new MessageEvent('message', {
            origin: new URL(baseUrl).origin,
            source: newIframe.contentWindow,
            data: { clientId: (client as any).clientId, eventType: PostMessageEventType.Response,
                eventName: PostMessageEventName.IframeLoaded, eventStatus: PostMessageEventStatus.Success }
        }));
        await expect(afterDispose).resolves.toBeUndefined();
        expect(handleEvent).toHaveBeenCalledTimes(2);
        client.dispose();
        handleEvent.mockRestore();
    });

    it('rejects a second default client without removing the first client iframe', async () => {
        const first = new FramedClient();
        const second = new FramedClient();
        const loading = first.setup();
        const iframe = document.getElementById((first as any).iframeId) as HTMLIFrameElement;
        const firstResult = expect(loading).rejects.toThrow('was disposed before the handshake');
        await expect(second.setup()).rejects.toThrow('iframe ID is already in use');
        second.dispose();
        expect(document.getElementById(iframe.id)).toBe(iframe);
        first.dispose();
        await firstResult;
    });

    it('accepts responses only from the authenticated iframe origin and client', async () => {
        const baseUrl = 'https://oc-cdn-public.azureedge.net/livechatwidget/amsclient';
        const client = new FramedClient(undefined, { baseUrl, multiClient: true });
        const loading = client.setup();
        const iframe = document.getElementById((client as any).iframeId) as HTMLIFrameElement;
        const clientId = (client as any).clientId;
        const source = iframe.contentWindow;
        const origin = new URL(baseUrl).origin;
        window.dispatchEvent(new MessageEvent('message', {
            origin, source,
            data: { clientId, eventType: PostMessageEventType.Response,
                eventName: PostMessageEventName.IframeLoaded, eventStatus: PostMessageEventStatus.Success }
        }));
        await loading;
        const resolve = jest.fn();
        (client as any).requestCallbacks['request'] = { resolve, reject: jest.fn() };
        const data = { clientId, requestId: 'request', eventType: PostMessageEventType.Response,
            eventName: PostMessageEventName.GetViewStatus, eventStatus: PostMessageEventStatus.Success, response: {} };
        await client.handleEvent(new MessageEvent('message', { origin: `${origin}.evil.example`, source, data }));
        await client.handleEvent(new MessageEvent('message', { origin, source, data: { ...data, clientId: 'another-client' } }));
        expect(resolve).not.toHaveBeenCalled();
        await client.handleEvent(new MessageEvent('message', { origin, source, data }));
        expect(resolve).toHaveBeenCalledTimes(1);
        client.dispose();
    });

    it('FramedClient.setup() should call loadIframe()', async () => {
        const client = new FramedClient();

        (client as any).loadIframe = jest.fn();

        await client.setup();

        expect((client as any).loadIframe).toHaveBeenCalledTimes(1);
    });

    it('FramedClient.setup() throw an error if platform is not browser', async () => {
        platform.isBrowser = jest.fn(() => false);

        const client = new FramedClient();

        (client as any).loadIframe = jest.fn();
        (client as any).loadIframeState = LoadIframeState.Loaded;

        try {
            await client.setup();
        } catch (error) {
            expect(error).not.toBe(undefined);
        }
    });

    it('FramedClient.initialize() should call skypeTokenAuth()', async () => {
        const client = new FramedClient();

        (client as any).loadIframe = jest.fn();
        (client as any).loadIframeState = LoadIframeState.Loaded;

        const token = {
            chatId: '',
            token: ''
        };

        jest.spyOn(client, 'skypeTokenAuth').mockResolvedValue(Promise.resolve({}) as any);

        await client.initialize({chatToken: token});

        expect(client.skypeTokenAuth).toHaveBeenCalledTimes(1);
    });

    it('FramedClient.fetchBlob() should fetch the content URL', async () => {
        (global as any).fetch = jest.fn(() => Promise.resolve({
            blob: () => Promise.resolve()
        }));

        const client = new FramedClient();
        const contentUrl = 'contentUrl';

        await client.fetchBlob(contentUrl);

        expect(fetch).toHaveBeenCalledTimes(1);
    });

    it('FramedClient.fetchBlob() should throw an error if API call does not succeed', async () => {
        (global as any).fetch = jest.fn(() => Promise.reject());

        const client = new FramedClient();
        const contentUrl = 'contentUrl';

        try {
            await client.fetchBlob(contentUrl);
        } catch (error) {
            expect(error).not.toBe(undefined);
        }
    });

    it('FramedClient.postMessage() should call targetWindow.postMessage()', async () => {
        const client = new FramedClient();
        (client as any).targetWindow = {
            postMessage: jest.fn()
        };

        client.postMessage(PostMessageEventType.None, PostMessageEventName.SkypeTokenAuth, {}, () => {}, () => {});

        expect((client as any).targetWindow.postMessage).toHaveBeenCalledTimes(1);
        expect((client as any).targetWindow.postMessage).toHaveBeenCalledWith(
            expect.objectContaining({ replyOnFailure: true }),
            expect.any(String)
        );
    });

    it('FramedClient.dispose() should clean up', async () => {
        const client = new FramedClient();

        (client as any).loadIframeState = LoadIframeState.Loaded;

        client.dispose();

        expect((client as any).loadIframeState).toBe(LoadIframeState.NotLoaded);
    });
    describe('handleEvent() responses', () => {
        const respond = async (client: FramedClient, eventName: PostMessageEventName, data: Record<string, unknown>) => {
            (client as any).targetWindow = window;
            await client.handleEvent({
                origin: window.location.origin,
                source: window,
                data: { clientId: (client as any).clientId, eventType: PostMessageEventType.Response, eventName, requestId: 'requestId', ...data }
            } as any);
        };

        const operations: [string, PostMessageEventName][] = [
            ['createObject', PostMessageEventName.CreateObject],
            ['uploadDocument', PostMessageEventName.UploadDocument],
            ['getViewStatus', PostMessageEventName.GetViewStatus],
            ['getView', PostMessageEventName.GetView]
        ];

        it.each(operations)('%s success should resolve with the response', async (_operation, eventName) => {
            const client = new FramedClient();
            const resolve = jest.fn();
            const reject = jest.fn();
            (client as any).requestCallbacks = { requestId: { resolve, reject } };

            await respond(client, eventName, { eventStatus: PostMessageEventStatus.Success, response: { id: 'id' } });

            expect(resolve).toHaveBeenCalledWith({ id: 'id' });
            expect(reject).not.toHaveBeenCalled();
            expect((client as any).requestCallbacks).toEqual({});
        });

        it.each(operations)('%s failure should reject with the operation message and status', async (operation, eventName) => {
            const client = new FramedClient();
            const resolve = jest.fn();
            const reject = jest.fn();
            (client as any).requestCallbacks = { requestId: { resolve, reject } };

            await respond(client, eventName, { eventStatus: PostMessageEventStatus.Failure, error: { message: 'AMS failed: 401 Unauthorized', status: 401 } });

            expect(resolve).not.toHaveBeenCalled();
            expect(reject).toHaveBeenCalledTimes(1);
            expect(reject.mock.calls[0][0]).toBeInstanceOf(Error);
            expect(reject.mock.calls[0][0]).toMatchObject({ message: operation, status: 401 });
            expect((client as any).requestCallbacks).toEqual({});
        });

        it.each(operations.slice(0, 2))('%s failure from an older iframe without error details should still reject', async (operation, eventName) => {
            const client = new FramedClient();
            const reject = jest.fn();
            (client as any).requestCallbacks = { requestId: { resolve: jest.fn(), reject } };

            await respond(client, eventName, { eventStatus: PostMessageEventStatus.Failure });

            expect(reject.mock.calls[0][0]).toMatchObject({ message: operation });
            expect(reject.mock.calls[0][0].status).toBeUndefined();
        });

        it.each(operations.slice(2))('%s failure from an older iframe without requestId cannot settle the request', async (_operation, eventName) => {
            const client = new FramedClient();
            const resolve = jest.fn();
            const reject = jest.fn();
            (client as any).requestCallbacks = { requestId: { resolve, reject } };

            await respond(client, eventName, { eventStatus: PostMessageEventStatus.Failure, requestId: undefined });

            expect(resolve).not.toHaveBeenCalled();
            expect(reject).not.toHaveBeenCalled();
            expect((client as any).requestCallbacks).toHaveProperty('requestId');
        });

        it('skypeTokenAuth failure should still resolve', async () => {
            const client = new FramedClient();
            const resolve = jest.fn();
            const reject = jest.fn();
            (client as any).requestCallbacks = { requestId: { resolve, reject } };

            await respond(client, PostMessageEventName.SkypeTokenAuth, { eventStatus: PostMessageEventStatus.Failure, error: { status: 401 } });

            expect(resolve).toHaveBeenCalledTimes(1);
            expect(resolve).toHaveBeenCalledWith({ failed: true, status: 401 });
            expect(reject).not.toHaveBeenCalled();
        });

        it('skypeTokenAuth success should resolve without a failure marker', async () => {
            const client = new FramedClient();
            const resolve = jest.fn();
            (client as any).requestCallbacks = { requestId: { resolve, reject: jest.fn() } };

            await respond(client, PostMessageEventName.SkypeTokenAuth, { eventStatus: PostMessageEventStatus.Success });

            expect(resolve).toHaveBeenCalledWith(undefined);
        });
    });

    it('initialize() should log a failed SkypeTokenAuth reply as a failed scenario', async () => {
        const client = new FramedClient();
        (client as any).loadIframeState = LoadIframeState.Loaded;
        const marker = { startScenario: jest.fn(), completeScenario: jest.fn(), failScenario: jest.fn(), cancelScenario: jest.fn() };
        (client as any).scenarioMarker = marker;
        jest.spyOn(client, 'skypeTokenAuth').mockResolvedValue({ failed: true, status: 401 });

        await client.initialize({ chatToken: { chatId: '', token: '' } as any });
        await new Promise(process.nextTick);

        expect(marker.failScenario).toHaveBeenCalledWith('FramedClientSkypeTokenAuth', expect.objectContaining({ ExceptionDetails: 'SkypeTokenAuth failed with status 401' }));
        expect(marker.completeScenario).not.toHaveBeenCalledWith('FramedClientSkypeTokenAuth', expect.anything());
    });
});