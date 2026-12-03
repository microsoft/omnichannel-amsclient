/**
 * @jest-environment jsdom
 */

jest.mock("../src/config", () => ({ baseUrl: "", sdkVersion: "9.9.9" }));

import FramedClient from "../src/FramedClient";

it("uses the configured CDN build version for a regional iframe", async () => {
    const client = new FramedClient(undefined, {
        baseUrl: "https://oc-cdn-public.azureedge.net/livechatwidget/amsclient",
        multiClient: true
    });
    const loading = (client as any).loadIframe();
    const iframe = document.getElementById((client as any).iframeId) as HTMLIFrameElement;
    expect(iframe.src).toContain("/livechatwidget/amsclient/9.9.9/iframe.html?");
    iframe.dispatchEvent(new Event("load"));
    await loading;
    client.dispose();
});
