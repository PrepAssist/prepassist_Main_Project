import re

def patch_file(filepath):
    with open(filepath, 'r') as f:
        content = f.read()

    # 1. Inject the dispatcher function below extractDOCXContent
    dispatcher_code = """
  const extractDocument = async () => {
     if (!activeFile) return alert("Select a document first.");
     const ext = activeFile.name.toLowerCase().split('.').pop();
     switch(ext) {
         case 'pdf':
             return await extractPDFContent();
         case 'docx':
         case 'doc':
             return await extractDOCXContent();
         default:
             alert(`Unsupported file type: ${ext}`);
     }
  };
"""
    if "const extractDocument =" not in content:
        # Find where to inject it. We can put it right before executePdfMultiExtract
        content = content.replace('const executePdfMultiExtract = async () => {', dispatcher_code + '\n\n  const executePdfMultiExtract = async () => {')

    # 2. Update the UI button to use the dispatcher and dynamic text.
    # We'll replace the entire block we added previously.
    
    old_ui = """{activeFile?.name.toLowerCase().endsWith('.docx') || activeFile?.name.toLowerCase().endsWith('.doc') ? (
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
                                  
    new_ui = """<button onClick={extractDocument} disabled={!activeFile || isProcessing} className="px-6 py-4 bg-[#eef9f0] text-[#2e4a35] border border-[#d1e8d5] rounded-xl font-bold flex flex-col items-center justify-center gap-2 disabled:opacity-50 hover:bg-[#c6eccc] transition-colors min-w-[160px]">
                                       {isProcessing && savingStatus.includes("Structural Analysis") ? (
                                           <><Loader2 className="animate-spin w-6 h-6"/> Extracting...</>
                                       ) : (
                                           <><Wand2 className="w-6 h-6"/> {activeFile?.name.toLowerCase().match(/\\.docx?$/) ? "Extract DOCX" : "Extract PDF"}</>
                                       )}
                                    </button>"""
                                    
    if old_ui in content:
        content = content.replace(old_ui, new_ui)
    else:
        # For v2 if it had FileText instead of Wand2
        old_ui_v2 = """{activeFile?.name.toLowerCase().endsWith('.docx') || activeFile?.name.toLowerCase().endsWith('.doc') ? (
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
        if old_ui_v2 in content:
            content = content.replace(old_ui_v2, new_ui)

    with open(filepath, 'w') as f:
        f.write(content)

patch_file('src/app/notes-tracker/page.tsx')
patch_file('prepassist-web-v2/src/app/notes-tracker/page.tsx')
