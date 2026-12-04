/**
 * @jest-environment jsdom
 */

jest.mock("../src/config", () => ({ baseUrl: "", sdkVersion: "" }));
jest.mock("../package.json", () => ({ version: "" }));

import FramedClient from "../src/FramedClient";

it("rejects a missing version and reports the failure", async () => {
    const logger = { log: jest.fn() };
    const client = new FramedClient(logger as any, { baseUrl: "https://example.test/ams", multiClient: true });
    await expect(client.setup()).rejects.toThrow("AMS client version is missing or invalid");
    expect(logger.log).toHaveBeenCalledWith(expect.anything(), expect.anything(),
        expect.objectContaining({ ExceptionDetails: expect.stringContaining("InvalidVersion") }));
    expect(document.querySelector("iframe")).toBeNull();
});
