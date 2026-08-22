const fetch = require("node-fetch");
const API_KEY = "2BKFKThxqKiwcV1Duws2cCunMGvj8JwE7LpjBgJ6";

const endpoints = [
    "https://api.leadnest.ai/v1/contacts",
    "https://api.leadnest.app/v1/contacts",
    "https://api.leadnest.ai/v1/users",
    "https://api.leadnest.app/v1/users",
    "https://api.leadnest.ai/contacts",
    "https://api.leadnest.app/contacts"
];

async function testEndpoints() {
    for (const url of endpoints) {
        console.log(`Testing: ${url}`);
        try {
            const res = await fetch(url, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "Authorization": `Bearer ${API_KEY}`
                },
                body: JSON.stringify({ email: "test@example.com" })
            });
            console.log(`Result: ${res.status} ${res.statusText}`);
            if (res.status !== 404) {
                const text = await res.text();
                console.log(`Response: ${text}`);
            }
        } catch (e) {
            console.log(`Error: ${e.message}`);
        }
        console.log("-----------------------");
    }
}

testEndpoints();
