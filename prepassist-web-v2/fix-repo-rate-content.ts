import * as dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { adminDb } from './src/lib/firebase-admin';
import { marked } from 'marked';

async function run() {
    const snap = await adminDb.collection("cloud_notes").orderBy("createdAt", "desc").limit(10).get();
    let fixed = 0;
    for (const d of snap.docs) {
        const data = d.data();
        const content = data.content || "";
        // If content has raw markdown headers (### or **) but NO html tags, convert it
        const hasMarkdown = /^#{1,3}\s/m.test(content);
        const hasHTML = /<[a-z][\s\S]*>/i.test(content);
        if (hasMarkdown && !hasHTML) {
            const htmlContent = marked.parse(content) as string;
            await adminDb.collection("cloud_notes").doc(d.id).update({ content: htmlContent });
            console.log(`Fixed: ${data.title} (${d.id})`);
            fixed++;
        } else {
            console.log(`Skipped: ${data.title} - hasMarkdown=${hasMarkdown}, hasHTML=${hasHTML}`);
        }
    }
    console.log(`\nFixed ${fixed} notes`);
}
run().catch(console.error);
