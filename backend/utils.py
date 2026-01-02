import json
import os
import shutil
import time
import shutil
import time
import subprocess
import uuid
import re

# In-memory storage for jobs (In production, use Redis/DB)
jobs = {}

def update_job_progress(job_id, status, percent=None, total_size=None, speed=None, filename=None, process=None):
    if job_id in jobs:
        jobs[job_id].update({
            "status": status,
            "percent": percent if percent is not None else jobs[job_id].get("percent"),
            "total_size": total_size if total_size is not None else jobs[job_id].get("total_size"),
            "speed": speed if speed is not None else jobs[job_id].get("speed"),
            "filename": filename if filename is not None else jobs[job_id].get("filename"),
            "process": process if process is not None else jobs[job_id].get("process")
        })

def process_download_background(job_id: str, url: str, format_id: str, cookies_path: str = None):
    """
    Runs download in background, capturing progress updates.
    """
    job_dir = os.path.join("temp_downloads", job_id)
    os.makedirs(job_dir, exist_ok=True)
    
    # Use title in filename
    output_template = f"{job_dir}/%(title)s.%(ext)s"
    
    cmd = [
        "yt-dlp",
        "-f", format_id,
        "-o", output_template,
        "--no-warnings", 
        # "--quiet", # Remove quiet to capture progress
        "--restrict-filenames",
        "--newline", # Important for line-by-line parsing
        url
    ]
    
    if cookies_path:
        print(f"[{job_id}] Cookies Path:", cookies_path)
        cmd.extend(["--cookies", cookies_path])
        
    try:
        update_job_progress(job_id, "downloading", 0)
        
        # Start subprocess
        process = subprocess.Popen(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            bufsize=1,
            universal_newlines=True
        )
        
        # Monitor progress
        last_printed_percent = -1.0
        
        for line in process.stdout:
            line = line.strip()
            if not line: continue
            
            # Parse progress: [download]  45.6% of 10.00MiB at  2.00MiB/s ETA 00:03
            if "[download]" in line and "%" in line:
                try:
                    # Extract percentage
                    percent_match = re.search(r"(\d+\.?\d*)%", line)
                    if percent_match:
                        percent = float(percent_match.group(1))
                        update_job_progress(job_id, "downloading", percent)
                        
                        # Only print to terminal every 1% or so to avoid flooding
                        if percent - last_printed_percent >= 1.0 or percent == 100.0:
                            print(f"[{job_id}] Progress: {percent:.1f}%")
                            last_printed_percent = percent
                except:
                    pass
            elif "[Merger]" in line:
                 print(f"[{job_id}] {line}")
                 update_job_progress(job_id, "processing", 99) # Merging step
            
            # Don't print every raw line to terminal unless it's an error/warning (not strictly progress)
            elif "ERROR:" in line or "WARNING:" in line:
                 print(f"[{job_id}] {line}")
                 
        process.wait()
        if process.returncode != 0:
            raise Exception(f"Process exited with code {process.returncode}")
            
        # Find the file
        files = os.listdir(job_dir)
        if not files:
             raise Exception("Download completed but file not found")
        
        filename = files[0]
        update_job_progress(job_id, "completed", 100, filename=filename)
        print(f"[{job_id}] Download Completed: {filename}")
            
    except Exception as e:
        print(f"[{job_id}] Error: {str(e)}")
        update_job_progress(job_id, "error")
        # Cleanup on error
        if os.path.exists(job_dir):
            shutil.rmtree(job_dir)
    finally:
         if cookies_path and os.path.exists(cookies_path):
                os.remove(cookies_path)

def get_video_info(url: str, cookies_path: str = None):
    """
    Fetches video metadata and formats using yt-dlp CLI.
    """
    cmd = [
        "yt-dlp",
        "--dump-json",
        "--no-warnings",
        "--quiet",
        url
    ]

    if cookies_path:
        cmd.extend(["--cookies", cookies_path])

    try:
        # Run command and capture output with timeout
        result_json = subprocess.check_output(cmd, text=True, timeout=30)
        info = json.loads(result_json)
        
        # Basic info
        result = {
            'id': info.get('id'),
            'title': info.get('title'),
            'thumbnail': info.get('thumbnail'),
            'duration': info.get('duration'),
            'uploader': info.get('uploader'),
            'view_count': info.get('view_count'),
            'webpage_url': info.get('webpage_url'),
            'is_playlist': 'entries' in info,
        }
        
        if result['is_playlist']:
                result['playlist_count'] = len(list(info.get('entries', [])))
        else:
            # First pass: find best audio sizes
            formats_list = info.get('formats', [])
            best_audio_sizes = {} # 'm4a': 1234, 'webm': 5678
            
            for f in formats_list:
                if f.get('vcodec') == 'none' and f.get('acodec') != 'none':
                    ext = f.get('ext') or 'unknown'
                    size = f.get('filesize') or f.get('filesize_approx') or 0
                    if size > best_audio_sizes.get(ext, 0):
                        best_audio_sizes[ext] = size
                        
            # Fallback max audio if specific ext not found
            max_audio_size = max(best_audio_sizes.values()) if best_audio_sizes else 0

            # Process formats
            formats = []
            for f in formats_list:
                # Filter out useless formats safely
                if f.get('vcodec') == 'none' and f.get('acodec') == 'none':
                    continue
                    
                format_data = {
                    'format_id': f.get('format_id'),
                    'ext': f.get('ext') or 'unknown',
                    'resolution': f.get('resolution'),
                    'filesize': f.get('filesize'),
                    'filesize_approx': f.get('filesize_approx'),
                    'vcodec': f.get('vcodec'),
                    'acodec': f.get('acodec'),
                    'format_note': f.get('format_note'),
                    'tbr': f.get('tbr'), # Total bitrate
                    'has_video': f.get('vcodec') != 'none',
                    'has_audio': f.get('acodec') != 'none'
                }
                
                # Human readable size
                size = format_data['filesize'] or format_data['filesize_approx']
                if size:
                    format_data['size_str'] = f"{size / (1024*1024):.2f} MB"
                else:
                    format_data['size_str'] = "N/A"
                
                # Calculate estimated merged size for video-only formats
                if format_data['has_video'] and not format_data['has_audio']:
                    # Try to match container (mp4->m4a, webm->webm)
                    audio_ext = 'm4a' if format_data['ext'] == 'mp4' else 'webm'
                    audio_size = best_audio_sizes.get(audio_ext)
                    
                    if not audio_size:
                            audio_size = max_audio_size
                            
                    video_size = size or 0
                    if video_size and audio_size:
                        merged_size = video_size + audio_size
                        format_data['merged_size_str'] = f"~{merged_size / (1024*1024):.2f} MB"
                    
                formats.append(format_data)
            
            # Deduplication Logic
            # Group by key: (resolution, ext, has_audio)
            # Keep the one with highest filesize (or tbr if size missing)
            unique_formats = {}
            
            for f in formats:
                # Create a specific key for deduplication
                # For Video+Audio or Video-Only: Resolution + Ext
                # For Audio-Only: Ext
                
                if f['has_video']:
                    res = f.get('resolution') or "unknown"
                    key = f"{res}_{f['ext']}_{f['has_audio']}"
                else:
                    key = f"audio_{f['ext']}"
                    
                existing = unique_formats.get(key)
                
                # Logic to decide if we replace existing
                if not existing:
                    unique_formats[key] = f
                else:
                    # Compare sizes/quality
                    curr_size = f.get('filesize') or f.get('filesize_approx') or 0
                    exist_size = existing.get('filesize') or existing.get('filesize_approx') or 0
                    
                    if curr_size > exist_size:
                        unique_formats[key] = f
                        
            # Convert back to list
            final_formats = list(unique_formats.values())
            
            # Sort formats: Video (High Res -> Low Res), then Audio
            def sort_key(x):
                # Prioritize video with high res
                if x['has_video']:
                    # Try to parse height from resolution string "1920x1080" -> 1080
                    try:
                        h = int(x['resolution'].split('x')[-1])
                        return (1, h)
                    except:
                        return (1, 0)
                else:
                    return (0, x.get('filesize') or 0)
            
            final_formats.sort(key=sort_key, reverse=True)
            result['formats'] = final_formats
            
        return result
        
    except subprocess.CalledProcessError as e:
        raise Exception(f"Failed to fetch info: {e.output if e.output else str(e)}")
    except Exception as e:
        raise Exception(f"Failed to fetch info: {str(e)}")

def calculate_playlist_duration(url: str):
    """
    Calculates total duration of a playlist.
    """
    cmd = [
        "yt-dlp",
        "--dump-single-json",
        "--flat-playlist",
        "--remote-components", "ejs:github",
        "--quiet",
        "--no-warnings",
        url
    ]
    try:
        result_json = subprocess.check_output(cmd, text=True)
        info = json.loads(result_json)
        
        if 'entries' not in info:
                raise Exception("Not a playlist")
                
        total_duration = 0
        video_count = 0
        
        for entry in info['entries']:
            if entry.get('duration'):
                total_duration += entry['duration']
                video_count += 1
        
        # Format duration
        hours = int(total_duration // 3600)
        minutes = int((total_duration % 3600) // 60)
        seconds = int(total_duration % 60)
        
        return {
            'total_seconds': total_duration,
            'formatted': f"{hours}h {minutes}m {seconds}s",
            'video_count': video_count,
            'title': info.get('title')
        }
    except Exception as e:
            raise Exception(f"Failed playlist calc: {str(e)}")

def download_video_stream(url: str, format_id: str, cookies_path: str = None):
    """
    Downloads video using CLI and yields it as a stream.
    Uses a unique temporary directory to allow 'clean' filenames based on video title.
    """
    # Use a unique directory for this download job to avoid filename collisions
    job_id = str(uuid.uuid4())
    job_dir = os.path.join("temp_downloads", job_id)
    os.makedirs(job_dir, exist_ok=True)
    
    # Use title in filename
    output_template = f"{job_dir}/%(title)s.%(ext)s"
    
    cmd = [
        "yt-dlp",
        "-f", format_id,
        "-o", output_template,
        "--remote-components", "ejs:github",
        "--quiet",
        "--no-warnings",
        "--restrict-filenames", # Optional: keeps filenames safe (ASCII only)
        url
    ]
    
    if cookies_path:
        print("Cookies Path:", cookies_path)
        cmd.extend(["--cookies", cookies_path])
        
    try:
        # Run download
        subprocess.run(cmd, check=True)
        
        # Find the file in the job directory
        files = os.listdir(job_dir)
        if not files:
             raise Exception("Download completed but file not found")
        
        # There should be only one file
        filename = files[0]
        downloaded_file = os.path.join(job_dir, filename)
            
        # Determine content type
        ext = os.path.splitext(filename)[1][1:] # Remove dot
        media_type = f"video/{ext}" if ext != 'mp3' and ext != 'm4a' else f"audio/{ext}"
        
        def iterfile():
            try:
                with open(downloaded_file, mode="rb") as file_like:
                    yield from file_like
            finally:
                # Cleanup entire job directory
                if os.path.exists(job_dir):
                    shutil.rmtree(job_dir)
                if cookies_path and os.path.exists(cookies_path):
                        os.remove(cookies_path)
                        
        return iterfile(), filename, media_type
            
    except Exception as e:
        # Cleanup on error
        if os.path.exists(job_dir):
            shutil.rmtree(job_dir)
        if cookies_path and os.path.exists(cookies_path):
                os.remove(cookies_path)
        raise Exception(f"Download failed: {str(e)}")
