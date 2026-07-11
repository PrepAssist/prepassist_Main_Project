import re

filepath = 'prepassist-web-v2/src/app/notes-tracker/page.tsx'
with open(filepath, 'r') as f:
    content = f.read()

# For extractDOCXContent
old_docx_try = """     try {
        const jobId = `job_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;"""
new_docx_try = """     let jobId = "";
     try {
        jobId = `job_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;"""
content = content.replace(old_docx_try, new_docx_try)

old_docx_catch = """     } catch (err: any) {
        if (err.name === 'AbortError') {
           console.log("Extraction aborted safely by user.");
        } else {"""
new_docx_catch = """     } catch (err: any) {
        if (err.name === 'AbortError') {
           console.log("Extraction aborted safely by user.");
           if (jobId) {
               import { setDoc, doc } from 'firebase/firestore'; // just in case, though usually imported
               // actually Next.js handles imports at top, let's just use doc, setDoc which are already imported
               try {
                   setDoc(doc(db, 'extraction_jobs', jobId), {
                       state: "Cancelled",
                       status: "Cancelled by user",
                       progress: 0,
                       updatedAt: new Date().toISOString()
                   }, { merge: true });
               } catch(e) {}
           }
        } else {"""
content = content.replace(old_docx_catch, new_docx_catch)

with open(filepath, 'w') as f:
    f.write(content)

