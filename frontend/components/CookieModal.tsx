import { X, Upload, Check } from 'lucide-react';
import { useState } from 'react';
import { api } from '../lib/api';

interface CookieModalProps {
    isOpen: boolean;
    onClose: () => void;
    onCookieUploaded: (id: string, name: string) => void;
}

export default function CookieModal({ isOpen, onClose, onCookieUploaded }: CookieModalProps) {
    const [uploading, setUploading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    if (!isOpen) return null;

    const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        setUploading(true);
        setError(null);

        const formData = new FormData();
        formData.append('file', file);

        try {
            // We need to access axios directly or add upload method to api
            // Quick fix using fetch for this specific internal component
            const response = await fetch('http://localhost:8000/api/cookies', {
                method: 'POST',
                body: formData
            });

            if (!response.ok) throw new Error("Upload failed");

            const data = await response.json();
            onCookieUploaded(data.cookie_id, data.filename);
            onClose();
        } catch (err) {
            setError("Failed to upload cookie file");
        } finally {
            setUploading(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm animate-in fade-in">
            <div className="bg-slate-900 border border-white/10 p-6 rounded-2xl w-full max-w-md relative shadow-2xl">
                <button onClick={onClose} className="absolute top-4 right-4 text-slate-400 hover:text-white">
                    <X size={20} />
                </button>

                <h3 className="text-xl font-bold mb-2">Upload Cookies</h3>
                <p className="text-slate-400 text-sm mb-6">
                    Upload a Netscape formatted cookies.txt file to access premium or age-restricted content.
                </p>

                <div className="border-2 border-dashed border-slate-700 hover:border-blue-500 rounded-xl p-8 text-center transition-colors cursor-pointer relative">
                    <input
                        type="file"
                        accept=".txt"
                        onChange={handleFileChange}
                        className="absolute inset-0 opacity-0 cursor-pointer"
                        disabled={uploading}
                    />
                    <div className="flex flex-col items-center gap-3">
                        <div className="p-4 bg-slate-800 rounded-full text-blue-400">
                            {uploading ? <div className="animate-spin w-6 h-6 border-2 border-current border-t-transparent rounded-full" /> : <Upload size={24} />}
                        </div>
                        <div className="font-medium text-slate-200">
                            {uploading ? "Uploading..." : "Click to browse"}
                        </div>
                        <div className="text-xs text-slate-500">
                            Supports .txt files only
                        </div>
                    </div>
                </div>

                {error && <p className="text-red-400 text-sm mt-4 text-center">{error}</p>}
            </div>
        </div>
    );
}
