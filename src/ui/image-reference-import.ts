const MAX_BITMAP_SIZE_MM = 150;
const PIXELS_PER_INCH = 96;

export type ImportedImageReference = {
    dataUrl: string;
    widthMm: number;
    heightMm: number;
    name: string;
};

export function parseSvgLengthInMm(value: string | undefined): number | undefined {
    if (!value) return undefined;
    const match = /^\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)\s*(mm|cm|in|px|pt|pc|q)?\s*$/i.exec(value);
    if (!match) return undefined;
    const length = Number(match[1]);
    if (!Number.isFinite(length) || length <= 0) return undefined;
    const unit = (match[2] ?? "mm").toLowerCase();
    const factor = unit === "mm" ? 1
        : unit === "cm" ? 10
            : unit === "in" ? 25.4
                : unit === "px" ? 25.4 / PIXELS_PER_INCH
                    : unit === "pt" ? 25.4 / 72
                        : unit === "pc" ? 25.4 / 6
                            : 0.25;
    return length * factor;
}

export function getSvgImageDimensionsInMm(source: string): { widthMm: number; heightMm: number } {
    const rootTag = /<svg\b[^>]*>/i.exec(source)?.[0];
    if (!rootTag) throw new Error("The SVG file does not have an <svg> root element.");
    const attribute = (name: string) => {
        const match = new RegExp(`(?:\\s|^)${name}\\s*=\\s*(["'])(.*?)\\1`, "i").exec(rootTag);
        return match?.[2];
    };
    const viewBoxValues = attribute("viewBox")?.trim().split(/[\s,]+/).map(Number);
    const viewBoxWidth = viewBoxValues?.length === 4 && Number.isFinite(viewBoxValues[2]) && viewBoxValues[2] > 0
        ? viewBoxValues[2]
        : undefined;
    const viewBoxHeight = viewBoxValues?.length === 4 && Number.isFinite(viewBoxValues[3]) && viewBoxValues[3] > 0
        ? viewBoxValues[3]
        : undefined;
    let widthMm = parseSvgLengthInMm(attribute("width"));
    let heightMm = parseSvgLengthInMm(attribute("height"));

    if (widthMm === undefined && heightMm === undefined && viewBoxWidth && viewBoxHeight) {
        widthMm = viewBoxWidth;
        heightMm = viewBoxHeight;
    } else if (widthMm === undefined && heightMm && viewBoxWidth && viewBoxHeight) {
        widthMm = heightMm * viewBoxWidth / viewBoxHeight;
    } else if (heightMm === undefined && widthMm && viewBoxWidth && viewBoxHeight) {
        heightMm = widthMm * viewBoxHeight / viewBoxWidth;
    }

    if (!widthMm || !heightMm) {
        throw new Error("The SVG needs a physical width and height, or a viewBox to determine its size.");
    }
    return { widthMm, heightMm };
}

export function getBitmapImageDimensionsInMm(widthPixels: number, heightPixels: number): { widthMm: number; heightMm: number } {
    if (![widthPixels, heightPixels].every(value => Number.isFinite(value) && value > 0)) {
        throw new Error("The bitmap image has invalid dimensions.");
    }
    const originalWidth = widthPixels * 25.4 / PIXELS_PER_INCH;
    const originalHeight = heightPixels * 25.4 / PIXELS_PER_INCH;
    const scale = Math.min(1, MAX_BITMAP_SIZE_MM / Math.max(originalWidth, originalHeight));
    return { widthMm: originalWidth * scale, heightMm: originalHeight * scale };
}

function bytesToDataUrl(bytes: Uint8Array, mimeType: string): string {
    let binary = "";
    const chunkSize = 0x8000;
    for (let index = 0; index < bytes.length; index += chunkSize) {
        binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
    }
    return `data:${mimeType};base64,${btoa(binary)}`;
}

function getImageMimeType(file: File): string {
    if (file.type.startsWith("image/")) return file.type;
    const extension = file.name.split(".").pop()?.toLowerCase();
    const types: Record<string, string> = {
        svg: "image/svg+xml",
        png: "image/png",
        jpg: "image/jpeg",
        jpeg: "image/jpeg",
        gif: "image/gif",
        webp: "image/webp",
        bmp: "image/bmp",
        avif: "image/avif"
    };
    return types[extension ?? ""] ?? "";
}

function getRasterDimensions(dataUrl: string): Promise<{ width: number; height: number }> {
    return new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
        image.onerror = () => reject(new Error("The selected image could not be decoded by this browser."));
        image.src = dataUrl;
    });
}

export async function importImageReferenceFile(file: File): Promise<ImportedImageReference> {
    const mimeType = getImageMimeType(file);
    if (!mimeType) throw new Error("Choose an SVG or supported bitmap image.");
    const isSvg = mimeType === "image/svg+xml" || file.name.toLowerCase().endsWith(".svg");
    const data = new Uint8Array(await file.arrayBuffer());
    const dataUrl = bytesToDataUrl(data, isSvg ? "image/svg+xml" : mimeType);
    const dimensions = isSvg
        ? getSvgImageDimensionsInMm(new TextDecoder().decode(data))
        : await getRasterDimensions(dataUrl).then(({ width, height }) =>
            getBitmapImageDimensionsInMm(width, height));
    return { dataUrl, ...dimensions, name: file.name };
}
