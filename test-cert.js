const admin = require('firebase-admin');
try {
  admin.credential.cert({
    projectId: 'test',
    clientEmail: 'test@test.com',
    privateKey: 'invalid-key'
  });
  console.log("Success");
} catch (e) {
  console.log("Error thrown:", e.message);
}
