import re

def patch_file(filepath, is_v2):
    with open(filepath, 'r') as f:
        content = f.read()
    
    # 1. Inject extractDOCXContent below extractPDFContent
    
    docx_func_v1 = """
  const extractDOCXContent = async () => {
     if (!activeFile) return alert("Select a DOCX first.");
     if (userId === "local_guest_tracker") return alert("Secure Authentication Required.");

     setIsProcessing(true);
     setSavingStatus("Initializing Structural Analysis...");

     try {
        await deductCredit(userId, 3, "CloudVault Insight Extract");
     } catch (creditErr: any) {
        setIsProcessing(false);
        setSavingStatus("");
        if (creditErr.message === "INSUFFICIENT_CREDITS") {
           setInsufficientCredits(true);
        } else {
           alert("Ledger validation failed natively.");
        }
        return;
     }

     try {
        const jobId = `job_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
        const tempNoteId = `temp_${Date.now()}`;
        
        const notePayload = {
           id: tempNoteId,
           userId: userId,
           title: `[Extracting] ${activeFile.name}`,
           subject: activeSubject || "Processing",
           categoryType: "core",
           type: 'file',
           content: "AI is analyzing this document...",
           isExtracting: true,
           jobId: jobId,
           createdAt: Date.now()
        };
        await saveCloudNote(notePayload);
        setNotes(prev => [notePayload, ...prev]);
        
        setIsEditorOpen(false);
        setNoteTitle(""); setNoteContent(""); setSourceUrl(""); setNoteTags("");
        
        // 1. Upload to Firebase Storage
        const { documentId } = await uploadDocumentAPI(activeFile);
        
        // 2. Trigger Backend Extraction (without waiting)
        const formData = new FormData();
        formData.append("document", activeFile);
        formData.append("job_id", jobId);
        formData.append("note_id", tempNoteId);
        
        const apiUrl = process.env.NEXT_PUBLIC_API_URL ;
        fetch(`${apiUrl}/api/extract/advanced/docx`, {
            method: "POST",
            body: formData,
        }).catch(err => console.error("Background extraction failed:", err));
        
        setActiveFile(null);
     } catch (err: any) {
        alert("DOCX Extraction Failed: " + err.message);
     } finally {
        setIsProcessing(false);
     }
  };
"""

    docx_func_v2 = """
  const extractDOCXContent = async () => {
     if (!activeFile) return alert("Select a DOCX first.");
     if (userId === "local_guest_tracker") return alert("Secure Authentication Required.");

     setIsProcessing(true);
     setSavingStatus("Initializing Structural Analysis...");

     try {
        await deductCredit(userId, 3, "CloudVault Insight Extract");
     } catch (creditErr: any) {
        setIsProcessing(false);
        setSavingStatus("");
        if (creditErr.message === "INSUFFICIENT_CREDITS") {
           setInsufficientCredits(true);
        } else {
           alert("Ledger validation failed natively.");
        }
        return;
     }

     try {
        const jobId = `job_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
        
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
        
     } catch (err: any) {
        if (err.name === 'AbortError') {
           console.log("Extraction aborted safely by user.");
        } else {
           alert("DOCX Extraction Failed: " + err.message);
        }
     } finally {
        setIsProcessing(false);
        setSavingStatus("");
     }
  };
"""

    docx_func = docx_func_v2 if is_v2 else docx_func_v1
    
    # Find the end of extractPDFContent to inject extractDOCXContent
    # It ends with `};` and the next function is usually `executePdfMultiExtract` or similar.
    # We'll just replace `const executePdfMultiExtract = async () => {`
    
    if "const extractDOCXContent =" not in content:
        content = content.replace('const executePdfMultiExtract = async () => {', docx_func + '\n\n  const executePdfMultiExtract = async () => {')

    # 2. Add Conditional UI Button
    ui_button_pdf = """<button onClick={extractPDFContent} disabled={!activeFile || isProcessing} className="px-6 py-4 bg-[#eef9f0] text-[#2e4a35] border border-[#d1e8d5] rounded-xl font-bold flex flex-col items-center justify-center gap-2 disabled:opacity-50 hover:bg-[#c6eccc] transition-colors min-w-[160px]">
                                     {isProcessing && savingStatus.includes("Structural Analysis") ? (
                                         <><Loader2 className="animate-spin w-6 h-6"/> Extracting...</>
                                     ) : (
                                         <><Wand2 className="w-6 h-6"/> Extract PDF</>
                                     )}
                                  </button>"""
                                  
    ui_button_conditional = """{activeFile?.name.toLowerCase().endsWith('.docx') || activeFile?.name.toLowerCase().endsWith('.doc') ? (
                                    <button onClick={extractDOCXContent} disabled={!activeFile || isProcessing} className="px-6 py-4 bg-[#eef9f0] text-[#2e4a35] border border-[#d1e8d5] rounded-xl font-bold flex flex-col items-center justify-center gap-2 disabled:opacity-50 hover:bg-[#c6eccc] transition-colors min-w-[160px]">
                                       {isProcessing && savingStatus.includes("Structural Analysis") ? (
                                           <><Loader2 className="animate-spin w-6 h-6"/> Extracting...</>
                                       ) : (
                                           <><Wand2 className="w-6 h-6"/> Extract DOCX</>
                                       )}
                                    </button>
                                  ) : (
                                    <button onClick={extractPDFContent} disabled={!activeFile || isProcessing} className="px-6 py-4 bg-[#eef9f0] text-[#2e4a35] border border-[#d1e8d5] rounded-xl font-bold flex flex-col items-center justify-center gap-2 disabled:opacity-50 hover:bg-[#c6eccc] transition-colors min-w-[160px]">
                                       {isProcessing && savingStatus.includes("Structural Analysis") ? (
                                           <><Loader2 className="animate-spin w-6 h-6"/> Extracting...</>
                                       ) : (
                                           <><Wand2 className="w-6 h-6"/> Extract PDF</>
                                       )}
                                    </button>
                                  )}"""
                                  
    if ui_button_pdf in content:
        content = content.replace(ui_button_pdf, ui_button_conditional)

    with open(filepath, 'w') as f:
        f.write(content)

patch_file('src/app/notes-tracker/page.tsx', is_v2=False)
patch_file('prepassist-web-v2/src/app/notes-tracker/page.tsx', is_v2=True)
