/**
 * @jest-environment jsdom
 */

jest.mock("../src/config", () => ({ baseUrl: "", sdkVersion: "" }));
jest.mock("../package.json", () => ({ version: "" }));

import FramedClient from "../src/FramedClient";
import createAMSClient from "../src/createAMSClient";
import * as config from "../src/config";
import PostMessageEventName from "../src/PostMessageEventName";
import PostMessageEventStatus from "../src/PostMessageEventStatus";
import PostMessageEventType from "../src/PostMessageEventType";

afterEach(() => {
    Reflect.set(config, "sdkVersion", "");
    jest.restoreAllMocks();
    jest.useRealTimers();
});

it("rejects a missing version and reports the failure", async () => {
    const logger = { log: jest.fn() };
    const client = new FramedClient(logger as any, { baseUrl: "https://example.test/ams", multiClient: true });
    await expect(client.setup()).rejects.toThrow("AMS client version is missing or invalid");
    expect(logger.log).toHaveBeenCalledWith(expect.anything(), expect.anything(),
        expect.objectContaining({ ExceptionDetails: expect.stringContaining("InvalidVersion") }));
    expect(document.querySelector("iframe")).toBeNull();
});

it("removes the message listener when the factory cannot return a client", async () => {
    const add = jest.spyOn(window, "addEventListener");
    const remove = jest.spyOn(window, "removeEventListener");
    await expect(createAMSClient({ framedMode: true })).rejects.toThrow("AMS client version is missing or invalid");
    const registration = add.mock.calls.find(([type, , capture]) => type === "message" && capture === true);
    expect(registration).toBeDefined();
    expect(remove).toHaveBeenCalledWith("message", registration![1], true);
});

it.each(["01.2.3", "1.02.3", "1.2.03", "1.2.3-01", "1.2.3-alpha..1", "1.2.3+build..1"])(
    "rejects invalid version %s before creating an iframe",
    async (version) => {
        jest.useFakeTimers();
        Reflect.set(config, "sdkVersion", version);
        const client = new FramedClient(undefined, { baseUrl: "https://example.test/ams", multiClient: true });
        const loading = client.setup();
        const result = expect(loading).rejects.toThrow("AMS client version is missing or invalid");
        jest.advanceTimersByTime(10000);
        try {
            await result;
            expect(document.querySelector("iframe")).toBeNull();
        } finally {
            client.dispose();
        }
    }
);

it.each(["0.2.0", "1.2.3-0", "1.2.3-alpha.1", "1.2.3+build.01"])(
    "loads a valid version %s",
    async (version) => {
        Reflect.set(config, "sdkVersion", version);
        const client = new FramedClient(undefined, { baseUrl: "https://example.test/ams", multiClient: true });
        const loading = client.setup();
        const iframe = document.querySelector("iframe") as HTMLIFrameElement;
        const url = new URL(iframe.src);
        expect(url.pathname).toBe(`/ams/${version.includes("-") ? "latest" : version}/iframe.html`);
        window.dispatchEvent(new MessageEvent("message", {
            origin: url.origin,
            source: iframe.contentWindow,
            data: { clientId: url.searchParams.get("clientId"), eventType: PostMessageEventType.Response,
                eventName: PostMessageEventName.IframeLoaded, eventStatus: PostMessageEventStatus.Success }
        }));
        await expect(loading).resolves.toBeUndefined();
        client.dispose();
    }
);
