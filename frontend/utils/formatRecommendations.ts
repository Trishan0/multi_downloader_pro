interface Format {
    format_id: string;
    resolution?: string;
    filesize?: number;
    filesize_approx?: number;
    tbr?: number;
    ext: string;
    has_video: boolean;
    has_audio: boolean;
    vcodec?: string;
    acodec?: string;
}

export function getBestFormat(formats: Format[]): string | null {
    if (!formats || formats.length === 0) return null;

    // Score each format based on multiple factors
    const scoredFormats = formats.map(f => {
        let score = 0;

        // Resolution score (higher is better)
        if (f.resolution) {
            const height = parseInt(f.resolution.split('x')[1] || '0');
            if (height >= 1080) score += 100;
            else if (height >= 720) score += 80;
            else if (height >= 480) score += 60;
            else score += 40;
        }

        // Prefer MP4 for compatibility
        if (f.ext === 'mp4') score += 20;

        // Prefer formats with both audio and video
        if (f.has_audio && f.has_video) score += 30;

        // Prefer smaller file sizes for same quality (efficiency)
        const size = f.filesize || f.filesize_approx || 0;
        if (size > 0 && size < 50 * 1024 * 1024) { // < 50MB bonus
            score += 10;
        }

        // Bitrate bonus
        if (f.tbr && f.tbr > 500) score += 15;

        return { format: f, score };
    });

    // Sort by score and return the best
    scoredFormats.sort((a, b) => b.score - a.score);
    return scoredFormats[0]?.format.format_id || null;
}

export function getRecommendedLabel(formatId: string, formats: Format[]): string | null {
    const bestId = getBestFormat(formats);
    if (bestId === formatId) {
        const format = formats.find(f => f.format_id === formatId);
        if (format?.resolution) {
            const height = parseInt(format.resolution.split('x')[1] || '0');
            if (height >= 1080) return 'Best Quality';
            if (height >= 720) return 'Recommended';
        }
        return 'Best Choice';
    }
    return null;
}
