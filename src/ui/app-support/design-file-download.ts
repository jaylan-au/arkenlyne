export function getFilenameWithoutExtension(filename: string): string {
    return filename.replace(/\.[^.]*$/, '').trim();
}

export function downloadDesignFile(json: string, designName?: string): void {
    const filename = (designName || 'pattern-design').replace(/[^a-z0-9_-]+/gi, '-') + '.json';
    const downloadUrl = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = downloadUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(downloadUrl);
}
