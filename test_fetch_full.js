const fs = require('fs');
async function test() {
    try {
        // Read the real PDF
        const buffer = fs.readFileSync("/Users/praneeth/Desktop/prepassist/1_CURRENT_AFFAIRS_JANUARY_2025 - converted.pdf");
        const fileBlob = new Blob([buffer], { type: 'application/pdf' });
        const formData = new FormData();
        formData.append("file", fileBlob, "test.pdf");
        
        console.log("Sending request...");
        const res = await fetch("http://127.0.0.1:8000/xray/process-file", {
            method: "POST",
            headers: {
                "Authorization": "Bearer fake_token"
            },
            body: formData
        });
        console.log("Status:", res.status);
        const text = await res.text();
        console.log("Response:", text.substring(0, 500));
    } catch (e) {
        console.error("Fetch failed:", e);
    }
}
test();
