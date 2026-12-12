/**
 * @jest-environment jsdom
 */

describe('package entry point', () => {
    it('registers the namespace when Reflect is unavailable', () => {
        const originalReflect = globalThis.Reflect;

        try {
            Object.defineProperty(globalThis, 'Reflect', { configurable: true, value: undefined });
            jest.isolateModules(() => {
                jest.requireActual('../src');
            });
        } finally {
            Object.defineProperty(globalThis, 'Reflect', { configurable: true, value: originalReflect });
        }

        expect(window).toHaveProperty('Microsoft.CRM.Omnichannel.AMS.SDK');
    });
});
