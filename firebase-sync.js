
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";

import {
  getAuth,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  onSnapshot,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

/* FIREBASE CONFIG */

const firebaseConfig = {
  apiKey: "AIzaSyArrU5Vuphyw50qc3K1Q73wGqY7cDhGeIw",
  authDomain: "fir-manager-e2e8c.firebaseapp.com",
  databaseURL: "https://fir-manager-e2e8c-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "fir-manager-e2e8c",
  storageBucket: "fir-manager-e2e8c.firebasestorage.app",
  messagingSenderId: "56081179978",
  appId: "1:56081179978:web:8b6d3972dc39f0652ccdb3",
  measurementId: "G-XF71L21146"
};

alert("STEP 1: FILE LOADED");

let app;

try {
  app = initializeApp(firebaseConfig);
  alert("STEP 2: FIREBASE INITIALIZED");
} catch (error) {
  alert("FIREBASE ERROR: " + error.message);
  throw error;
}










const auth = getAuth(app);
const db = getFirestore(app);

const $ = id => document.getElementById(id);

/* HTML ELEMENTS */

const authScreen = $("authScreen");
const appWorkspace = $("appWorkspace");
const authMessage = $("authMessage");
const accountEmail = $("accountEmail");
const syncStatus = $("syncStatus");
const logoutButton = $("logoutButton");
const loginForm = $("loginForm");
const loginButton = $("loginButton");

/* SYNC VARIABLES */

let currentUser = null;
let unsubscribeCloud = null;
let saveTimer = null;
let cloudReady = false;
let applyingCloudData = false;
let lastSavedJSON = "";

const SAVE_DELAY = 800;

/* MESSAGE HELPERS */

function showMessage(message, type = "danger") {
  authMessage.textContent = message;
  authMessage.className = `auth-message text-${type}`;
}

function setSyncStatus(message, type = "") {
  syncStatus.textContent = message;
  syncStatus.classList.remove("sync-success", "sync-error");

  if (type === "success") {
    syncStatus.classList.add("sync-success");
  }

  if (type === "error") {
    syncStatus.classList.add("sync-error");
  }
}

function showLoginScreen() {
  authScreen.classList.remove("d-none");
  appWorkspace.classList.add("d-none");

  accountEmail.textContent = "";
  logoutButton.classList.add("d-none");

  setSyncStatus("Not connected");
}

function showAppScreen(user) {
  authScreen.classList.add("d-none");
  appWorkspace.classList.remove("d-none");

  accountEmail.textContent = user.email || "";
  logoutButton.classList.remove("d-none");
}

function friendlyError(error) {
  const messages = {
    "auth/invalid-email": "Please enter a valid email address.",
    "auth/user-not-found": "No account found with this email.",
    "auth/wrong-password": "Incorrect password.",
    "auth/invalid-credential": "Incorrect email or password.",
    "auth/email-already-in-use": "This email is already registered.",
    "auth/weak-password": "Password must contain at least 6 characters.",
    "auth/network-request-failed": "Network error. Check your internet connection.",
    "auth/too-many-requests": "Too many attempts. Please try again later.",
    "permission-denied": "Firestore permission denied. Check your Firestore Rules."
  };

  return messages[error.code] ||
    error.message ||
    "Something went wrong. Please try again.";
}

/* LOGIN */

loginForm.addEventListener("submit", async event => {
  event.preventDefault();


alert("LOGIN BUTTON CLICKED");

  
  const email = $("loginEmail").value.trim();
  const password = $("loginPassword").value;

  loginButton.disabled = true;
  loginButton.textContent = "Logging in...";

  showMessage("");

  try {
   alert("BEFORE LOGIN REQUEST");

const result = await signInWithEmailAndPassword(auth, email, password);

alert("AFTER LOGIN REQUEST");

alert("LOGIN SUCCESSFULLY");



    alert(
  "CURRENT USER: " +
  (auth.currentUser ? auth.currentUser.email : "NULL")
);

    
  } catch (error) {

alert("LOGIN ERROR: " + error.message);

    
    showMessage(friendlyError(error));
  } finally {
    loginButton.disabled = false;
    loginButton.textContent = "Login";
  }
});

/* USER FIRESTORE DOCUMENT */

function getUserDocument(user) {
  return doc(db, "users", user.uid, "appData", "main");
}

/* STOP CLOUD SYNC */

function stopCloudSync() {
  cloudReady = false;
  applyingCloudData = false;

  if (unsubscribeCloud) {
    unsubscribeCloud();
    unsubscribeCloud = null;
  }

  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }

  currentUser = null;
  lastSavedJSON = "";

  window.setCloudSaveHandler(null);
}

/* SAVE TO FIRESTORE */

async function saveToCloud(data) {
  if (!currentUser || !cloudReady || applyingCloudData) return;

  const user = currentUser;
  const database = getUserDocument(user);
  const json = JSON.stringify(data);

  if (json === lastSavedJSON) return;

  try {
    setSyncStatus("Saving...", "");

    await setDoc(database, {
      data: data,
      updatedAt: serverTimestamp()
    });

    if (currentUser?.uid === user.uid) {
      lastSavedJSON = json;
      setSyncStatus("Cloud synced", "success");
    }
  } catch (error) {
    console.error("Cloud save error:", error);
    setSyncStatus("Sync failed", "error");
    console.error(friendlyError(error));
  }
}

/* AUTO SAVE SCHEDULER */

function scheduleCloudSave(data) {
  if (!currentUser || !cloudReady || applyingCloudData) return;

  if (saveTimer) {
    clearTimeout(saveTimer);
  }

  setSyncStatus("Changes pending...", "");

  const userId = currentUser.uid;

  saveTimer = setTimeout(() => {
    saveTimer = null;

    if (!currentUser || currentUser.uid !== userId) return;

    saveToCloud(data);
  }, SAVE_DELAY);
}

/* INITIALIZE USER DATA */

async function initializeUserData(user) {
  stopCloudSync();

  currentUser = user;

  showAppScreen(user);
  setSyncStatus("Loading cloud data...");

  const userDocument = getUserDocument(user);

  try {
    const localData = window.getAppDatabase();
    const localJSON = JSON.stringify(localData);

    const documentSnapshot = await getDoc(userDocument);

    if (!auth.currentUser || auth.currentUser.uid !== user.uid) {
      return;
    }

    if (documentSnapshot.exists()) {
      const cloudData = documentSnapshot.data()?.data;

      if (cloudData && cloudData.cpia && cloudData.unida) {
        applyingCloudData = true;

        try {
          window.replaceAppDatabase(cloudData);

          lastSavedJSON = JSON.stringify(
            window.getAppDatabase()
          );

          setSyncStatus("Cloud data loaded", "success");
        } finally {
          applyingCloudData = false;
        }
      } else {
        throw new Error("Cloud data format is invalid.");
      }
    } else {
      await setDoc(userDocument, {
        data: localData,
        updatedAt: serverTimestamp()
      });

      lastSavedJSON = localJSON;

      setSyncStatus("First backup completed", "success");
    }

    if (!auth.currentUser || auth.currentUser.uid !== user.uid) {
      return;
    }

    cloudReady = true;

    window.setCloudSaveHandler(scheduleCloudSave);

    /* REAL-TIME CLOUD LISTENER */

    unsubscribeCloud = onSnapshot(
      userDocument,

      snapshot => {
        if (!snapshot.exists()) return;

        const cloudData = snapshot.data()?.data;
        if (!cloudData) return;

        const cloudJSON = JSON.stringify(cloudData);

        if (cloudJSON === lastSavedJSON) return;
        if (saveTimer) return;

        applyingCloudData = true;

        try {
          window.replaceAppDatabase(cloudData);

          lastSavedJSON = JSON.stringify(
            window.getAppDatabase()
          );

          setSyncStatus("Updated from cloud", "success");
        } finally {
          applyingCloudData = false;
        }
      },

      error => {
        console.error("Cloud listener error:", error);
        setSyncStatus("Sync connection failed", "error");
      }
    );

  } catch (error) {
    console.error("Cloud initialization error:", error);

    cloudReady = false;
    applyingCloudData = false;

    window.setCloudSaveHandler(null);

    setSyncStatus("Cloud loading failed", "error");

    alert(
      "Could not load cloud data.\n\n" +
      friendlyError(error) +
      "\n\nPlease check your internet connection and Firestore Rules."
    );
  }
}

/* LOGOUT */

logoutButton.addEventListener("click", async () => {
  const confirmed = confirm("Are you sure you want to logout?");
  if (!confirmed) return;

  try {
    if (saveTimer && currentUser && cloudReady) {
      clearTimeout(saveTimer);
      saveTimer = null;

      await saveToCloud(window.getAppDatabase());
    }

    await signOut(auth);

  } catch (error) {
    console.error("Logout error:", error);
    alert(friendlyError(error));
  }
});

/* AUTH STATE LISTENER */


onAuthStateChanged(auth, async user => {
  alert(user ? "USER DETECTED" : "NO USER");

  if (user) {
    alert("USER FOUND: " + user.email);

    try {
      await initializeUserData(user);
      alert("USER INITIALIZATION FINISHED");
    } catch (error) {
      console.error("USER INITIALIZATION ERROR:", error);
      alert("INITIALIZATION ERROR: " + error.message);
    }

  } else {
    stopCloudSync();
    showLoginScreen();
  }
});
