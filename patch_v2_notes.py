with open('prepassist-web-v2/src/app/notes-tracker/page.tsx', 'r') as f:
    content = f.read()

# Rename extractPDFContent
content = content.replace('const extractPDFContent = async () => {', 'const extractDocumentContent = async () => {')
content = content.replace('if (!activeFile) return alert("Select a PDF first.");', 'if (!activeFile) return alert("Select a document first.");')
content = content.replace('alert("PDF Extraction Failed: " + err.message);', 'alert("Document Extraction Failed: " + err.message);')
content = content.replace('onClick={extractPDFContent}', 'onClick={extractDocumentContent}')

# Modify the extraction block to route DOCX to FastAPI
old_logic = """
        const jobId = `job_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
        const storage = getStorage();
        const storageRef = ref(storage, `extract-single/${userId}/${jobId}.pdf`);
        
        setSavingStatus("Uploading to AI Engine...");
        const uploadTask = uploadBytesResumable(storageRef, activeFile);

        await new Promise((resolve, reject) => {
           uploadTask.on('state_changed', 
              null, 
              (error) => reject(error), 
              () => resolve(true)
           );
        });

        setSavingStatus("Extracting Content (This might take a minute)...");
        
        await new Promise<void>((resolve, reject) => {
           abortControllerRef.current = new AbortController();
           const unsubscribe = onSnapshot(doc(db, 'pdf_jobs', jobId), (docSnap) => {
              if (abortControllerRef.current?.signal.aborted) {
                 unsubscribe();
                 reject(new Error("AbortError"));
              }
              if (docSnap.exists()) {
                 const jobData = docSnap.data();
                 if (jobData.status === 'COMPLETE') {
                    setNoteContent(jobData.text);
                    unsubscribe();
                    resolve();
                 } else if (jobData.status === 'FAILED') {
                    unsubscribe();
                    reject(new Error(jobData.error || "Extraction failed in Cloud Function"));
                 }
              }
           });
        });
"""

new_logic = """
        const jobId = `job_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
        const isDocx = activeFile.name.toLowerCase().endsWith('.docx') || activeFile.name.toLowerCase().endsWith('.doc');

        if (isDocx) {
            setSavingStatus("Extracting DOCX Content via API...");
            const formData = new FormData();
            formData.append("document", activeFile);
            formData.append("job_id", jobId);
            
            const apiUrl = process.env.NEXT_PUBLIC_API_URL ;
            const res = await fetch(`${apiUrl}/api/extract/advanced/docx`, {
                method: "POST",
                body: formData,
            });
            
            if (!res.ok) {
                const errorData = await res.json().catch(() => ({}));
                throw new Error(errorData.detail || "DOCX extraction failed");
            }
            
            const data = await res.json();
            setNoteContent(data.text);
        } else {
            const storage = getStorage();
            const storageRef = ref(storage, `extract-single/${userId}/${jobId}.pdf`);
            
            setSavingStatus("Uploading to AI Engine...");
            const uploadTask = uploadBytesResumable(storageRef, activeFile);

            await new Promise((resolve, reject) => {
               uploadTask.on('state_changed', 
                  null, 
                  (error) => reject(error), 
                  () => resolve(true)
               );
            });

            setSavingStatus("Extracting Content (This might take a minute)...");
            
            await new Promise<void>((resolve, reject) => {
               abortControllerRef.current = new AbortController();
               const unsubscribe = onSnapshot(doc(db, 'pdf_jobs', jobId), (docSnap) => {
                  if (abortControllerRef.current?.signal.aborted) {
                     unsubscribe();
                     reject(new Error("AbortError"));
                  }
                  if (docSnap.exists()) {
                     const jobData = docSnap.data();
                     if (jobData.status === 'COMPLETE') {
                        setNoteContent(jobData.text);
                        unsubscribe();
                        resolve();
                     } else if (jobData.status === 'FAILED') {
                        unsubscribe();
                        reject(new Error(jobData.error || "Extraction failed in Cloud Function"));
                     }
                  }
               });
            });
        }
"""

if old_logic in content:
    content = content.replace(old_logic, new_logic)

with open('prepassist-web-v2/src/app/notes-tracker/page.tsx', 'w') as f:
    f.write(content)

