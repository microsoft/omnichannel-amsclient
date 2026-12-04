/**
 * @jest-environment jsdom
 */

jest.mock("../src/config", () => ({ baseUrl: "", sdkVersion: "9.9.9" }));

import FramedClient from "../src/FramedClient";
import PostMessageEventType from "../src/PostMessageEventType";
import PostMessageEventName from "../src/PostMessageEventName";
import PostMessageEventStatus from "../src/PostMessageEventStatus";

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
