const admin = require("firebase-admin");
const fs = require("fs");
let message = null;
// Path to your service account key file
const serviceAccount = JSON.parse(
    fs.readFileSync("./serviceAccountKey.json", "utf8")
);

// Now you can use the admin.messaging() service
function initializeFirebase() {
    admin.initializeApp({
        credential: admin.credential.cert(serviceAccount),
    });
}

async function collectivePush({ tokens, data }) {
    if (!message) throw new Error("Firebase not initialized.");
    if (!Array.isArray(tokens) || tokens.length <= 0) throw new Error("Invalid tokens.");
    await messaging.sendMulticast({
        tokens,
        notification: {
            title: "Batch notification",
            body: "Hello all devices!",
        },
        data
    });

}

async function pushToDevice(token, data) {
    if (!message) throw new Error("Firebase not initialized.");
    await messaging.send({
        token,
        notification: {
            title: "Single notification",
            body: "Hello device!",
        },
        data
    });
}

function getFirebaseAdmin() { return admin };

module.exports = { initializeFirebase, getFirebaseAdmin, collectivePush, pushToDevice };
