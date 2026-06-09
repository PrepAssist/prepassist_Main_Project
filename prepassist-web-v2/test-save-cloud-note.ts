import * as dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { saveCloudNote, CloudNote } from './src/lib/cloud_notes';

async function run() {
    const notePayload: CloudNote = {
       userId: "cae718e8-5fc5-454a-870e-ca884b878f16",
       title: "Test Disappearing Note",
       subject: "Geography",
       categoryType: 'core',
       type: 'text',
       content: "This is a test to see if it saves.",
       fileUrl: "",
       tags: ["test"],
       fileSizeBytes: 100,
       isStaged: true
    };
    try {
        console.log("Calling saveCloudNote...");
        const id = await saveCloudNote(notePayload);
        console.log("Saved successfully with ID:", id);
    } catch (e) {
        console.error("Failed:", e);
    }
}
run();
