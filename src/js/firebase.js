import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyDW8iUGOIIi6kUID5CIPywByVkQpZku_Mw",
  authDomain: "b2b-operations.firebaseapp.com",
  projectId: "b2b-operations",
  storageBucket: "b2b-operations.firebasestorage.app",
  messagingSenderId: "88299555198",
  appId: "1:88299555198:web:0f39071547c751e5944b2f",
  measurementId: "G-QDY274FP56"
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
// Most dashboard collection reads and writes still use the in-memory/IndexedDB
// demo adapter. Authentication always uses real Firebase to preserve the
// existing role gate.
export const db = Object.freeze({demo:true});
// The site-proposal pipeline (siteApplications, siteArchives, siteDocuments,
// businessDevelopment/dashboard) persists to this real Cloud Firestore
// instance instead, so a proposal Business Development creates is genuinely
// shared across every role that reads it -- no bundled fixture rows are
// ever written here; only records created from the browser from now on.
export const firestoreDb = getFirestore(app);
