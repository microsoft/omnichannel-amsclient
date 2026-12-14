/**
 * @jest-environment jsdom
 */

jest.mock("../src/config", () => ({ baseUrl: "", sdkVersion: "9.9.9" }));

import FramedClient from "../src/FramedClient";
import PostMessageEventType from "../src/PostMessageEventType";
import PostMessageEventName from "../src/PostMessageEventName";
import PostMessageEventStatus from "../src/PostMessageEventStatus";
import * as config from "../src/config";

afterEach(() => {
    Reflect.set(config, "sdkVersion", "9.9.9");
});

it("loads a prerelease build from the latest CDN path", async () => {
    Reflect.set(config, "sdkVersion", "1.0.0-main.12.gabc123");
    const client = new FramedClient(undefined, {
        baseUrl: "https://oc-cdn-public.azureedge.net/livechatwidget/amsclient",
        multiClient: true
    });
    const loading = (client as any).loadIframe().catch(() => undefined);
    const iframe = document.getElementById((client as any).iframeId) as HTMLIFrameElement;
    expect(iframe.src).toContain("/livechatwidget/amsclient/latest/iframe.html?");
    expect(iframe.src).not.toContain("1.0.0-main");
    client.dispose();
    await loading;
});

it("keeps a build-metadata version with a hyphen on the exact CDN path", async () => {
    Reflect.set(config, "sdkVersion", "1.2.3+build-1");
    const client = new FramedClient(undefined, {
        baseUrl: "https://oc-cdn-public.azureedge.net/livechatwidget/amsclient",
        multiClient: true
    });
    const loading = (client as any).loadIframe().catch(() => undefined);
    const iframe = document.getElementById((client as any).iframeId) as HTMLIFrameElement;
    expect(iframe.src).toContain("/livechatwidget/amsclient/1.2.3+build-1/iframe.html?");
    expect(iframe.src).not.toContain("/latest/");
    client.dispose();
    await loading;
});

it.each([
    "https://oc-cdn-public-eur.azureedge.net/livechatwidget/amsclient",
    "https://oc-cdn-ocfra-fra.azureedge.net/livechatwidget/amsclient",
    "https://ocprodocprodnamgs.blob.core.usgovcloudapi.net/livechatwidget/amsclient"
])("loads a prerelease build from the latest path on the regional Microsoft host %s", async (baseUrl) => {
    Reflect.set(config, "sdkVersion", "1.0.0-main.12.gabc123");
    const client = new FramedClient(undefined, { baseUrl, multiClient: true });
    const loading = (client as any).loadIframe().catch(() => undefined);
    const iframe = document.getElementById((client as any).iframeId) as HTMLIFrameElement;
    expect(iframe.src).toContain("/livechatwidget/amsclient/latest/iframe.html?");
    client.dispose();
    await loading;
});

it("keeps the exact prerelease version on a custom host", async () => {
    Reflect.set(config, "sdkVersion", "1.0.0-main.12.gabc123");
    const client = new FramedClient(undefined, {
        baseUrl: "https://cdn.contoso.example/amsclient",
        multiClient: true
    });
    const loading = (client as any).loadIframe().catch(() => undefined);
    const iframe = document.getElementById((client as any).iframeId) as HTMLIFrameElement;
    expect(iframe.src).toContain("/amsclient/1.0.0-main.12.gabc123/iframe.html?");
    client.dispose();
    await loading;
});

it("uses the configured CDN build version for a regional iframe", async () => {
    const client = new FramedClient(undefined, {
        baseUrl: "https://oc-cdn-public.azureedge.net/livechatwidget/amsclient",
        multiClient: true
    });
    const loading = (client as any).loadIframe();
    const iframe = document.getElementById((client as any).iframeId) as HTMLIFrameElement;
    expect(iframe.src).toContain("/livechatwidget/amsclient/9.9.9/iframe.html?");
    window.dispatchEvent(new MessageEvent("message", {
        origin: "https://oc-cdn-public.azureedge.net",
        source: iframe.contentWindow,
        data: { clientId: (client as any).clientId, eventType: PostMessageEventType.Response,
            eventName: PostMessageEventName.IframeLoaded, eventStatus: PostMessageEventStatus.Success }
    }));
    await loading;
    client.dispose();
});

it("loads a prerelease build from the latest path on the GCC Microsoft host", async () => {
    Reflect.set(config, "sdkVersion", "1.0.0-main.12.gabc123");
    const client = new FramedClient(undefined, {
        baseUrl: "https://oc-cdn-ocprod.azureedge.us/livechatwidget/amsclient",
        multiClient: true
    });
    const loading = (client as any).loadIframe().catch(() => undefined);
    const iframe = document.getElementById((client as any).iframeId) as HTMLIFrameElement;
    expect(iframe.src).toContain("/livechatwidget/amsclient/latest/iframe.html?");
    client.dispose();
    await loading;
});

describe("operations while the iframe is not loaded", () => {
    const baseUrl = "https://oc-cdn-public.azureedge.net/livechatwidget/amsclient";

    it("waits for a pending handshake and then sends the request", async () => {
        const client = new FramedClient(undefined, { baseUrl, multiClient: true });
        const post = jest.spyOn(client, "postMessage").mockImplementation(
            (_t, _n, _d, resolve) => resolve?.(undefined));
        const loading = (client as any).loadIframe();
        const iframe = document.getElementById((client as any).iframeId) as HTMLIFrameElement;
        const op = client.skypeTokenAuth(null);
        expect(post).not.toHaveBeenCalled();
        window.dispatchEvent(new MessageEvent("message", {
            origin: "https://oc-cdn-public.azureedge.net",
            source: iframe.contentWindow,
            data: { clientId: (client as any).clientId, eventType: PostMessageEventType.Response,
                eventName: PostMessageEventName.IframeLoaded, eventStatus: PostMessageEventStatus.Success }
        }));
        await loading;
        await op;
        expect(post).toHaveBeenCalledTimes(1);
        client.dispose();
    });

    it("rejects, and does not hang, after a handshake timeout", async () => {
        jest.useFakeTimers();
        try {
            const client = new FramedClient(undefined, { baseUrl, multiClient: true });
            const op = client.skypeTokenAuth(null);
            const result = expect(op).rejects.toThrow("did not complete the handshake");
            jest.advanceTimersByTime(10000);
            await result;
            const retry = client.getViewStatus({} as any);
            const retryResult = expect(retry).rejects.toThrow("did not complete the handshake");
            jest.advanceTimersByTime(10000);
            await retryResult;
            expect(Object.keys((client as any).requestCallbacks)).toHaveLength(0);
            client.dispose();
        } finally {
            jest.useRealTimers();
        }
    });

    it("rejects postMessage without a target window and keeps no callback", () => {
        const client = new FramedClient(undefined, { baseUrl, multiClient: true });
        const reject = jest.fn();
        client.postMessage(PostMessageEventType.Request, PostMessageEventName.SkypeTokenAuth, {}, jest.fn(), reject);
        expect(reject).toHaveBeenCalledWith(expect.objectContaining({ message: "AMS iframe is not loaded" }));
        expect(Object.keys((client as any).requestCallbacks)).toHaveLength(0);
    });

    it("initialize() handles a handshake timeout by logging a SkypeTokenAuth error", async () => {
        jest.useFakeTimers();
        try {
            const logger = { log: jest.fn() };
            const warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);
            const client = new FramedClient(logger as any, { baseUrl, multiClient: true });
            await client.initialize({ chatToken: { chatId: "chat" } as any });
            jest.advanceTimersByTime(10000);
            await Promise.resolve();
            await Promise.resolve();
            await jest.advanceTimersByTimeAsync(0);
            expect(logger.log).toHaveBeenCalledWith("ERROR", "FramedClientSkypeTokenAuth", expect.objectContaining({
                ExceptionDetails: expect.stringContaining("did not complete the handshake")
            }));
            expect(warn).not.toHaveBeenCalled();
            client.dispose();
        } finally {
            jest.restoreAllMocks();
            jest.useRealTimers();
        }
    });

    it("overlapping initialize() calls log one SkypeTokenAuth error for the latest call", async () => {
        jest.useFakeTimers();
        const warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);
        try {
            const logger = { log: jest.fn() };
            const client = new FramedClient(logger as any, { baseUrl, multiClient: true });
            await client.initialize({ chatToken: { chatId: "chat1" } as any });
            await client.initialize({ chatToken: { chatId: "chat2" } as any });
            jest.advanceTimersByTime(10000);
            await Promise.resolve();
            await Promise.resolve();
            await jest.advanceTimersByTimeAsync(0);
            const errors = logger.log.mock.calls.filter((c: any[]) => c[0] === "ERROR" && c[1] === "FramedClientSkypeTokenAuth");
            expect(errors).toHaveLength(1);
            expect(errors[0][2]).toEqual(expect.objectContaining({ ChatId: "chat2" }));
            expect(warn).not.toHaveBeenCalled();
            client.dispose();
        } finally {
            jest.restoreAllMocks();
            jest.useRealTimers();
        }
    });

    it("overlapping initialize() measures the latest SkypeTokenAuth from its own start", async () => {
        jest.useFakeTimers();
        const warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);
        try {
            const logger = { log: jest.fn() };
            const client = new FramedClient(logger as any, { baseUrl, multiClient: true });
            await client.initialize({ chatToken: { chatId: "chat1" } as any });
            await jest.advanceTimersByTimeAsync(4000);
            await client.initialize({ chatToken: { chatId: "chat2" } as any });
            await jest.advanceTimersByTimeAsync(10000);
            const errors = logger.log.mock.calls.filter((c: any[]) => c[0] === "ERROR" && c[1] === "FramedClientSkypeTokenAuth");
            expect(errors).toHaveLength(1);
            expect(errors[0][2].ChatId).toBe("chat2");
            expect(errors[0][2].ElapsedTimeInMilliseconds).toBeLessThan(7000);
            client.dispose();
        } finally {
            warn.mockRestore();
            jest.useRealTimers();
        }
    });

    it("dispose() before the handshake logs no SkypeTokenAuth error", async () => {
        jest.useFakeTimers();
        const warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);
        try {
            const logger = { log: jest.fn() };
            const client = new FramedClient(logger as any, { baseUrl, multiClient: true });
            await client.initialize({ chatToken: { chatId: "chat" } as any });
            client.dispose();
            await jest.advanceTimersByTimeAsync(10000);
            const errors = logger.log.mock.calls.filter((c: any[]) => c[0] === "ERROR" && c[1] === "FramedClientSkypeTokenAuth");
            expect(errors).toHaveLength(0);
            expect(warn).not.toHaveBeenCalled();
        } finally {
            warn.mockRestore();
            jest.useRealTimers();
        }
    });

    it("restores the response listener when an operation retries after a failed setup", async () => {
        jest.useFakeTimers();
        try {
            const client = new FramedClient(undefined, { baseUrl, multiClient: true });
            const setup = expect(client.setup()).rejects.toThrow();
            jest.advanceTimersByTime(10000);
            await setup;
            expect((client as any).messageListenerRegistered).toBe(false);
            const op = client.skypeTokenAuth(null);
            jest.advanceTimersByTime(0);
            await Promise.resolve();
            expect((client as any).messageListenerRegistered).toBe(true);
            const opResult = expect(op).rejects.toThrow();
            jest.advanceTimersByTime(10000);
            await opResult;
            client.dispose();
        } finally {
            jest.useRealTimers();
        }
    });

    it("removes the response listener when an operation's handshake times out", async () => {
        jest.useFakeTimers();
        const remove = jest.spyOn(window, "removeEventListener");
        try {
            const client = new FramedClient(undefined, { baseUrl, multiClient: true });
            const op = client.skypeTokenAuth(null);
            const result = expect(op).rejects.toThrow("did not complete the handshake");
            jest.advanceTimersByTime(10000);
            await result;
            expect(remove).toHaveBeenCalledWith("message", (client as any).messageListener, true);
            expect((client as any).messageListenerRegistered).toBe(false);
            client.dispose();
        } finally {
            remove.mockRestore();
            jest.useRealTimers();
        }
    });
});