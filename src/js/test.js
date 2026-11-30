import { db } from "./firebase.js";
import { collection, addDoc } from "./demo-firestore.js";

try {
  const docRef = await addDoc(collection(db, "test"), {
    message: "Hello Firebase",
    createdAt: new Date()
  });
  console.log("Saved! ID:", docRef.id);
} catch (e) {
  console.error("Error:", e);
}