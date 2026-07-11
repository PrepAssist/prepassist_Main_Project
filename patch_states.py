import re

filepath = '../Extractor/app/api/extract_advanced.py'
with open(filepath, "r") as f:
    content = f.read()

# 1. Update signature
content = content.replace(
    'def update_job_progress(job_id: Optional[str], progress: int, status: str):',
    'def update_job_progress(job_id: Optional[str], progress: int, status: str, state: str = "Extracting"):'
)
content = content.replace(
    '"status": status,',
    '"status": status,\n            "state": state,'
)

# 2. Queued / Extracting
content = content.replace('update_job_progress(job_id, 5, "Uploading and reading PDF...")', 'update_job_progress(job_id, 5, "Uploading and reading PDF...", state="Queued")')
content = content.replace('update_job_progress(job_id, 10, "Initializing and caching document...")', 'update_job_progress(job_id, 10, "Initializing and caching document...", state="Queued")')
content = content.replace('update_job_progress(job_id, 10, "Extracting raw text from PDF...")', 'update_job_progress(job_id, 10, "Extracting raw text from PDF...", state="Extracting")')
content = content.replace('update_job_progress(job_id, 30, "Extracting raw text using OCR pipeline...")', 'update_job_progress(job_id, 30, "Extracting raw text using OCR pipeline...", state="Extracting")')
content = content.replace('update_job_progress(job_id, 30, "Extracting raw text using Mammoth...")', 'update_job_progress(job_id, 30, "Extracting raw text using Mammoth...", state="Extracting")')

# 3. Formatting
content = content.replace('update_job_progress(job_id, 60, "AI is structuring notes in parallel...")', 'update_job_progress(job_id, 60, "AI is structuring notes in parallel...", state="Formatting")')
content = re.sub(r'update_job_progress\(job_id, pct, f"Processing subject categories(.*?)done\)"\)', r'update_job_progress(job_id, pct, f"Processing subject categories\1done)", state="Formatting")', content)
content = re.sub(r'update_job_progress\(job_id, pct, f"Formatting notes(.*?)done\)"\)', r'update_job_progress(job_id, pct, f"Formatting notes\1done)", state="Formatting")', content)

# 4. Completed
content = content.replace('update_job_progress(job_id, 100, "Extraction complete!")', 'update_job_progress(job_id, 100, "Extraction complete!", state="Completed")')
content = content.replace('update_job_progress(req.jobId, 100, "OCR Extraction complete!")', 'update_job_progress(req.jobId, 100, "OCR Extraction complete!", state="Completed")')

# 5. Failed
content = re.sub(r'update_job_progress\(job_id, 0, (.*?)\)', r'update_job_progress(job_id, 0, \1, state="Failed")', content)
content = re.sub(r'update_job_progress\(req.jobId, 0, (.*?)\)', r'update_job_progress(req.jobId, 0, \1, state="Failed")', content)

with open(filepath, "w") as f:
    f.write(content)

