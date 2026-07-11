import re

filepath = 'Extractor/app/api/extract_advanced.py'
with open(filepath, 'r') as f:
    content = f.read()

cleanup_func = """
async def cleanup_job(job_id: str):
    \"\"\"Background task to delete the extraction_job document after a delay.\"\"\"
    if not job_id: return
    try:
        await asyncio.sleep(60) # Give UI time to read 100% complete
        await asyncio.to_thread(lambda: db.collection("extraction_jobs").document(job_id).delete())
        print(f"Cleaned up extraction_jobs/{job_id}")
    except Exception as e:
        print(f"Failed to cleanup job {job_id}: {e}")
"""

if "async def cleanup_job(" not in content:
    # Insert after update_job_progress
    content = content.replace('def update_job_progress(job_id: str, progress: int, status: str):', cleanup_func + '\ndef update_job_progress(job_id: str, progress: int, status: str):')

# In extract_docx_general, add the cleanup task at the end of the try block, right before returning
if "return {\"text\": result_text}" in content:
    content = content.replace('return {"text": result_text}', 'asyncio.create_task(cleanup_job(job_id))\n        return {"text": result_text}')

# And in the exception handler of extract_docx_general
# except Exception as e:
#        update_job_progress(job_id, 0, f"Failed: {str(e)}")
docx_except = """    except Exception as e:
        update_job_progress(job_id, 0, f"Failed: {str(e)}")
        asyncio.create_task(cleanup_job(job_id))"""
content = re.sub(r'    except Exception as e:\n\s*update_job_progress\(job_id, 0, f"Failed: \{str\(e\)\}"\)', docx_except, content, count=1)

# Do the same for extract_pdf_general
if "return {\"text\": result_text}" in content: # Note: replacing this earlier might have replaced both if they are identical.
    pass # Already replaced by the generic replace if they are identical. Let's use regex instead for precision.

with open(filepath, 'w') as f:
    f.write(content)

