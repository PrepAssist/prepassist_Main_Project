import { Pinecone } from '@pinecone-database/pinecone';
import { createClient } from '@supabase/supabase-js';
import { generateUPSCIdentity } from '../src/lib/ai/google-embeddings';
import * as dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
const pinecone = new Pinecone({ apiKey: process.env.PINECONE_API_KEY! });

async function migrate() {
    console.log("Starting Migration from Supabase -> Pinecone");

    // 1. Reference Materials (Has Embeddings)
    console.log("\n--- Migrating reference_materials ---");
    const refIndex = pinecone.index('reference-materials');
    const { data: refs } = await supabase.from('reference_materials').select('*');
    if (refs && refs.length > 0) {
        const refRecords = [];
        for (const r of refs) {
            try {
                const text = r.sentence_text || 'No text';
                const vector = await generateUPSCIdentity(text);
                refRecords.push({
                    id: r.id.toString(),
                    values: vector,
                    metadata: {
                        content: text,
                        subject: r.subject || '',
                        deep_dive: r.deep_dive || '',
                        current_affairs: r.current_affairs || '',
                        prelims_practice: r.prelims_practice || ''
                    }
                });
            } catch (e) { }
        }
        
        for (let i = 0; i < refRecords.length; i += 100) {
            const batch = refRecords.slice(i, i + 100);
            if (batch.length > 0) {
                await refIndex.upsert({ records: batch });
            }
        }
        console.log(`✅ Uploaded ${refRecords.length} reference_materials to Pinecone`);
    }

    // 2. Knowledge Base (Has Embeddings)
    console.log("\n--- Migrating knowledge_base ---");
    const kbIndex = pinecone.index('knowledge-base');
    const { data: kbs } = await supabase.from('knowledge_base').select('*');
    if (kbs && kbs.length > 0) {
        const kbRecords = [];
        for (const r of kbs) {
            try {
                const text = r.content || 'No text';
                const vector = await generateUPSCIdentity(text);
                kbRecords.push({
                    id: r.id.toString(),
                    values: vector,
                    metadata: {
                        content: text,
                        ...r.metadata
                    }
                });
            } catch (e) { }
        }

        for (let i = 0; i < kbRecords.length; i += 100) {
            const batch = kbRecords.slice(i, i + 100);
            if (batch.length > 0) await kbIndex.upsert({ records: batch });
        }
        console.log(`✅ Uploaded ${kbRecords.length} knowledge_base to Pinecone`);
    }

    // 3. Current Affairs (No Embeddings - Needs Generation)
    console.log("\n--- Migrating current_affairs (Generating Embeddings) ---");
    const affairsIndex = pinecone.index('current-affairs');
    let page = 0;
    const pageSize = 100;
    let totalAffairs = 0;

    while (true) {
        const { data: affairs, error } = await supabase
            .from('current_affairs')
            .select('*')
            .range(page * pageSize, (page + 1) * pageSize - 1);

        if (error || !affairs || affairs.length === 0) break;

        const records = [];
        for (const affair of affairs) {
            try {
                const textToEmbed = `${affair.title || ''}\n${affair.content || ''}`.substring(0, 1500);
                if (textToEmbed.trim().length < 10) continue;
                
                const vector = await generateUPSCIdentity(textToEmbed);
                records.push({
                    id: affair.id.toString(),
                    values: vector,
                    metadata: {
                        title: affair.title || '',
                        content: affair.content || '',
                        source: affair.source || '',
                        tags: Array.isArray(affair.tags) ? affair.tags : [],
                        publish_date: affair.publish_date || ''
                    }
                });
            } catch (err) {
                console.log(`Skipping affair ${affair.id} due to embedding error.`);
            }
        }

        if (records.length > 0) {
            await affairsIndex.upsert({ records });
            totalAffairs += records.length;
            console.log(`Uploaded ${totalAffairs} current_affairs...`);
        }
        
        page++;
    }
    
    console.log(`✅ Uploaded ${totalAffairs} current_affairs to Pinecone`);
    console.log("\n🎉 FULL MIGRATION COMPLETE!");
}

migrate().catch(console.error);
