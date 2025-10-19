const admin = require("firebase-admin");
const fs = require("fs");
let message = null;
let serviceAccount = null;
// Path to your service account key file
function getServiceAccount() {
    if (serviceAccount) return serviceAccount
    try {
        serviceAccount = JSON.parse(
            fs.readFileSync("./firebase-cred.json", "utf8")
        );
    } catch (error) {
        console.warn('Failed to load firebase config ', error)
    }
}

// Now you can use the admin.messaging() service
function initializeFirebase() {
    const serviceAccount = getServiceAccount();
    if (!serviceAccount) {
        console.error("Failed to load the service account")
        return
    }
    admin.initializeApp({
        credential: admin.credential.cert(),
    })
    message = admin.messaging();

}

async function collectivePush({ tokens, payload = {}, data = {} }) {
    if (!message) throw new Error("Firebase not initialized.");
    if (!Array.isArray(tokens) || tokens.length <= 0) throw new Error("Invalid tokens.");

    const response = await message.sendEachForMulticast({
        tokens,
        notification: payload,
        data
    });

    const failedTokens = [];
    if (response.failureCount > 0) {
        response.responses.forEach((resp, idx) => {
            if (!resp.success) {
                failedTokens.push({ token: tokens[idx], message: resp.error.message });
            }
        });
    }
    return failedTokens;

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
