import * as dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { adminDb } from './src/lib/firebase-admin';
import { marked } from 'marked';

function htmlToPlainMarkdown(html: string): string {
    return html
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/p>/gi, '\n\n')
        .replace(/<\/div>/gi, '\n')
        .replace(/<\/h[1-6]>/gi, '\n')
        .replace(/<\/li>/gi, '\n')
        .replace(/<li>/gi, '- ')
        .replace(/<[^>]+>/g, '')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&nbsp;/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

function hasRawMarkdown(content: string): boolean {
    return /^#{1,4}\s/m.test(content) || /\*\*[^*]+\*\*/.test(content);
}

function hasHTMLTags(content: string): boolean {
    return /<[a-z][\s\S]*>/i.test(content);
}

async function run() {
    const snap = await adminDb.collection("cloud_notes").get();
    console.log(`Total notes found: ${snap.docs.length}`);
    let fixed = 0;
    let skipped = 0;

    for (const d of snap.docs) {
        const data = d.data();
        const content = data.content || "";
        if (!content) { skipped++; continue; }

        const isMarkdown = hasRawMarkdown(content);
        const isHTML = hasHTMLTags(content);

        if (isMarkdown) {
            // Strip any HTML wrappers first, then convert markdown → clean HTML
            const plainMarkdown = isHTML ? htmlToPlainMarkdown(content) : content;
            const cleanHtml = marked.parse(plainMarkdown) as string;
            await adminDb.collection("cloud_notes").doc(d.id).update({ content: cleanHtml });
            console.log(`✅ Fixed: "${data.title}" (mixed=${isHTML})`);
            fixed++;
        } else {
            skipped++;
        }
    }
    console.log(`\nDone! Fixed: ${fixed}, Skipped: ${skipped}`);
}
run().catch(console.error);
