from fastapi import FastAPI, HTTPException, UploadFile, File, Form, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse, JSONResponse, FileResponse
from pydantic import BaseModel
import uvicorn
import os
import shutil
from typing import Optional
from .utils import get_video_info, calculate_playlist_duration, download_video_stream, jobs, process_download_background

app = FastAPI(title="Multi Downloader Pro API")

# Configure CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # In production, specify the frontend URL
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class UrlRequest(BaseModel):
    url: str
    cookie_id: Optional[str] = None

class DownloadRequest(BaseModel):
    url: str
    format_id: str

@app.get("/")
async def root():
    return {"message": "Multi Downloader Pro API is running"}

@app.post("/api/info")
async def get_info(request: UrlRequest):
    print(f"DEBUG: Received request: {request}")
    try:
        cookies_path = None
        if request.cookie_id:
            cookies_path = f"temp_cookies_{request.cookie_id}.txt"
            if not os.path.exists(cookies_path):
                print(f"Cookie file {cookies_path} not found")
                cookies_path = None
                
        info = get_video_info(request.url, cookies_path)
        return info
    except Exception as e:
        import traceback
        print(f"ERROR in /api/info: {str(e)}")
        print(traceback.format_exc())
        raise HTTPException(status_code=400, detail=str(e))

@app.post("/api/playlist/calculate")
async def playlist_calculate(request: UrlRequest):
    try:
        stats = calculate_playlist_duration(request.url)
        return stats
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@app.post("/api/cookies")
async def upload_cookies(file: UploadFile = File(...)):
    try:
        # Generate a unique ID (simple timestamp + name for now, or uuid)
        import uuid
        cookie_id = str(uuid.uuid4())
        file_location = f"temp_cookies_{cookie_id}.txt"
        
        with open(file_location, "wb") as f:
            f.write(await file.read())
            
        return {"cookie_id": cookie_id, "filename": file.filename}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@app.post("/api/download/start")
async def start_download(
    background_tasks: BackgroundTasks,
    url: str = Form(...), 
    format_id: str = Form(...),
    cookie_id: Optional[str] = Form(None)
):
    try:
        import uuid
        job_id = str(uuid.uuid4())
        
        # Prepare cookies path
        cookies_path = None
        if cookie_id:
             # Make a copy of the cookie file for this job, so it doesn't get deleted by other jobs
             # Or just use the temp one if we orchestrate cleanup carefully. 
             # Let's simple use the existing one but BE CAREFUL not to delete it if multiple jobs need it.
             # Better approach: Copy it to job dir or separate temp file per job.
             # For now, let's copy it to a job-specific temp file.
             original_cookie_path = f"temp_cookies_{cookie_id}.txt"
             if os.path.exists(original_cookie_path):
                 cookies_path = f"temp_cookies_job_{job_id}.txt"
                 shutil.copy(original_cookie_path, cookies_path)
        
        # Initialize job
        jobs[job_id] = {
            "status": "pending", 
            "percent": 0, 
            "url": url, 
            "filename": None
        }
        
        # Start background task
        background_tasks.add_task(process_download_background, job_id, url, format_id, cookies_path)
        
        return {"job_id": job_id, "status": "started"}
        
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@app.get("/api/download/progress/{job_id}")
async def get_progress(job_id: str):
    if job_id not in jobs:
        raise HTTPException(status_code=404, detail="Job not found")
    return jobs[job_id]

@app.get("/api/download/file/{job_id}")
async def get_file(job_id: str):
    if job_id not in jobs:
        raise HTTPException(status_code=404, detail="Job not found")
        
    job = jobs[job_id]
    if job["status"] != "completed" or not job["filename"]:
        raise HTTPException(status_code=400, detail="File not ready")
        
    filename = job["filename"]
    # File is in temp_downloads/{job_id}/{filename}
    file_path = os.path.join("temp_downloads", job_id, filename)
    
    if not os.path.exists(file_path):
        raise HTTPException(status_code=404, detail="File deleted or missing")
        
    # Determine media type
    ext = os.path.splitext(filename)[1][1:]
    media_type = f"video/{ext}" if ext not in ['mp3', 'm4a', 'webm', 'opus'] else f"audio/{ext}"

    # Cleanup function to run after file is sent
    def cleanup():
        try:
            job_dir = os.path.join("temp_downloads", job_id)
            if os.path.exists(job_dir):
                shutil.rmtree(job_dir)
            # Remove from jobs dict
            if job_id in jobs:
                del jobs[job_id]
            print(f"[{job_id}] Cleanup completed")
        except Exception as e:
            print(f"[{job_id}] Cleanup failed: {e}")

    # Return FileResponse with proper headers to force download
    return FileResponse(
        path=file_path,
        media_type=media_type,
        filename=filename,
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Access-Control-Expose-Headers": "Content-Disposition"
        }
    )

@app.post("/api/download/cancel/{job_id}")
async def cancel_download(job_id: str):
    """Cancel an active download"""
    if job_id not in jobs:
        raise HTTPException(status_code=404, detail="Job not found")
    
    job = jobs[job_id]
    
    # Kill the process if it exists and is running
    if "process" in job and job["process"]:
        try:
            process = job["process"]
            process.terminate()  # Send SIGTERM
            try:
                process.wait(timeout=3)  # Wait up to 3 seconds
            except:
                process.kill()  # Force kill if it doesn't terminate
            print(f"[{job_id}] Download cancelled by user")
        except Exception as e:
            print(f"[{job_id}] Error killing process: {e}")
    
    # Update status
    job["status"] = "cancelled"
    
    # Cleanup files
    try:
        job_dir = os.path.join("temp_downloads", job_id)
        if os.path.exists(job_dir):
            shutil.rmtree(job_dir)
    except Exception as e:
        print(f"[{job_id}] Cleanup error: {e}")
    
    return {"status": "cancelled", "job_id": job_id}

@app.post("/api/download/cleanup/{job_id}")
async def cleanup_job(job_id: str):
    """Manually trigger cleanup after frontend confirms download"""
    try:
        job_dir = os.path.join("temp_downloads", job_id)
        if os.path.exists(job_dir):
            shutil.rmtree(job_dir)
        if job_id in jobs:
            del jobs[job_id]
        print(f"[{job_id}] Manual cleanup completed")
        return {"status": "cleaned"}
    except Exception as e:
        print(f"[{job_id}] Cleanup failed: {e}")
        raise HTTPException(status_code=500, detail=str(e))

if __name__ == "__main__":
    uvicorn.run("backend.main:app", host="0.0.0.0", port=8000, reload=True)
