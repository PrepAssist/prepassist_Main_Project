import * as dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { adminDb } from './src/lib/firebase-admin';
import { marked } from 'marked';

// Strip HTML tags but preserve text content and line breaks
function htmlToText(html: string): string {
    return html
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/p>/gi, '\n\n')
        .replace(/<\/div>/gi, '\n')
        .replace(/<\/h[1-6]>/gi, '\n')
        .replace(/<[^>]+>/g, '')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&nbsp;/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

async function run() {
    // Get all notes with mixed content (has BOTH markdown ### and HTML tags)
    const snap = await adminDb.collection("cloud_notes").get();
    let fixed = 0;
    for (const d of snap.docs) {
        const data = d.data();
        const content = data.content || "";
        const hasMarkdown = /^#{1,3}\s/m.test(content);
        const hasHTML = /<[a-z][\s\S]*>/i.test(content);
        if (hasMarkdown && hasHTML) {
            // Strip HTML → plain text that still has markdown → convert to clean HTML
            const plainWithMarkdown = htmlToText(content);
            const cleanHtml = marked.parse(plainWithMarkdown) as string;
            await adminDb.collection("cloud_notes").doc(d.id).update({ content: cleanHtml });
            console.log(`✅ Fixed: ${data.title} (${d.id})`);
            fixed++;
        }
    }
    console.log(`\nFixed ${fixed} notes`);
}
run().catch(console.error);
