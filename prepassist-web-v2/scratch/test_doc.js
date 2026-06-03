const admin = require("firebase-admin");
const { getFirestore } = require("firebase-admin/firestore");
if (!admin.apps.length) admin.initializeApp({ projectId: "demo" });
const db = getFirestore();
try { db.collection("test").doc(undefined); } catch (e) { console.log("undefined:", e.message); }
try { db.collection("test").doc(""); } catch (e) { console.log("empty string:", e.message); }
try { db.collection("test").doc(" "); } catch (e) { console.log("space:", e.message); }
