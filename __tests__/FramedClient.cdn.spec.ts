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
