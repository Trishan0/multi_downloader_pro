'use client';

import { useState } from 'react';
import { api } from '../lib/api';
import { getRecommendedLabel } from '../utils/formatRecommendations';
import axios from 'axios';
import { Download, Music, Video, FileVideo, Star } from 'lucide-react';

interface Format {
    format_id: string;
    ext: string;
    resolution: string;
    size_str: string;
    vcodec: string;
    acodec: string;
    has_video: boolean;
    has_audio: boolean;
    format_note?: string;
    merged_size_str?: string;
}

interface FormatSelectorProps {
    formats: Format[];
    videoUrl: string;
    cookieId: string | null;
}

export default function FormatSelector({ formats, videoUrl, cookieId }: FormatSelectorProps) {
    const [downloadingId, setDownloadingId] = useState<string | null>(null);
    const [currentJobId, setCurrentJobId] = useState<string | null>(null);
    const [progress, setProgress] = useState<number>(0);
    const [statusText, setStatusText] = useState<string>('');
    const [activeTab, setActiveTab] = useState<'merged' | 'video' | 'audio'>('merged');
    const [activeSubTab, setActiveSubTab] = useState<'all' | 'mp4' | 'webm'>('all');

    // Categorize formats
    // Categorize formats
    const audioFormats = formats.filter(f => f.has_audio && !f.has_video);
    const videoOnlyFormats = formats.filter(f => f.has_video && !f.has_audio);

    // Merged formats now include:
    // 1. High quality video-only formats (which we merge with audio in backend)
    // 2. Pre-muxed video+audio formats (common in TikTok, some YT resolutions)
    const mergedFormats = formats.filter(f =>
        (f.has_video && !f.has_audio) ||             // Video Only (will be merged)
        (f.has_video && f.has_audio)                 // Already Merged
    );

    const activeFormatsRaw = activeTab === 'audio' ? audioFormats : (activeTab === 'video' ? videoOnlyFormats : mergedFormats);

    const activeFormats = activeFormatsRaw.filter(f => {
        if (activeSubTab === 'all') return true;
        // Simple check: does extension contain the filter?
        return f.ext.includes(activeSubTab);
    });

    const handleDownload = async (formatId: string, ext: string) => {
        setDownloadingId(formatId);
        setProgress(0);
        setStatusText('Starting download...');

        // Logic for Merged downloads: Append +bestaudio
        let finalFormatId = formatId;
        if (activeTab === 'merged') {
            const format = formats.find(f => f.format_id === formatId);
            if (format && !format.has_audio) {
                finalFormatId = `${formatId}+bestaudio`;
            }
        }

        try {
            // Start Async Job
            const { job_id } = await api.startDownload(videoUrl, finalFormatId, cookieId);

            // Poll for progress
            const interval = setInterval(async () => {
                try {
                    const status = await api.getProgress(job_id);

                    if (status.status === 'downloading') {
                        setProgress(status.percent);
                        setStatusText(`Downloading... ${status.percent.toFixed(1)}%`);
                    } else if (status.status === 'processing') {
                        setProgress(99);
                        setStatusText('Processing / Merging...');
                    } else if (status.status === 'completed') {
                        clearInterval(interval);
                        setProgress(100);
                        setStatusText('Completed! Starting download...');

                        // Trigger File Download in Browser
                        window.location.href = api.getDownloadFileUrl(job_id);

                        // Reset UI after delay
                        setTimeout(() => {
                            setDownloadingId(null);
                            setProgress(0);
                            setStatusText('');
                        }, 3000);
                    } else if (status.status === 'error') {
                        clearInterval(interval);
                        setStatusText('Error occurred');
                        setDownloadingId(null);
                    }
                } catch (e) {
                    console.error("Polling error", e);
                    // Don't stop polling immediately on transient network error, but maybe warn
                }
            }, 1000);

        } catch (error) {
            console.error(error);
            setDownloadingId(null);
            setStatusText('Failed to start');
        }
    };

    const handleCancelDownload = async () => {
        if (!downloadingId) return;

        try {
            // Get the current job_id from the state (we need to store this)
            // For now, we'll need to track the job_id when we start the download
            setStatusText('Cancelling...');
            // We'll pass job_id through state
        } catch (error) {
            console.error('Cancel failed:', error);
        }
    };

    return (
        <div className="glass-panel rounded-2xl p-6 w-full max-w-4xl mx-auto mt-8 animate-in fade-in slide-in-from-bottom-4">
            <h2 className="text-xl font-semibold mb-4 flex items-center gap-2">
                <Download size={20} className="text-blue-400" />
                Available Formats
            </h2>

            <div className="flex gap-2 mb-6 bg-slate-800/50 p-1 rounded-xl w-fit">
                <button
                    onClick={() => setActiveTab('merged')}
                    className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${activeTab === 'merged' ? 'bg-blue-600 text-white shadow-lg' : 'text-slate-400 hover:text-white'}`}
                >
                    Video + Audio
                </button>
                <button
                    onClick={() => setActiveTab('video')}
                    className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${activeTab === 'video' ? 'bg-blue-600 text-white shadow-lg' : 'text-slate-400 hover:text-white'}`}
                >
                    Video Only
                </button>
                <button
                    onClick={() => setActiveTab('audio')}
                    className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${activeTab === 'audio' ? 'bg-blue-600 text-white shadow-lg' : 'text-slate-400 hover:text-white'}`}
                >
                    Audio Only
                </button>
            </div>

            {/* Sub-Category Filters */}
            <div className="flex gap-2 mb-6 items-center">
                <span className="text-sm text-slate-500 mr-2">Extension:</span>
                <button
                    onClick={() => setActiveSubTab('all')}
                    className={`px-3 py-1 rounded-full text-xs font-medium border transition-all ${activeSubTab === 'all' ? 'bg-white text-slate-900 border-white' : 'border-slate-700 text-slate-400 hover:border-slate-500'}`}
                >
                    All
                </button>
                <button
                    onClick={() => setActiveSubTab('mp4')}
                    className={`px-3 py-1 rounded-full text-xs font-medium border transition-all ${activeSubTab === 'mp4' ? 'bg-white text-slate-900 border-white' : 'border-slate-700 text-slate-400 hover:border-slate-500'}`}
                >
                    MP4
                </button>
                <button
                    onClick={() => setActiveSubTab('webm')}
                    className={`px-3 py-1 rounded-full text-xs font-medium border transition-all ${activeSubTab === 'webm' ? 'bg-white text-slate-900 border-white' : 'border-slate-700 text-slate-400 hover:border-slate-500'}`}
                >
                    WEBM
                </button>
            </div>

            <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                    <thead>
                        <tr className="border-b border-white/10 text-slate-400">
                            <th className="pb-3 pl-4">Quality</th>
                            <th className="pb-3">Format</th>
                            <th className="pb-3">Size</th>
                            <th className="pb-3">Codecs</th>
                            <th className="pb-3 pr-4 text-right">Action</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                        {activeFormats.length === 0 && (
                            <tr>
                                <td colSpan={5} className="py-8 text-center text-slate-500">
                                    No formats available for this category.
                                </td>
                            </tr>
                        )}
                        {activeFormats.map((f) => {
                            const recommendedLabel = getRecommendedLabel(f.format_id, formats);
                            return (
                                <tr key={f.format_id} className="hover:bg-white/5 transition-colors group">
                                    <td className="py-3 pl-4 font-medium text-slate-200">
                                        <div className="flex items-center gap-2">
                                            {f.has_video ? <Video size={16} className="text-purple-400" /> : <Music size={16} className="text-pink-400" />}
                                            {f.resolution || (f.has_audio ? 'Audio Only' : 'Unknown')}
                                            {f.format_note && <span className="text-xs bg-slate-800 px-2 py-0.5 rounded text-slate-400">{f.format_note}</span>}
                                            {recommendedLabel && (
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-gradient-to-r from-yellow-500/20 to-orange-500/20 text-yellow-300 border border-yellow-500/30">
                                                    <Star size={12} className="fill-current" />
                                                    {recommendedLabel}
                                                </span>
                                            )}
                                        </div>
                                    </td>
                                    <td className="py-3 text-slate-400 uppercase">{f.ext}</td>
                                    <td className="py-3 text-slate-400 font-mono">
                                        {/* Show merged size if in merged tab and available, otherwise normal size */}
                                        {activeTab === 'merged' && f.merged_size_str ? (
                                            <span className="text-green-400">{f.merged_size_str}</span>
                                        ) : (
                                            f.size_str
                                        )}
                                    </td>
                                    <td className="py-3 text-slate-500 text-xs truncate max-w-[150px]">
                                        {f.vcodec !== 'none' ? f.vcodec : ''} {f.acodec !== 'none' ? `+ ${f.acodec}` : ''}
                                    </td>
                                    <td className="py-3 pr-4 text-right">
                                        {downloadingId === f.format_id ? (
                                            <div className="w-24">
                                                <div className="text-[10px] text-center mb-1 text-slate-300">{progress > 0 ? `${progress.toFixed(0)}%` : '...'}</div>
                                                <div className="h-1.5 w-full bg-slate-700 rounded-full overflow-hidden">
                                                    <div
                                                        className="h-full bg-blue-500 transition-all duration-300"
                                                        style={{ width: `${progress}%` }}
                                                    />
                                                </div>
                                            </div>
                                        ) : (
                                            <button
                                                onClick={() => handleDownload(f.format_id, f.ext)}
                                                disabled={!!downloadingId}
                                                className="px-4 py-1.5 bg-blue-600/20 hover:bg-blue-600 text-blue-400 hover:text-white rounded-lg transition-all text-xs font-medium border border-blue-500/20 hover:border-blue-500 disabled:opacity-50 disabled:cursor-not-allowed"
                                            >
                                                Download
                                            </button>
                                        )}
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </div>
    );
}
