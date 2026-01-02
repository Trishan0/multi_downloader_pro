import { Search, Youtube, Link as LinkIcon } from 'lucide-react';
import { useState } from 'react';

interface UrlInputProps {
    onSearch: (url: string) => void;
    loading: boolean;
}

export default function UrlInput({ onSearch, loading }: UrlInputProps) {
    const [url, setUrl] = useState('');

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (url.trim()) {
            onSearch(url.trim());
        }
    };

    return (
        <div className="w-full max-w-3xl mx-auto space-y-6">
            <div className="text-center space-y-2">
                <h1 className="text-4xl md:text-5xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-blue-400 to-purple-500">
                    Multi Downloader Pro
                </h1>
                <p className="text-slate-400">Download videos from YouTube, Patreon, and more in premium quality.</p>
            </div>

            <form onSubmit={handleSubmit} className="relative group">
                <div className="absolute inset-0 bg-blue-500/20 blur-xl rounded-full opacity-0 group-hover:opacity-100 transition-opacity" />
                <div className="relative flex items-center p-2 glass-panel rounded-full">
                    <div className="pl-4 text-slate-400">
                        <LinkIcon size={20} />
                    </div>
                    <input
                        type="text"
                        className="flex-1 bg-transparent border-none text-white placeholder:text-slate-500 focus:ring-0 px-4 py-2"
                        placeholder="Paste video or playlist URL here..."
                        value={url}
                        onChange={(e) => setUrl(e.target.value)}
                        disabled={loading}
                    />
                    <button
                        type="submit"
                        disabled={loading}
                        className="p-3 bg-blue-600 rounded-full hover:bg-blue-500 text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                        {loading ? (
                            <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        ) : (
                            <Search size={20} />
                        )}
                    </button>
                </div>
            </form>

            <div className="flex justify-center gap-6 text-slate-500">
                <div className="flex items-center gap-2 text-sm uppercase tracking-wider">
                    <Youtube size={16} /> YouTube
                </div>
                <div className="flex items-center gap-2 text-sm uppercase tracking-wider">
                    <span>P</span> Patreon
                </div>
            </div>
        </div>
    );
}
