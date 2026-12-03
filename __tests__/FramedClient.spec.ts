/**
 * @jest-environment jsdom
 */

import FramedClient, { LoadIframeState } from "../src/FramedClient";
import PostMessageEventName from "../src/PostMessageEventName";
import PostMessageEventType from "../src/PostMessageEventType";
import platform from "../src/utils/platform";


describe('FramedClient', () => {

    beforeEach(() => {
        jest.clearAllMocks();
    });

    it.each([
        ['https://oc-cdn-public.azureedge.net/livechatwidget/amsclient', require('../package.json').version],
        ['https://comms.omnichannelengagementhub.com/ams', 'latest'],
        ['https://custom.example.com/ams', 'latest'],
    ])('loads the iframe from %s with version %s', async (baseUrl, version) => {
        const client = new FramedClient(undefined, { baseUrl, multiClient: true });
        const loading = (client as any).loadIframe();
        const iframe = document.getElementById((client as any).iframeId) as HTMLIFrameElement;
        expect(iframe.src).toContain(`${baseUrl}/${version}/iframe.html?`);
        iframe.dispatchEvent(new Event('load'));
        await loading;
        client.dispose();
    });

    it('accepts messages only from the iframe origin or the host origin', async () => {
        const baseUrl = 'https://oc-cdn-public.azureedge.net/livechatwidget/amsclient';
        const client = new FramedClient(undefined, { baseUrl });
        const clientId = (client as any).clientId;
        const source = window;
        await client.handleEvent(new MessageEvent('message', { origin: 'https://oc-cdn-public.azureedge.net.evil.example', data: { clientId }, source }));
        expect((client as any).targetWindow).toBeUndefined();
        await client.handleEvent(new MessageEvent('message', { origin: 'https://oc-cdn-public.azureedge.net', data: { clientId }, source }));
        expect((client as any).targetWindow).toBe(source);

        const otherClient = new FramedClient(undefined, { baseUrl: 'https://oc-cdn-public.azureedge.net.evil.example/livechatwidget/amsclient' });
        await otherClient.handleEvent(new MessageEvent('message', {
            origin: 'https://oc-cdn-public.azureedge.net',
            data: { clientId: (otherClient as any).clientId },
            source
        }));
        expect((otherClient as any).targetWindow).toBeUndefined();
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
    });

    it('FramedClient.dispose() should clean up', async () => {
        const client = new FramedClient();

        (client as any).loadIframeState = LoadIframeState.Loaded;

        client.dispose();

        expect((client as any).loadIframeState).toBe(LoadIframeState.NotLoaded);
    });
});