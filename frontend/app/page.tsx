'use client';

import { useState } from 'react';
import UrlInput from '../components/UrlInput';
import FormatSelector from '../components/FormatSelector';
import CookieModal from '../components/CookieModal';
import Toast from '../components/Toast';
import { useToast } from '../hooks/useToast';
import { api } from '../lib/api';
import { Calculator, Upload, ShieldAlert } from 'lucide-react';

export default function Home() {
  const [loading, setLoading] = useState(false);
  const [videoInfo, setVideoInfo] = useState<any>(null);
  const { toasts, removeToast, success, error: showError, info } = useToast();
  const [showPlaylistCalc, setShowPlaylistCalc] = useState(false);
  const [playlistStats, setPlaylistStats] = useState<any>(null);
  const [showCookieModal, setShowCookieModal] = useState(false);
  const [cookieId, setCookieId] = useState<string | null>(null);
  const [cookieName, setCookieName] = useState<string | null>(null);


  const handleSearch = async (url: string) => {
    setLoading(true);
    setVideoInfo(null);
    setPlaylistStats(null);

    // Check if it's a playlist calc request or normal info
    try {
      if (showPlaylistCalc) {
        const stats = await api.calculatePlaylist(url);
        setPlaylistStats(stats);
        success('Playlist duration calculated!');
      } else {
        const info = await api.getInfo(url, cookieId || undefined);
        console.log("Fetched Video Info:", info); // Debug logging
        setVideoInfo(info);
        success('Video info loaded successfully!');
      }
    } catch (err: any) {
      showError(err.response?.data?.detail || "Failed to fetch information. Check the URL.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen p-6 md:p-12 relative overflow-hidden">
      {/* Background Decor */}
      <div className="absolute top-0 left-1/4 w-96 h-96 bg-purple-600/10 rounded-full blur-3xl -z-10" />
      <div className="absolute bottom-0 right-1/4 w-96 h-96 bg-blue-600/10 rounded-full blur-3xl -z-10" />

      <div className="max-w-6xl mx-auto">
        <nav className="flex justify-end gap-4 mb-12">
          <button
            onClick={() => setShowPlaylistCalc(!showPlaylistCalc)}
            className={`flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium transition-colors ${showPlaylistCalc ? 'bg-purple-600 text-white shadow-lg shadow-purple-500/25' : 'bg-slate-800/50 text-slate-400 hover:text-white'}`}
          >
            <Calculator size={16} /> Playlist Calc
          </button>
          <button
            onClick={() => setShowCookieModal(true)}
            className={`flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium transition-colors ${cookieId ? 'bg-green-600/20 text-green-400 border border-green-500/30' : 'bg-slate-800/50 text-slate-400 hover:text-white'}`}
          >
            {cookieId ? (
              <>
                <ShieldAlert size={16} />
                Cookies Active
              </>
            ) : (
              <>
                <Upload size={16} />
                Cookies
              </>
            )}
          </button>
        </nav>

        <CookieModal
          isOpen={showCookieModal}
          onClose={() => setShowCookieModal(false)}
          onCookieUploaded={(id, name) => {
            setCookieId(id);
            setCookieName(name);
            success('Cookies uploaded successfully!');
          }}
        />

        {/* Toast Notifications */}
        {toasts.map(toast => (
          <Toast
            key={toast.id}
            message={toast.message}
            type={toast.type}
            onClose={() => removeToast(toast.id)}
          />
        ))}

        <UrlInput onSearch={handleSearch} loading={loading} />

        {showPlaylistCalc && playlistStats && (
          <div className="max-w-xl mx-auto mt-8 glass-panel p-6 rounded-2xl text-center">
            <h3 className="text-lg font-medium text-slate-300 mb-2">Playlist Duration</h3>
            <div className="text-4xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-green-400 to-blue-500">
              {playlistStats.formatted}
            </div>
            <div className="text-slate-500 mt-2 text-sm">{playlistStats.video_count} videos • {playlistStats.title}</div>
          </div>
        )}

        {videoInfo && (
          <div className="mt-12 space-y-8 animate-in fade-in slide-in-from-bottom-8">
            <div className="flex flex-col md:flex-row gap-8 items-start max-w-4xl mx-auto">
              {videoInfo.thumbnail && (
                <img
                  src={videoInfo.thumbnail}
                  alt={videoInfo.title}
                  className="w-full md:w-80 rounded-xl shadow-2xl border border-white/10"
                />
              )}
              <div className="flex-1 space-y-3">
                <h2 className="text-2xl font-bold leading-tight">{videoInfo.title}</h2>
                <div className="flex flex-wrap gap-4 text-sm text-slate-400">
                  {videoInfo.duration && <span>{Math.floor(videoInfo.duration / 60)}:{(videoInfo.duration % 60).toString().padStart(2, '0')}</span>}
                  <span>•</span>
                  <span>{videoInfo.uploader}</span>
                  <span>•</span>
                  <span>{Number(videoInfo.view_count).toLocaleString()} views</span>
                </div>
              </div>
            </div>

            {videoInfo.formats && <FormatSelector formats={videoInfo.formats} videoUrl={videoInfo.webpage_url || videoInfo.original_url} cookieId={cookieId} />}
          </div>
        )}
      </div>
    </main>
  );
}
