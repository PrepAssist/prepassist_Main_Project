const fs = require('fs');
async function test() {
    const fileBlob = new Blob(["test"], { type: 'text/plain' });
    const formData = new FormData();
    formData.append("file", fileBlob, "test.txt");
    try {
        const res = await fetch("http://127.0.0.1:8000/xray/process-file", {
            method: "POST",
            body: formData
        });
        console.log("Status:", res.status);
        const text = await res.text();
        console.log("Response:", text);
    } catch (e) {
        console.error("Fetch failed:", e);
    }
}
test();
