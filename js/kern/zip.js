'use strict';

/* =====================================================================
 * ZIP schreiben und lesen – ohne fremde Bibliothek
 *
 * Schreiben nur „Store“ (keine Kompression): Datapacks sind klein, und Minecraft liest
 * unkomprimierte ZIPs genauso. Dateinamen in UTF-8 (Bit 11 gesetzt).
 * Lesen kann „Store“ und „Deflate“ (über DecompressionStream des Browsers), z. B. den Karten-Export des Panels.
 *
 *   const blob = Zip.build([['pack.mcmeta', '{…}'], ['data/x/function/a.mcfunction', 'say hi']]);
 *   const files = await Zip.read(file);   // [{ name, bytes: async () => Uint8Array }]
 * ===================================================================== */
window.Zip = (() => {
    const CRC_TABLE = (() => {
        const t = new Uint32Array(256);
        for (let n = 0; n < 256; n++) {
            let c = n;
            for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
            t[n] = c >>> 0;
        }
        return t;
    })();

    function crc32(bytes) {
        let c = 0xFFFFFFFF;
        for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
        return (c ^ 0xFFFFFFFF) >>> 0;
    }

    // Datum/Uhrzeit im DOS-Format
    function dosTime(d) {
        return {
            time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
            date: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()
        };
    }

    /** files: [[pfad, string | Uint8Array], …] → Uint8Array */
    function bytes(files) {
        const enc = new TextEncoder();
        const { time, date } = dosTime(new Date());
        const locals = [], centrals = [];
        let offset = 0;
        for (const [path, content] of files) {
            const name = enc.encode(path);
            const data = typeof content === 'string' ? enc.encode(content) : content;
            const crc = crc32(data);
            const local = new DataView(new ArrayBuffer(30));
            local.setUint32(0, 0x04034b50, true);
            local.setUint16(4, 20, true);          // benötigte Version
            local.setUint16(6, 0x0800, true);      // UTF-8-Dateinamen
            local.setUint16(8, 0, true);           // Store
            local.setUint16(10, time, true);
            local.setUint16(12, date, true);
            local.setUint32(14, crc, true);
            local.setUint32(18, data.length, true);
            local.setUint32(22, data.length, true);
            local.setUint16(26, name.length, true);
            local.setUint16(28, 0, true);
            locals.push(new Uint8Array(local.buffer), name, data);

            const cen = new DataView(new ArrayBuffer(46));
            cen.setUint32(0, 0x02014b50, true);
            cen.setUint16(4, 20, true);
            cen.setUint16(6, 20, true);
            cen.setUint16(8, 0x0800, true);
            cen.setUint16(10, 0, true);
            cen.setUint16(12, time, true);
            cen.setUint16(14, date, true);
            cen.setUint32(16, crc, true);
            cen.setUint32(20, data.length, true);
            cen.setUint32(24, data.length, true);
            cen.setUint16(28, name.length, true);
            cen.setUint32(42, offset, true);
            centrals.push(new Uint8Array(cen.buffer), name);
            offset += 30 + name.length + data.length;
        }
        const cenSize = centrals.reduce((s, a) => s + a.length, 0);
        const end = new DataView(new ArrayBuffer(22));
        end.setUint32(0, 0x06054b50, true);
        end.setUint16(8, files.length, true);
        end.setUint16(10, files.length, true);
        end.setUint32(12, cenSize, true);
        end.setUint32(16, offset, true);
        const parts = [...locals, ...centrals, new Uint8Array(end.buffer)];
        const out = new Uint8Array(parts.reduce((s, a) => s + a.length, 0));
        let p = 0;
        for (const a of parts) { out.set(a, p); p += a.length; }
        return out;
    }

    const build = files => new Blob([bytes(files)], { type: 'application/zip' });

    // Inhaltsverzeichnis am Ende der Datei lesen; entpackt wird erst, wenn eine Datei gebraucht wird
    async function read(file) {
        const buf = new Uint8Array(await file.arrayBuffer());
        const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
        let eocd = -1;
        for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
        if (eocd < 0) throw new Error('Keine ZIP-Datei');
        const count = dv.getUint16(eocd + 10, true);
        let off = dv.getUint32(eocd + 16, true);
        const dec = new TextDecoder();
        const out = [];
        for (let k = 0; k < count; k++) {
            if (dv.getUint32(off, true) !== 0x02014b50) break;
            const method = dv.getUint16(off + 10, true), size = dv.getUint32(off + 20, true);
            const nameLen = dv.getUint16(off + 28, true), extraLen = dv.getUint16(off + 30, true), commentLen = dv.getUint16(off + 32, true);
            const local = dv.getUint32(off + 42, true);
            const name = dec.decode(buf.subarray(off + 46, off + 46 + nameLen));
            off += 46 + nameLen + extraLen + commentLen;
            const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
            const data = buf.subarray(start, start + size);
            out.push({
                name,
                bytes: async () => {
                    if (method === 0) return data;
                    if (method !== 8) throw new Error(`Kompression ${method} wird nicht unterstützt`);
                    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
                    return new Uint8Array(await new Response(stream).arrayBuffer());
                }
            });
        }
        return out.filter(f => !f.name.endsWith('/'));
    }

    return { build, bytes, crc32, read };
})();
