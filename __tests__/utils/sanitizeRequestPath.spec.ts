import sanitizeRequestPath from '../../src/utils/sanitizeRequestPath';

describe('sanitizeRequestPath', () => {
    it.each([
        [undefined, ''],
        ['', ''],
        ['https://ams.example/v1/skypetokenauth', 'https://ams.example/v1/skypetokenauth'],
        ['https://ams.example/v1/objects', 'https://ams.example/v1/objects'],
        ['https://ams.example/v1/objects/0-abc-123/content/imgpsh', 'https://ams.example/v1/objects/{id}/content/imgpsh'],
        ['https://ams.example/v1/objects/0-abc-123/views/original/status', 'https://ams.example/v1/objects/{id}/views/original/status'],
        ['https://ams.example/v1/objects/0-abc-123/views/original?sig=secret#frag', 'https://ams.example/v1/objects/{id}/views/original'],
        ['https://ams.example/view/synthetic-object-id?sig=synthetic-secret', ''],
        ['https://ams.example/v1/objects/0-abc-123/views/synthetic-object-id', ''],
        ['https://user:secret@ams.example/v1/objects', ''],
        ['https://ams.example\\synthetic-secret/v1/objects', ''],
        ['https://ams.example%5Csynthetic-secret/v1/objects', ''],
        ['https://ams.example%5csynthetic-secret/v1/objects', ''],
        ['https://%5Csynthetic-secret/v1/objects', ''],
        ['https://%5csynthetic-secret/v1/objects', ''],
        ['https://ams.example/v1/objects?sig=a\\b', 'https://ams.example/v1/objects'],
        ['https://ams.example/v1/objects#fragment=a\\b', 'https://ams.example/v1/objects'],
        ['https://ams.example/v1/objects/encoded%5Cid/views/original', 'https://ams.example/v1/objects/{id}/views/original'],
        ['https://host\t.example/v1/objects', ''],
        ['https://host\r.example/v1/objects', ''],
        ['https://host\n.example/v1/objects', ''],
        ['https://ams.example/v1/obj\tects', ''],
        ['https://ams.example/v1/obj\rects', ''],
        ['https://ams.example/v1/obj\nects', ''],
        ['https://ams.example/v1/objects/{id}/views/imgpsh_fullsize_anim/status', 'https://ams.example/v1/objects/{id}/views/imgpsh_fullsize_anim/status']
    ])('sanitizes %p', (input, expected) => {
        expect(sanitizeRequestPath(input)).toBe(expected);
    });
});