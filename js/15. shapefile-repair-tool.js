/* ============================================================
   WEB MAP SURVEY — STANDALONE SHAPEFILE REPAIR TOOL
   Version: 1.0.0
   ============================================================ */
(function () {
    "use strict";

    if (window.__WMS_SHAPEFILE_REPAIR_V1__) return;
    window.__WMS_SHAPEFILE_REPAIR_V1__ = true;

    var CONFIG = {
        id: "shapefile-repair",
        name: "Shapefile Repair",
        icon: "🛠️",
        buttonId: "wms-shp-repair-button",
        panelId: "wms-shp-repair-panel",
        defaults: { top: 496, left: 12 }
    };

    var button, panel, fileInput, selectedFiles = [], worker = null;
    var workerObjectURL = null, busy = false;

    var INLINE_REPAIR_WORKER_SOURCE = String.raw`/* ============================================================
   WEB MAP SURVEY — SHAPEFILE REPAIR WORKER
   Local binary recovery + SHX regeneration + ZIP writer
   Version: 1.0.0
   ============================================================ */
"use strict";

self.onmessage = async function (event) {
    try {
        postMessage({ type: "progress", message: "Checking shapefile components…" });
        var files = event.data && event.data.files || [];
        var zipFiles = files.filter(function (f) { return /\.zip$/i.test(f.name); });
        if (zipFiles.length) {
            if (files.length !== 1 || zipFiles.length !== 1) throw new Error("Select either one shapefile ZIP or the individual shapefile components, not both.");
            postMessage({ type: "progress", message: "Reading shapefile components from ZIP…" });
            files = await unpackShapefileZip(zipFiles[0]);
        }
        var inputBytes = files.reduce(function (sum, f) { return sum + (f.buffer ? f.buffer.byteLength : 0); }, 0);
        if (inputBytes > 536870912) throw new Error("Selected shapefile components exceed the 512 MB safety limit. Process a smaller dataset or split the source dataset first.");
        var shpFiles = files.filter(function (f) { return /\.shp$/i.test(f.name); });
        var shxFiles = files.filter(function (f) { return /\.shx$/i.test(f.name); });
        if (shpFiles.length > 1 || shxFiles.length > 1) throw new Error("Select exactly one shapefile set. Duplicate .shp or .shx components are ambiguous.");
        var shpFile = shpFiles[0];
        var shxFile = shxFiles[0];
        if (!shpFile && !shxFile) throw new Error("A .shp file is required, or provide matching .shx and .dbf files to rebuild a geometry-less shapefile.");
        var base = (shpFile || shxFile).name.replace(/\.(shp|shx)$/i, "");
        var same = files.filter(function (f) {
            return f.name.replace(/\.[^.]+$/, "").toLowerCase() === base.toLowerCase();
        });
        var byExt = {};
        same.forEach(function (f) {
            var ext = f.name.split(".").pop().toLowerCase();
            if (byExt[ext]) throw new Error("More than one matching ." + ext + " component was selected.");
            byExt[ext] = f;
        });
        if (!byExt.shp && !byExt.shx) throw new Error("No matching .shp or .shx component was found for the selected dataset.");
        var shpBytes = shpFile ? new Uint8Array(shpFile.buffer) : new Uint8Array(0);
        if (shpFile && shpBytes.length < 100) throw new Error("The .shp file is shorter than its 100-byte header. Geometry recovery is not possible from this file alone.");

        var shxBytes = byExt.shx ? new Uint8Array(byExt.shx.buffer) : null;
        var dbfInfo = byExt.dbf ? inspectDbf(new Uint8Array(byExt.dbf.buffer)) : null;
        var warnings = [];
        if (!shpFile && !byExt.dbf) throw new Error("The .shp file is missing. A matching .dbf is required to determine how many Null Shape records to create.");
        if (!shpFile && (!dbfInfo || !dbfInfo.valid)) throw new Error("The .shp file is missing and the matching .dbf could not be validated. No output was created.");
        if (!shpFile && !shxBytes) throw new Error("The .shp file is missing. A matching .shx index is required to attempt a rebuild.");
        if (!byExt.dbf) warnings.push("No matching DBF was supplied. Geometry can be repaired, but attributes cannot be restored.");
        else if (!dbfInfo.valid) warnings.push("The DBF header or record layout could not be validated; the original DBF is included unchanged.");
        else if (dbfInfo.deletedRecords) warnings.push(dbfInfo.deletedRecords + " DBF row(s) are marked deleted. They were preserved as-is and not undeleted.");
        if (!byExt.prj) warnings.push("No PRJ file was supplied. The output will not have a declared CRS.");
        if (byExt.sbn || byExt.sbx) warnings.push("The supplied SBN/SBX spatial index was omitted because it may be stale after rebuilding geometry. Rebuild the spatial index in your GIS software.");
        if (byExt.cpg) { /* copied unchanged */ }

        postMessage({ type: "progress", message: "Reading geometry records and existing index…" });
        var headerType = readHeaderShapeType(shpBytes);
        var indexEntries = parseShx(shxBytes);
        var shpLengthMismatch = shpFile && u32be(shpBytes, 24) * 2 !== shpBytes.length;
        if (shpLengthMismatch) warnings.push("The SHP header length does not match the actual file size. The output header will be rebuilt.");
        var records = [];
        var mode = "Sequential SHP scan → rebuilt SHX";

        if (!shpFile) {
            if (!indexEntries || !indexEntries.length) throw new Error("The .shp file is missing and the matching .shx index is invalid or empty.");
            mode = "Missing SHP → SHX/DBF record count → rebuilt Null Shape SHP/SHX";
            if (indexEntries.length !== dbfInfo.count) {
                warnings.push("The SHX entry count (" + indexEntries.length + ") differs from the DBF row count (" + dbfInfo.count + "). Output uses the DBF row count to keep attributes aligned.");
            }
            warnings.push("The original .shp is missing. Coordinates cannot be recovered from .shx or .dbf; the rebuilt SHP contains only Null Shape records.");
            for (var missingIndex = 0; missingIndex < dbfInfo.count; missingIndex++) {
                records.push({ recordNumber: missingIndex + 1, content: new Uint8Array([0, 0, 0, 0]), shapeType: 0, valid: false });
            }
        } else if (indexEntries && indexEntries.length) {
            mode = "Existing SHX → validated geometry extraction → rebuilt SHP/SHX";
            records = readByIndex(shpBytes, indexEntries, headerType, warnings);
            if (!records.length) {
                warnings.push("The existing SHX did not point to any recoverable geometry. A sequential SHP scan was attempted.");
                records = scanShp(shpBytes, headerType, warnings);
                mode = "Fallback SHP scan → rebuilt SHP/SHX";
            } else if (records.length !== indexEntries.length ||
                (dbfInfo && dbfInfo.valid && records.length !== dbfInfo.count) ||
                shpLengthMismatch) {
                warnings.push("The existing SHX did not match all SHP records. A sequential scan was used to recover additional geometry where possible.");
                var scannedRecords = scanShp(shpBytes, headerType, warnings);
                if (scannedRecords.length > records.length) {
                    records = scannedRecords;
                    mode = "Sequential SHP scan after inconsistent SHX → rebuilt SHP/SHX";
                }
            }
        } else {
            if (shxBytes) warnings.push("The supplied SHX was missing, malformed or inconsistent. It was rebuilt from the SHP records.");
            records = scanShp(shpBytes, headerType, warnings);
        }

        if (!records.length && shpFile) throw new Error("No valid geometry records could be recovered. The SHP geometry data may be missing or overwritten.");

        var recoveredTypes = records.filter(function (r) { return r.valid && r.shapeType !== 0; }).map(function (r) { return r.shapeType; });
        if (recoveredTypes.some(function (type) { return type !== recoveredTypes[0]; })) {
            throw new Error("Recovered records contain multiple geometry types. A shapefile must contain one geometry type; no output was created to avoid misrepresenting features.");
        }

        var expected = dbfInfo && dbfInfo.valid ? dbfInfo.count : records.length;
        var highestRecordNumber = records.reduce(function (max, r) {
            return Math.max(max, Number.isInteger(r.recordNumber) ? r.recordNumber : 0);
        }, 0);
        var ordered = new Array(Math.max(records.length, expected, highestRecordNumber));
        records.forEach(function (r, i) {
            var slot = Number.isInteger(r.recordNumber) && r.recordNumber > 0 ? r.recordNumber - 1 : i;
            if (slot >= 0 && slot < ordered.length && !ordered[slot]) ordered[slot] = r;
        });
        var recovered = ordered.filter(function (record) { return record && record.valid; }).length;
        var nullCount = ordered.filter(function (record) { return record && !record.valid; }).length;
        var existingNullShapes = ordered.filter(function (record) {
            return record && record.valid && record.shapeType === 0;
        }).length;
        if (existingNullShapes) {
            warnings.push(existingNullShapes + " source record(s) were already Null Shapes and contained no geometry to recover.");
        }
        var firstGeometry = records.find(function (r) { return r.shapeType !== 0; });
        var shapeType = headerType || (firstGeometry ? firstGeometry.shapeType : 0);
        for (var i = 0; i < ordered.length; i++) {
            if (!ordered[i]) {
                ordered[i] = { recordNumber: i + 1, content: new Uint8Array([0, 0, 0, 0]), shapeType: 0, valid: false };
                nullCount++;
            }
        }
        if (dbfInfo && dbfInfo.valid && records.length !== dbfInfo.count) {
            warnings.push("Geometry/DBF record counts differed. The output preserves recoverable record numbering and inserts Null Shape placeholders where possible. Verify attribute alignment in QGIS.");
        }
        if (nullCount) warnings.push(nullCount + " record(s) could not be recovered and were replaced with Null Shape records. Their DBF rows were retained.");
        if (ordered.length > 2147483000) throw new Error("The output has too many records for a classic shapefile.");

        postMessage({ type: "progress", message: "Rebuilding SHP and SHX headers and records…" });
        var output = buildShpAndShx(ordered, shapeType, shpBytes);
        validateBuiltShapefile(output, ordered, shapeType);
        var outputFiles = [];
        outputFiles.push({ name: base + ".shp", bytes: output.shp });
        outputFiles.push({ name: base + ".shx", bytes: output.shx });

        ["dbf", "prj", "cpg", "xml"].forEach(function (ext) {
            if (byExt[ext]) outputFiles.push({ name: base + "." + ext, bytes: new Uint8Array(byExt[ext].buffer) });
        });

        postMessage({ type: "progress", message: "Compressing repaired files and creating ZIP archive…" });
        var zip = await createZip(outputFiles, warnings);
        var report = {
            mode: mode,
            outputRecords: ordered.length,
            recoveredRecords: recovered,
            nullRecords: nullCount,
            existingNullShapes: existingNullShapes,
            dbfRecords: dbfInfo && dbfInfo.valid ? dbfInfo.count : null,
            deletedDbfRecords: dbfInfo && dbfInfo.valid ? dbfInfo.deletedRecords : null,
            shxEntries: ordered.length,
            warnings: warnings
        };
        var zipName = base + "_repaired.zip";
        postMessage({ type: "done", zipBuffer: zip.buffer, zipName: zipName, report: report }, [zip.buffer]);
    } catch (error) {
        postMessage({ type: "error", message: error && error.message ? error.message : String(error) });
    }
};

async function unpackShapefileZip(file) {
    var bytes = new Uint8Array(file.buffer);
    var view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    var eocd = -1;
    for (var p = bytes.length - 22; p >= Math.max(0, bytes.length - 65557); p--) {
        if (u32le(bytes, p) === 0x06054b50 &&
            p + 22 + view.getUint16(p + 20, true) === bytes.length) {
            eocd = p;
            break;
        }
    }
    if (eocd < 0) throw new Error("The ZIP archive directory could not be found.");

    var diskNumber = view.getUint16(eocd + 4, true);
    var directoryDisk = view.getUint16(eocd + 6, true);
    var diskEntries = view.getUint16(eocd + 8, true);
    var entryCount = view.getUint16(eocd + 10, true);
    var directorySize = view.getUint32(eocd + 12, true);
    var directoryOffset = view.getUint32(eocd + 16, true);
    if (diskNumber || directoryDisk || diskEntries !== entryCount) {
        throw new Error("Multi-disk ZIP archives are not supported.");
    }
    if (entryCount === 0xFFFF || directorySize === 0xFFFFFFFF || directoryOffset === 0xFFFFFFFF) {
        throw new Error("ZIP64 archives are not supported. Extract the shapefile components and select them directly.");
    }
    var directoryEnd = directoryOffset + directorySize;
    if (directoryEnd > eocd || directoryOffset < 0) throw new Error("The ZIP archive directory is damaged.");

    var entries = [];
    var entryOffset = directoryOffset;
    for (var i = 0; i < entryCount; i++) {
        if (entryOffset + 46 > directoryEnd || u32le(bytes, entryOffset) !== 0x02014B50) {
            throw new Error("The ZIP archive contains a damaged file entry.");
        }
        var flags = view.getUint16(entryOffset + 8, true);
        var method = view.getUint16(entryOffset + 10, true);
        var crc = view.getUint32(entryOffset + 16, true);
        var compressedSize = view.getUint32(entryOffset + 20, true);
        var size = view.getUint32(entryOffset + 24, true);
        var nameLength = view.getUint16(entryOffset + 28, true);
        var extraLength = view.getUint16(entryOffset + 30, true);
        var commentLength = view.getUint16(entryOffset + 32, true);
        var localOffset = view.getUint32(entryOffset + 42, true);
        var nameStart = entryOffset + 46;
        var nextEntry = nameStart + nameLength + extraLength + commentLength;
        if (nextEntry > directoryEnd) throw new Error("The ZIP archive contains a truncated file entry.");
        var archiveName = new TextDecoder((flags & 0x0800) ? "utf-8" : "windows-1252")
            .decode(bytes.subarray(nameStart, nameStart + nameLength));
        var normalizedName = archiveName.replace(/\\/g, "/");
        var name = normalizedName.split("/").pop();
        var directory = normalizedName.indexOf("/") >= 0 ? normalizedName.slice(0, normalizedName.lastIndexOf("/")).toLowerCase() : "";
        if (/\.(shp|shx|dbf|prj|cpg|sbn|sbx|xml)$/i.test(name)) {
            entries.push({
                name: name,
                directory: directory,
                base: name.replace(/\.[^.]+$/, "").toLowerCase(),
                extension: name.split(".").pop().toLowerCase(),
                flags: flags,
                method: method,
                crc: crc,
                compressedSize: compressedSize,
                size: size,
                localOffset: localOffset
            });
        }
        entryOffset = nextEntry;
    }

    var shpEntries = entries.filter(function (entry) { return entry.extension === "shp"; });
    var base;
    var directory;
    if (shpEntries.length === 1) {
        base = shpEntries[0].base;
        directory = shpEntries[0].directory;
    } else if (shpEntries.length > 1) {
        throw new Error("The ZIP contains multiple shapefiles. Select one shapefile set at a time.");
    } else {
        var shxEntries = entries.filter(function (entry) { return entry.extension === "shx"; });
        var recoverable = shxEntries.filter(function (candidate) {
            return entries.some(function (entry) { return entry.extension === "dbf" && entry.base === candidate.base && entry.directory === candidate.directory; });
        });
        if (recoverable.length !== 1) throw new Error("The ZIP must contain one shapefile, or one matching .shx/.dbf pair if the .shp is missing.");
        base = recoverable[0].base;
        directory = recoverable[0].directory;
    }

    var selected = entries.filter(function (entry) { return entry.base === base && entry.directory === directory; });
    var seenExtensions = {};
    selected.forEach(function (entry) {
        if (seenExtensions[entry.extension]) throw new Error("The ZIP contains duplicate ." + entry.extension + " components for the same shapefile.");
        seenExtensions[entry.extension] = true;
    });

    var crcTable = makeCrcTable();
    var files = [];
    for (var j = 0; j < selected.length; j++) {
        var item = selected[j];
        if (item.flags & 1) throw new Error("The shapefile ZIP is encrypted. Provide an unencrypted archive.");
        if (item.size === 0xFFFFFFFF || item.compressedSize === 0xFFFFFFFF || item.localOffset === 0xFFFFFFFF) {
            throw new Error("ZIP64 shapefile entries are not supported.");
        }
        if (item.localOffset + 30 > bytes.length || u32le(bytes, item.localOffset) !== 0x04034B50) {
            throw new Error("The ZIP contains a damaged local file header.");
        }
        var localNameLength = view.getUint16(item.localOffset + 26, true);
        var localExtraLength = view.getUint16(item.localOffset + 28, true);
        var dataStart = item.localOffset + 30 + localNameLength + localExtraLength;
        var dataEnd = dataStart + item.compressedSize;
        if (dataEnd > bytes.length) throw new Error("A shapefile component is truncated inside the ZIP.");
        if (item.size > 536870912) throw new Error("A ZIP component exceeds the 512 MB safety limit.");
        if (item.size > Math.max(item.compressedSize, 1) * 1000) throw new Error("A ZIP component has an unsafe expansion ratio and was rejected.");
        var compressed = bytes.subarray(dataStart, dataEnd);
        var component;
        if (item.method === 0) {
            component = compressed.slice();
        } else if (item.method === 8) {
            if (typeof DecompressionStream !== "function") {
                throw new Error("This browser cannot decompress ZIP files. Extract the shapefile components and select them directly.");
            }
            try {
                var stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
                component = new Uint8Array(await new Response(stream).arrayBuffer());
            } catch (error) {
                throw new Error("Could not decompress " + item.name + " from the ZIP: " + error.message);
            }
        } else {
            throw new Error("The ZIP uses an unsupported compression method for " + item.name + ".");
        }
        if (component.length !== item.size || crc32(component, crcTable) !== item.crc) {
            throw new Error("The ZIP integrity check failed for " + item.name + ".");
        }
        files.push({ name: item.name, buffer: component.buffer });
    }
    return files;
}

function u32be(bytes, offset) { return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(offset, false); }
function u32le(bytes, offset) { return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(offset, true); }
function i32be(bytes, offset) { return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getInt32(offset, false); }
function i32le(bytes, offset) { return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getInt32(offset, true); }
function f64le(bytes, offset) { return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getFloat64(offset, true); }
function asDataView(value) { return value instanceof DataView ? value : new DataView(value.buffer, value.byteOffset, value.byteLength); }
function writeU32be(view, offset, value) { asDataView(view).setUint32(offset, value >>> 0, false); }
function writeU32le(view, offset, value) { asDataView(view).setUint32(offset, value >>> 0, true); }
function writeF64le(view, offset, value) { asDataView(view).setFloat64(offset, value, true); }
function readHeaderShapeType(bytes) {
    try {
        if (u32be(bytes, 0) !== 9994 || u32le(bytes, 28) !== 1000) return 0;
        var type = u32le(bytes, 32);
        return validShapeType(type) ? type : 0;
    } catch (e) { return 0; }
}
function validShapeType(type) {
    return [0,1,3,5,8,11,13,15,18,21,23,25,28,31].indexOf(type) !== -1;
}
function validRecordContent(content, headerType) {
    if (!content || content.length < 4) return false;
    var type = u32le(content, 0);
    if (!validShapeType(type)) return false;
    if (headerType && type !== 0 && type !== headerType) return false;
    if (type === 0) return content.length === 4;
    var view = new DataView(content.buffer, content.byteOffset, content.byteLength);
    function finiteAt(offset) { return offset + 8 <= content.length && Number.isFinite(view.getFloat64(offset, true)); }
    if ([1,11,21].indexOf(type) !== -1) {
        var pointMinimum = type === 11 ? 28 : 20;
        if (content.length < pointMinimum || !finiteAt(4) || !finiteAt(12)) return false;
        return type !== 11 || (finiteAt(20) && (content.length === 28 || (content.length >= 36 && finiteAt(28))));
    }
    var multi = [8,18,28].indexOf(type) !== -1;
    var base = multi ? 40 : 44;
    if (content.length < base) return false;
    var numParts = multi ? 0 : view.getInt32(36, true);
    var numPoints = view.getInt32(multi ? 36 : 40, true);
    if (numParts < 0 || numPoints < 0 || (multi ? numPoints < 1 : (numParts < 1 || numPoints < 1))) return false;
    var partsBytes = multi ? 0 : numParts * 4;
    var pointStart = base + partsBytes + (type === 31 ? numParts * 4 : 0);
    var xyEnd = pointStart + numPoints * 16;
    if (!Number.isSafeInteger(xyEnd) || xyEnd > content.length) return false;
    if (!multi) {
        var previous = -1;
        for (var p = 0; p < numParts; p++) {
            var part = view.getInt32(base + p * 4, true);
            if (part < 0 || part >= numPoints || part <= previous || (p === 0 && part !== 0)) return false;
            previous = part;
        }
    }
    for (var point = 0; point < numPoints; point++) {
        if (!finiteAt(pointStart + point * 16) || !finiteAt(pointStart + point * 16 + 8)) return false;
    }
    var hasZ = [11,13,15,18,31].indexOf(type) !== -1;
    var zStart = xyEnd;
    if (hasZ) {
        if (zStart + 16 + numPoints * 8 > content.length) return false;
        for (var z = 0; z < numPoints; z++) if (!finiteAt(zStart + 16 + z * 8)) return false;
    }
    return true;
}
function parseShx(bytes) {
    if (!bytes || bytes.length < 100 || (bytes.length - 100) % 8 !== 0) return null;
    try {
        if (u32be(bytes, 0) !== 9994 || u32le(bytes, 28) !== 1000) return null;
        var declaredWords = u32be(bytes, 24);
        if (declaredWords * 2 > bytes.length || declaredWords * 2 < 100) return null;
        var entries = [];
        for (var p = 100; p + 8 <= bytes.length; p += 8) {
            var offset = u32be(bytes, p) * 2;
            var length = u32be(bytes, p + 4) * 2;
            if (offset < 100 || length < 4 || offset + 8 + length > 0xFFFFFFFF * 2) return null;
            entries.push({ offset: offset, length: length });
        }
        return entries.length ? entries : null;
    } catch (e) { return null; }
}
function readByIndex(shp, entries, headerType, warnings) {
    var out = [];
    for (var i = 0; i < entries.length; i++) {
        var e = entries[i];
        var contentStart = e.offset + 8;
        var contentEnd = contentStart + e.length;
        var valid = contentEnd <= shp.length && contentStart >= 108 &&
            u32be(shp, e.offset) === i + 1 &&
            (i === 0 || e.offset > entries[i - 1].offset);
        if (valid) {
            var declaredLength = u32be(shp, e.offset + 4) * 2;
            valid = declaredLength === e.length && e.offset + 8 + declaredLength <= shp.length;
        }
        if (valid) {
            var content = shp.slice(contentStart, contentEnd);
            valid = validRecordContent(content, headerType);
            if (valid) out.push({ recordNumber: i + 1, content: content, shapeType: u32le(content, 0), valid: true });
            else out.push({ recordNumber: i + 1, content: null, shapeType: 0, valid: false });
        } else {
            out.push({ recordNumber: i + 1, content: null, shapeType: 0, valid: false });
        }
    }
    if (out.some(function (r) { return !r.valid; })) warnings.push("One or more SHX-indexed records were unreadable or invalid.");
    return out.filter(function (r) { return r.valid; });
}
function scanShp(bytes, headerType, warnings) {
    var out = [], pos = 100, guard = 0;
    while (pos + 8 <= bytes.length && guard++ < 10000000) {
        var recNo = u32be(bytes, pos);
        var words = u32be(bytes, pos + 4);
        var size = words * 2;
        var start = pos + 8, end = start + size;
        if (recNo > 0 && size >= 4 && end <= bytes.length) {
            var content = bytes.slice(start, end);
            if (validRecordContent(content, headerType)) {
                out.push({ recordNumber: recNo, content: content, shapeType: u32le(content, 0), valid: true });
                pos = end;
                continue;
            }
        }
        // Try to resynchronise on a later record boundary (2-byte alignment).
        var found = -1;
        for (var candidate = pos + 2; candidate + 12 <= bytes.length && candidate < pos + 1024 * 1024; candidate += 2) {
            var n = u32be(bytes, candidate), w = u32be(bytes, candidate + 4);
            var len = w * 2;
            if (n > 0 && n <= 100000000 && len >= 4 && candidate + 8 + len <= bytes.length) {
                var probe = bytes.subarray(candidate + 8, candidate + 8 + Math.min(len, 64));
                if (plausibleRecordStart(probe, len, headerType)) { found = candidate; break; }
            }
        }
        if (found < 0) break;
        warnings.push("Damaged bytes were skipped while scanning the SHP; record numbering was retained where readable.");
        pos = found;
    }
    if (!out.length) warnings.push("No sequential geometry records passed validation.");
    return out;
}
function plausibleRecordStart(content, totalLength, headerType) {
    if (!content || content.length < 4) return false;
    var type = u32le(content, 0);
    if (!validShapeType(type) || (headerType && type !== 0 && type !== headerType)) return false;
    if (type === 0) return totalLength >= 4;
    if ([1,11,21].indexOf(type) !== -1) return totalLength >= (type === 11 ? 28 : 20);
    var multi = [8,18,28].indexOf(type) !== -1;
    var fixed = multi ? 40 : 44;
    if (totalLength < fixed || content.length < fixed) return false;
    var parts = multi ? 0 : i32le(content, 36), points = i32le(content, multi ? 36 : 40);
    if (parts < 0 || points < 0 || (!multi && parts < 1) || points < 1) return false;
    var minimumLength = fixed + parts * (type === 31 ? 8 : 4) + points * 16;
    return Number.isSafeInteger(minimumLength) && totalLength >= minimumLength;
}
function inspectDbf(bytes) {
    if (!bytes || bytes.length < 32) return { valid: false };
    var count = u32le(bytes, 4), headerLength = bytes[8] | (bytes[9] << 8), recordLength = bytes[10] | (bytes[11] << 8);
    var valid = headerLength >= 33 && headerLength <= bytes.length && recordLength >= 1 &&
        headerLength + count * recordLength <= bytes.length;
    if (valid) {
        var descriptorEnd = -1, fieldWidthTotal = 1;
        for (var p = 32; p < headerLength; p += 32) {
            if (bytes[p] === 0x0D) { descriptorEnd = p; break; }
            if (p + 32 > headerLength || p + 32 > bytes.length) { valid = false; break; }
            fieldWidthTotal += bytes[p + 16];
        }
        valid = valid && descriptorEnd >= 32 && descriptorEnd + 1 === headerLength && fieldWidthTotal === recordLength;
    }
    var deletedRecords = 0;
    if (valid) {
        for (var i = 0; i < count; i++) {
            if (bytes[headerLength + i * recordLength] === 0x2A) deletedRecords++;
        }
    }
    return { valid: valid, count: count, headerLength: headerLength, recordLength: recordLength, deletedRecords: deletedRecords };
}
function buildShpAndShx(records, shapeType, original) {
    var shpLength = 100, shxLength = 100 + records.length * 8;
    records.forEach(function (r) { shpLength += 8 + r.content.length; });
    if (shpLength % 2) throw new Error("Internal error: output SHP length is not word-aligned.");
    var shp = new Uint8Array(shpLength), shx = new Uint8Array(shxLength);
    var shpView = new DataView(shp.buffer), shxView = new DataView(shx.buffer);
    var header = original.slice(0, 100);
    if (header.length === 100) shp.set(header, 0);
    writeHeader(shpView, shpLength, shapeType, records);
    writeHeader(shxView, shxLength, shapeType, records);
    var offset = 100;
    records.forEach(function (r, i) {
        writeU32be(shpView, offset, i + 1);
        writeU32be(shpView, offset + 4, r.content.length / 2);
        shp.set(r.content, offset + 8);
        writeU32be(shxView, 100 + i * 8, offset / 2);
        writeU32be(shxView, 104 + i * 8, r.content.length / 2);
        offset += 8 + r.content.length;
    });
    return { shp: shp, shx: shx };
}
function writeHeader(view, byteLength, shapeType, records) {
    writeU32be(new Uint8Array(view.buffer), 0, 9994);
    view.setInt32(4, 0, false); view.setInt32(8, 0, false); view.setInt32(12, 0, false);
    view.setInt32(16, 0, false); view.setInt32(20, 0, false);
    writeU32be(new Uint8Array(view.buffer), 24, byteLength / 2);
    writeU32le(new Uint8Array(view.buffer), 28, 1000);
    writeU32le(new Uint8Array(view.buffer), 32, shapeType || 0);
    var bounds = [Infinity, Infinity, -Infinity, -Infinity];
    records.forEach(function (r) {
        var b = geometryBounds(r.content);
        if (b) {
            bounds[0] = Math.min(bounds[0], b[0]); bounds[1] = Math.min(bounds[1], b[1]);
            bounds[2] = Math.max(bounds[2], b[2]); bounds[3] = Math.max(bounds[3], b[3]);
        }
    });
    if (!Number.isFinite(bounds[0])) bounds = [0,0,0,0];
    writeF64le(new Uint8Array(view.buffer), 36, bounds[0]);
    writeF64le(new Uint8Array(view.buffer), 44, bounds[1]);
    writeF64le(new Uint8Array(view.buffer), 52, bounds[2]);
    writeF64le(new Uint8Array(view.buffer), 60, bounds[3]);
    var zRange = ordinateRange(records, "z"), mRange = ordinateRange(records, "m");
    writeF64le(new Uint8Array(view.buffer), 68, zRange[0]);
    writeF64le(new Uint8Array(view.buffer), 76, zRange[1]);
    writeF64le(new Uint8Array(view.buffer), 84, mRange[0]);
    writeF64le(new Uint8Array(view.buffer), 92, mRange[1]);
}
function ordinateRange(records, ordinate) {
    var min = Infinity, max = -Infinity;
    records.forEach(function (r) {
        var c = r.content, t = u32le(c, 0), n = 0, start = 0;
        if ([11,21].indexOf(t) !== -1) {
            if (t === 21 && ordinate !== "m") return;
            var offset = t === 21 ? 20 : (ordinate === "z" ? 20 : 28);
            if (offset + 8 <= c.length) { var value = f64le(c, offset); if (Number.isFinite(value)) { min = Math.min(min, value); max = Math.max(max, value); } }
            return;
        }
        if ([3,5,13,15,23,25,31].indexOf(t) !== -1) { n = i32le(c, 40); start = 44 + i32le(c, 36) * 4 + n * 16; }
        else if ([8,18,28].indexOf(t) !== -1) { n = i32le(c, 36); start = 40 + n * 16; }
        else return;
        if (ordinate === "z" && [11,13,15,18,31].indexOf(t) !== -1) start += 16;
        else if (ordinate === "m") {
            if ([11,13,15,18,31].indexOf(t) !== -1) start += 16 + n * 8;
            else if ([21,23,25,28].indexOf(t) === -1) return;
        } else return;
        if (start + 16 + n * 8 > c.length) return;
        var lo = f64le(c, start), hi = f64le(c, start + 8);
        if (Number.isFinite(lo) && Number.isFinite(hi)) { min = Math.min(min, lo); max = Math.max(max, hi); }
    });
    return Number.isFinite(min) ? [min, max] : [0, 0];
}
function geometryBounds(c) {
    var t = u32le(c, 0), b;
    try {
        if ([1,11,21].includes(t)) {
            var x = f64le(c, 4), y = f64le(c, 12);
            return [x,y,x,y];
        }
        if ([3,5,13,15,23,25,31].includes(t)) {
            return [f64le(c,4),f64le(c,12),f64le(c,20),f64le(c,28)];
        }
        if ([8,18,28].includes(t)) {
            return [f64le(c,4),f64le(c,12),f64le(c,20),f64le(c,28)];
        }
    } catch (e) {}
    return null;
}

/* ZIP writer using browser-native raw DEFLATE when supported. ZIP64 is not implemented. */
async function createZip(files, warnings) {
    var localParts = [], centralParts = [], offset = 0;
    if (files.length > 0xFFFF) throw new Error("ZIP contains too many files for the supported classic ZIP format.");
    var method = 0, compressedFiles = files.map(function (file) { return file.bytes; });
    if (typeof CompressionStream === "function") {
        try {
            compressedFiles = [];
            for (var c = 0; c < files.length; c++) {
                var stream = new Blob([files[c].bytes]).stream().pipeThrough(new CompressionStream("deflate-raw"));
                compressedFiles.push(new Uint8Array(await new Response(stream).arrayBuffer()));
            }
            method = 8;
        } catch (compressionError) {
            compressedFiles = files.map(function (file) { return file.bytes; });
            warnings.push("This browser could not create raw DEFLATE ZIP entries. The repaired ZIP was saved without compression.");
        }
    } else {
        warnings.push("This browser does not support ZIP compression. The repaired ZIP was saved without compression.");
    }

    var projectedSize = 22;
    files.forEach(function (file) {
        var nameLength = new TextEncoder().encode(file.name).length;
        var index = files.indexOf(file), data = file.bytes, compressed = compressedFiles[index];
        if (nameLength > 0xFFFF || data.length > 0xFFFFFFFF || compressed.length > 0xFFFFFFFF) throw new Error("An output file exceeds the supported classic ZIP limits.");
        projectedSize += 30 + nameLength + compressed.length + 46 + nameLength;
        if (projectedSize > 0xFFFFFFFF) throw new Error("ZIP would exceed the classic ZIP 4 GB limit.");
    });
    var crcTable = makeCrcTable();
    files.forEach(function (file, index) {
        var name = new TextEncoder().encode(file.name);
        var data = file.bytes;
        var compressedData = compressedFiles[index];
        var crc = crc32(data, crcTable);
        var local = new Uint8Array(30 + name.length + compressedData.length);
        var lv = new DataView(local.buffer);
        lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true);
        lv.setUint16(6, 0x0800, true); lv.setUint16(8, method, true);
        lv.setUint16(10, 0, true); lv.setUint16(12, 0, true);
        lv.setUint32(14, crc, true); lv.setUint32(18, compressedData.length, true); lv.setUint32(22, data.length, true);
        lv.setUint16(26, name.length, true); lv.setUint16(28, 0, true);
        local.set(name, 30); local.set(compressedData, 30 + name.length);
        localParts.push(local);

        var central = new Uint8Array(46 + name.length);
        var cv = new DataView(central.buffer);
        cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true);
        cv.setUint16(8, 0x0800, true); cv.setUint16(10, method, true);
        cv.setUint16(12, 0, true); cv.setUint16(14, 0, true);
        cv.setUint32(16, crc, true); cv.setUint32(20, compressedData.length, true); cv.setUint32(24, data.length, true);
        cv.setUint16(28, name.length, true); cv.setUint16(30, 0, true); cv.setUint16(32, 0, true);
        cv.setUint16(34, 0, true); cv.setUint16(36, 0, true); cv.setUint32(38, 0, true);
        cv.setUint32(42, offset, true); central.set(name, 46);
        centralParts.push(central);
        offset += local.length;
    });
    var centralSize = centralParts.reduce(function (s, p) { return s + p.length; }, 0);
    if (offset + centralSize + 22 > 0xFFFFFFFF) throw new Error("ZIP would exceed the classic ZIP 4 GB limit.");
    var end = new Uint8Array(22), ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true); ev.setUint16(4, 0, true); ev.setUint16(6, 0, true);
    ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true);
    ev.setUint32(12, centralSize, true); ev.setUint32(16, offset, true); ev.setUint16(20, 0, true);
    var total = offset + centralSize + end.length;
    var result = new Uint8Array(total), p = 0;
    localParts.forEach(function (part) { result.set(part, p); p += part.length; });
    centralParts.forEach(function (part) { result.set(part, p); p += part.length; });
    result.set(end, p);
    return result;
}
function validateBuiltShapefile(output, records, shapeType) {
    var shp = output.shp, shx = output.shx;
    if (shp.length < 100 || shx.length !== 100 + records.length * 8 ||
        u32be(shp, 0) !== 9994 || u32le(shp, 28) !== 1000 || u32le(shp, 32) !== (shapeType || 0) ||
        u32be(shp, 24) * 2 !== shp.length || u32be(shx, 24) * 2 !== shx.length) {
        throw new Error("The rebuilt SHP/SHX header verification failed. No output was created.");
    }
    var offset = 100;
    for (var i = 0; i < records.length; i++) {
        var idx = 100 + i * 8;
        if (u32be(shx, idx) * 2 !== offset || u32be(shx, idx + 4) * 2 !== records[i].content.length ||
            u32be(shp, offset) !== i + 1 || u32be(shp, offset + 4) * 2 !== records[i].content.length ||
            !validRecordContent(shp.subarray(offset + 8, offset + 8 + records[i].content.length), shapeType)) {
            throw new Error("The rebuilt geometry/index verification failed at record " + (i + 1) + ". No output was created.");
        }
        offset += 8 + records[i].content.length;
    }
    if (offset !== shp.length) throw new Error("The rebuilt SHP record count did not match its file size. No output was created.");
}
function makeCrcTable() {
    var table = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
        var c = n;
        for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
        table[n] = c >>> 0;
    }
    return table;
}
function crc32(bytes, table) {
    var crc = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i++) crc = table[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
    return (crc ^ 0xFFFFFFFF) >>> 0;
}
`;

    function registerWithToolManager() {
        var descriptor = {
            id: CONFIG.id,
            name: CONFIG.name,
            icon: CONFIG.icon,
            selector: "#" + CONFIG.buttonId,
            defaults: CONFIG.defaults,
            visible: true
        };
        window.MapToolRegistry = window.MapToolRegistry || [];
        var index = window.MapToolRegistry.findIndex(function (x) { return x.id === descriptor.id; });
        if (index < 0) window.MapToolRegistry.push(descriptor);
        else window.MapToolRegistry[index] = Object.assign({}, window.MapToolRegistry[index], descriptor);
        if (window.MapToolManager && typeof window.MapToolManager.register === "function") {
            window.MapToolManager.register(descriptor);
            if (typeof window.MapToolManager.refresh === "function") window.MapToolManager.refresh();
        }
    }

    function injectCSS() {
        if (document.getElementById("wms-shp-repair-css")) return;
        var style = document.createElement("style");
        style.id = "wms-shp-repair-css";
        style.textContent = `
#wms-shp-repair-button{position:fixed;top:${CONFIG.defaults.top}px;left:${CONFIG.defaults.left}px;width:40px;height:40px;z-index:18400;display:flex;align-items:center;justify-content:center;padding:0;border:1px solid var(--ui-border,#d7dce3);border-radius:7px;background:var(--ui-bg,#fff);color:var(--ui-text,#1d2430);box-shadow:0 1px 4px rgba(16,24,40,.16);font-size:18px;cursor:pointer}
#wms-shp-repair-button:hover,#wms-shp-repair-button.is-open{border-color:var(--ui-accent,#1f6feb);background:var(--ui-bg-hover,#eef1f5)}
#wms-shp-repair-panel{position:fixed;top:${CONFIG.defaults.top}px;left:60px;width:min(430px,calc(100vw - 76px));max-height:calc(100dvh - 16px);box-sizing:border-box;z-index:55100;display:none;flex-direction:column;overflow:hidden;background:var(--ui-bg,#fff);color:var(--ui-text,#1d2430);border:1px solid var(--ui-border,#d7dce3);border-radius:11px;box-shadow:0 10px 40px rgba(0,0,0,.25);font:12px/1.45 var(--ui-font,"Segoe UI",Roboto,system-ui,sans-serif)}
#wms-shp-repair-panel.open{display:flex}
#wms-shp-repair-panel *{box-sizing:border-box}
.wsr-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:11px 13px;background:linear-gradient(135deg,#1565c0,#0d47a1);color:#fff;flex-shrink:0}
.wsr-title{font-size:14px;font-weight:700}.wsr-sub{font-size:10px;opacity:.8}
.wsr-close{width:28px;height:28px;border:0;border-radius:5px;background:#ffffff25;color:#fff;font-size:19px;cursor:pointer}
.wsr-body{padding:12px;overflow:auto;min-height:0}
.wsr-drop{border:2px dashed var(--ui-border-strong,#aeb6c2);border-radius:8px;padding:20px 12px;text-align:center;background:var(--ui-bg-subtle,#f5f7fa);cursor:pointer}
.wsr-drop.drag{border-color:var(--ui-accent,#1f6feb);background:var(--ui-accent-soft,rgba(31,111,235,.08))}
.wsr-drop strong{display:block;font-size:13px;margin:5px 0}.wsr-muted{color:var(--ui-text-muted,#687386);font-size:10px}
.wsr-filelist{margin:10px 0;padding:0;list-style:none}.wsr-filelist li{display:flex;justify-content:space-between;gap:8px;padding:5px 7px;border-bottom:1px solid var(--ui-border-soft,#e9edf2);overflow-wrap:anywhere}
.wsr-actions{display:flex;gap:7px;margin-top:10px}.wsr-btn{min-height:36px;padding:7px 11px;border:1px solid var(--ui-border,#d7dce3);border-radius:7px;background:var(--ui-bg,#fff);color:var(--ui-text,#1d2430);font-weight:700;cursor:pointer}.wsr-btn.primary{background:var(--ui-accent,#1f6feb);border-color:var(--ui-accent,#1f6feb);color:#fff}.wsr-btn:disabled{opacity:.45;cursor:not-allowed}
.wsr-status{margin-top:10px;padding:9px;border-radius:7px;background:var(--ui-bg-subtle,#f5f7fa);white-space:pre-wrap;overflow-wrap:anywhere}.wsr-report{margin-top:10px;border:1px solid var(--ui-border,#d7dce3);border-radius:8px;padding:9px}.wsr-report h4{margin:0 0 6px;font-size:12px}.wsr-report p{margin:3px 0}.wsr-warn{color:#9a6700}.wsr-ok{color:#16803c}
@media(max-width:600px){#wms-shp-repair-button{top:${CONFIG.defaults.top}px;left:8px}#wms-shp-repair-panel{top:8px;left:8px;width:calc(100vw - 16px);max-height:calc(100dvh - 16px)}.wsr-actions{flex-wrap:wrap}.wsr-btn{flex:1}}
`;
        document.head.appendChild(style);
    }

    function createUI() {
        if (document.getElementById(CONFIG.buttonId)) return;
        button = document.createElement("button");
        button.id = CONFIG.buttonId;
        button.type = "button";
        button.title = "Shapefile Repair";
        button.setAttribute("aria-label", "Shapefile Repair");
        button.textContent = CONFIG.icon;
        document.body.appendChild(button);

        panel = document.createElement("section");
        panel.id = CONFIG.panelId;
        panel.innerHTML = `
          <div class="wsr-head"><div><div class="wsr-title">Shapefile Repair & Recovery</div><div class="wsr-sub">WEB MAP SURVEY · LOCAL PROCESSING</div></div><button class="wsr-close" type="button" aria-label="Close">×</button></div>
          <div class="wsr-body">
            <div class="wsr-drop" tabindex="0" role="button"><div style="font-size:27px">📁</div><strong>Choose shapefile components or ZIP</strong><span class="wsr-muted">Select one shapefile ZIP or matching .SHP, .SHX, .DBF, .PRJ and .CPG components. If .SHP is missing, only Null Shape records can be rebuilt.</span></div>
            <input class="wsr-input" type="file" multiple accept=".zip,.shp,.shx,.dbf,.prj,.cpg,.sbn,.sbx,.xml" hidden>
            <ul class="wsr-filelist"></ul>
            <div class="wsr-muted">Select one shapefile set at a time. Files are processed in your browser and are not uploaded.</div>
            <div class="wsr-actions"><button class="wsr-btn" data-action="clear" type="button">Clear</button><button class="wsr-btn primary" data-action="repair" type="button" disabled>Diagnose & Repair</button></div>
            <div class="wsr-status" aria-live="polite">Waiting for shapefile components.</div>
            <div class="wsr-report" hidden></div>
            <div class="wsr-actions"><button class="wsr-btn primary" data-action="download" type="button" disabled>Download repaired ZIP</button></div>
          </div>`;
        document.body.appendChild(panel);

        fileInput = panel.querySelector(".wsr-input");
        var drop = panel.querySelector(".wsr-drop");
        button.addEventListener("click", togglePanel);
        panel.querySelector(".wsr-close").addEventListener("click", closePanel);
        drop.addEventListener("click", function () { if (!busy) fileInput.click(); });
        drop.addEventListener("keydown", function (e) { if ((e.key === "Enter" || e.key === " ") && !busy) fileInput.click(); });
        fileInput.addEventListener("change", function () { setFiles(Array.from(fileInput.files || [])); });
        ["dragenter", "dragover"].forEach(function (name) {
            drop.addEventListener(name, function (e) { e.preventDefault(); drop.classList.add("drag"); });
        });
        ["dragleave", "drop"].forEach(function (name) {
            drop.addEventListener(name, function (e) { e.preventDefault(); drop.classList.remove("drag"); });
        });
        drop.addEventListener("drop", function (e) { if (!busy) setFiles(Array.from(e.dataTransfer.files || [])); });
        panel.querySelector('[data-action="clear"]').addEventListener("click", clearFiles);
        panel.querySelector('[data-action="repair"]').addEventListener("click", runRepair);
        panel.querySelector('[data-action="download"]').addEventListener("click", downloadZip);
        document.addEventListener("keydown", function (e) { if (e.key === "Escape" && panel.classList.contains("open")) closePanel(); });
        document.addEventListener("maptool:editmode", closePanel);
        window.addEventListener("resize", positionPanel);
    }

    function togglePanel() {
        if (!panel) return;
        if (panel.classList.contains("open")) closePanel();
        else {
            panel.classList.add("open");
            button.classList.add("is-open");
            positionPanel();
        }
    }
    function closePanel() {
        if (panel) panel.classList.remove("open");
        if (panel) panel.style.top = "";
        if (button) button.classList.remove("is-open");
    }
    function positionPanel() {
        if (!panel || !panel.classList.contains("open")) return;
        if (window.MapToolManager && typeof window.MapToolManager.layoutPanels === "function") {
            window.MapToolManager.layoutPanels();
            return;
        }
        var preferredTop = window.matchMedia("(max-width: 600px)").matches ? 8 : CONFIG.defaults.top;
        var maxTop = Math.max(8, window.innerHeight - panel.getBoundingClientRect().height - 8);
        panel.style.top = Math.min(preferredTop, maxTop) + "px";
    }
    function setStatus(text) {
        panel.querySelector(".wsr-status").textContent = text;
        positionPanel();
    }
    function canRepairSelectedFiles(files) {
        var zipFiles = files.filter(function (file) { return /\.zip$/i.test(file.name); });
        if (zipFiles.length) return zipFiles.length === 1 && files.length === 1;
        var shpFiles = files.filter(function (file) { return /\.shp$/i.test(file.name); });
        if (shpFiles.length) return shpFiles.length === 1;
        var shxFiles = files.filter(function (file) { return /\.shx$/i.test(file.name); });
        if (shxFiles.length !== 1) return false;
        var shxBase = shxFiles[0].name.replace(/\.[^.]+$/, "").toLowerCase();
        return files.filter(function (file) {
            return /\.dbf$/i.test(file.name) &&
                file.name.replace(/\.[^.]+$/, "").toLowerCase() === shxBase;
        }).length === 1;
    }
    function setFiles(files) {
        selectedFiles = files.filter(function (f) {
            return /\.(zip|shp|shx|dbf|prj|cpg|sbn|sbx|xml)$/i.test(f.name);
        });
        renderFiles();
        panel.querySelector('[data-action="repair"]').disabled = !canRepairSelectedFiles(selectedFiles) || busy;
        panel.querySelector(".wsr-report").hidden = true;
        panel.querySelector('[data-action="download"]').disabled = true;
        setStatus(selectedFiles.length ? "Files selected. Ready to diagnose." : "No supported shapefile components selected.");
    }
    function renderFiles() {
        var list = panel.querySelector(".wsr-filelist");
        list.innerHTML = "";
        selectedFiles.forEach(function (f) {
            var li = document.createElement("li");
            var name = document.createElement("span");
            var size = document.createElement("span");
            name.textContent = f.name;
            size.className = "wsr-muted";
            size.textContent = formatBytes(f.size);
            li.append(name, size);
            list.appendChild(li);
        });
        positionPanel();
    }
    function clearFiles() {
        if (busy) return;
        selectedFiles = [];
        fileInput.value = "";
        renderFiles();
        panel.querySelector('[data-action="repair"]').disabled = true;
        panel.querySelector('[data-action="download"]').disabled = true;
        panel.querySelector(".wsr-report").hidden = true;
        setStatus("Waiting for shapefile components.");
    }
    function formatBytes(n) {
        if (!Number.isFinite(n)) return "";
        if (n < 1024) return n + " B";
        if (n < 1048576) return (n / 1024).toFixed(1) + " KB";
        return (n / 1048576).toFixed(1) + " MB";
    }
    function setBusy(value) {
        busy = value;
        panel.querySelector('[data-action="repair"]').disabled = value || !canRepairSelectedFiles(selectedFiles);
        panel.querySelector('[data-action="clear"]').disabled = value;
        panel.querySelector(".wsr-drop").style.pointerEvents = value ? "none" : "";
    }
    function terminateWorker() {
        if (worker) worker.terminate();
        worker = null;
        if (workerObjectURL) URL.revokeObjectURL(workerObjectURL);
        workerObjectURL = null;
    }
    async function runRepair() {
        if (busy || !selectedFiles.length) return;
        var selectedSize = selectedFiles.reduce(function (total, file) { return total + file.size; }, 0);
        if (selectedSize > 536870912) {
            setStatus("Selected files exceed the 512 MB safety limit. Process a smaller dataset or split the source dataset first.");
            return;
        }
        var shpFiles = selectedFiles.filter(function (f) { return /\.shp$/i.test(f.name); });
        if (!canRepairSelectedFiles(selectedFiles)) {
            setStatus(shpFiles.length
                ? "Please select one .shp file and its matching components, or select a single ZIP."
                : "Select one shapefile ZIP, or one matching set of components.");
            return;
        }
        setBusy(true);
        panel.querySelector(".wsr-report").hidden = true;
        panel.querySelector('[data-action="download"]').disabled = true;
        setStatus("Reading files…");
        try {
            var payload = [];
            for (var i = 0; i < selectedFiles.length; i++) {
                var file = selectedFiles[i];
                payload.push({ name: file.name, buffer: await file.arrayBuffer() });
            }
            workerObjectURL = URL.createObjectURL(new Blob(
                [INLINE_REPAIR_WORKER_SOURCE],
                { type: "text/javascript" }
            ));
            worker = new Worker(workerObjectURL);
            worker.onmessage = function (event) {
                var data = event.data || {};
                if (data.type === "progress") {
                    setStatus(data.message || "Processing…");
                    return;
                }
                if (data.type === "error") {
                    setStatus("Repair failed: " + data.message);
                    setBusy(false);
                    terminateWorker();
                    return;
                }
                if (data.type === "done") {
                    window.__WMS_SHAPEFILE_REPAIR_RESULT__ = data;
                    renderReport(data.report || {});
                    setStatus("Repair completed. Review the report before downloading.");
                    panel.querySelector('[data-action="download"]').disabled = !data.zipBuffer;
                    setBusy(false);
                    terminateWorker();
                }
            };
            worker.onerror = function (event) {
                setStatus("Worker error: " + (event.message || "Unknown processing error"));
                setBusy(false);
                terminateWorker();
            };
            worker.postMessage({ files: payload }, payload.map(function (x) { return x.buffer; }));
        } catch (error) {
            setStatus("Could not start repair: " + error.message);
            setBusy(false);
            terminateWorker();
        }
    }
    function renderReport(report) {
        var box = panel.querySelector(".wsr-report");
        box.hidden = false;
        box.innerHTML = "";
        var heading = document.createElement("h4");
        heading.textContent = "Recovery report";
        box.appendChild(heading);
        var rows = [
            ["Repair mode", report.mode || "—"],
            ["Geometry records in output", report.outputRecords == null ? "—" : report.outputRecords],
            ["Valid records recovered", report.recoveredRecords == null ? "—" : report.recoveredRecords],
            ["Damaged / replaced with Null Shape", report.nullRecords == null ? "—" : report.nullRecords],
            ["Existing Null Shapes", report.existingNullShapes == null ? "—" : report.existingNullShapes],
            ["DBF records", report.dbfRecords == null ? "Not supplied / unreadable" : report.dbfRecords],
            ["DBF rows marked deleted", report.deletedDbfRecords == null ? "—" : report.deletedDbfRecords],
            ["SHX entries rebuilt", report.shxEntries == null ? "—" : report.shxEntries],
            ["Warnings", (report.warnings || []).length]
        ];
        rows.forEach(function (row) {
            var p = document.createElement("p");
            var strong = document.createElement("strong");
            strong.textContent = row[0] + ": ";
            p.append(strong, document.createTextNode(String(row[1])));
            box.appendChild(p);
        });
        (report.warnings || []).forEach(function (warning) {
            var p = document.createElement("p");
            p.className = "wsr-warn";
            p.textContent = "⚠ " + warning;
            box.appendChild(p);
        });
        var ok = document.createElement("p");
        ok.className = "wsr-ok";
        ok.textContent = "✓ Original uploaded files were not modified.";
        box.appendChild(ok);
        positionPanel();
    }
    function downloadZip() {
        var result = window.__WMS_SHAPEFILE_REPAIR_RESULT__;
        if (!result || !result.zipBuffer) return;
        var blob = new Blob([result.zipBuffer], { type: "application/zip" });
        var url = URL.createObjectURL(blob);
        var a = document.createElement("a");
        a.href = url;
        a.download = result.zipName || "repaired-shapefile.zip";
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 30000);
    }

    function init() {
        injectCSS();
        createUI();
        registerWithToolManager();
        console.info("[Shapefile Repair] v1.0.0 initialized.");
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
    else init();
})();
