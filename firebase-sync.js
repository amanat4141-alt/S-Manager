
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";

import {
  getAuth,
  createUserWithEmailAndPassword,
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

/* =====================================
   FIREBASE CONFIGURATION
===================================== */

const firebaseConfig = {
  apiKey: "AIzaSyArrU5Vuphyw50qc3K1Q73WqG7yDhGeIw",
  authDomain: "fir-manager-e2e8e.firebaseapp.com",
  projectId: "fir-manager-e2e8e",
  storageBucket: "fir-manager-e2e8e.firebasestorage.app",
  messagingSenderId: "56081179978",
  appId: "1:56081179978:web:05faa026cb4729452ccdb3",
  measurementId: "G-LWGCBR12H6"
};

/* =====================================
   INITIALIZE FIREBASE
===================================== */

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

/* =====================================
   ELEMENTS
===================================== */

const $ = id => document.getElementById(id);

const authScreen = $("authScreen");
const appWorkspace = $("appWorkspace");
const loginSection = $("loginSection");
const registerSection = $("registerSection");

const loginForm = $("loginForm");
const registerForm = $("registerForm");

const authMessage = $("authMessage");
const accountEmail = $("accountEmail");
const syncStatus = $("syncStatus");
const logoutButton = $("logoutButton");

const loginButton = $("loginButton");
const registerButton = $("registerButton");

/* =====================================
   SYNC VARIABLES
===================================== */

let currentUser = null;
let unsubscribeCloud = null;
let saveTimer = null;

let cloudReady = false;
let applyingCloudData = false;
let lastSavedJSON = "";

const SAVE_DELAY = 800;

/* =====================================
   UI HELPERS
===================================== */

function showMessage(message, type = "danger") {
  authMessage.textContent = message;
  authMessage.className = `auth-message text-${type}`;
}

function setSyncStatus(message, type = "") {
  syncStatus.textContent = message;

  syncStatus.classList.remove(
    "sync-success",
    "sync-error"
  );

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

/* =====================================
   LOGIN / REGISTER SWITCH
===================================== */

$("showRegister").addEventListener("click", () => {
  loginSection.classList.add("d-none");
  registerSection.classList.remove("d-none");
  showMessage("");
});

$("showLogin").addEventListener("click", () => {
  registerSection.classList.add("d-none");
  loginSection.classList.remove("d-none");
  showMessage("");
});

/* =====================================
   LOGIN
===================================== */

loginForm.addEventListener("submit", async event => {
  event.preventDefault();

  const email = $("loginEmail").value.trim();
  const password = $("loginPassword").value;

  loginButton.disabled = true;
  loginButton.textContent = "Logging in...";

  showMessage("");

  try {
    await signInWithEmailAndPassword(auth, email, password);
  } catch (error) {
    showMessage(friendlyError(error));
  } finally {
    loginButton.disabled = false;
    loginButton.textContent = "Login";
  }
});

/* =====================================
   CREATE ACCOUNT
===================================== */

registerForm.addEventListener("submit", async event => {
  event.preventDefault();

  const email = $("registerEmail").value.trim();
  const password = $("registerPassword").value;
  const confirmPassword = $("confirmPassword").value;

  if (password !== confirmPassword) {
    showMessage("Passwords do not match.");
    return;
  }

  if (password.length < 6) {
    showMessage("Password must contain at least 6 characters.");
    return;
  }

  registerButton.disabled = true;
  registerButton.textContent = "Creating account...";

  showMessage("");

  try {
    await createUserWithEmailAndPassword(auth, email, password);
  } catch (error) {
    showMessage(friendlyError(error));
  } finally {
    registerButton.disabled = false;
    registerButton.textContent = "Create account";
  }
});

/* =====================================
   FIRESTORE DOCUMENT
===================================== */

function getUserDocument(user) {
  return doc(
    db,
    "users",
    user.uid,
    "appData",
    "main"
  );
}

/* =====================================
   STOP PREVIOUS SYNC
===================================== */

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

/* =====================================
   SAVE DATA TO FIRESTORE
===================================== */

async function saveToCloud(data) {
  if (!currentUser || !cloudReady || applyingCloudData) {
    return;
  }

  const user = currentUser;
  const database = getUserDocument(user);
  const json = JSON.stringify(data);

  if (json === lastSavedJSON) {
    return;
  }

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

/* =====================================
   DEBOUNCED CLOUD SAVE
===================================== */

function scheduleCloudSave(data) {
  if (!currentUser || !cloudReady || applyingCloudData) {
    return;
  }

  if (saveTimer) {
    clearTimeout(saveTimer);
  }

  setSyncStatus("Changes pending...", "");

  const userId = currentUser.uid;

  saveTimer = setTimeout(() => {
    if (!currentUser || currentUser.uid !== userId) {
      return;
    }

    saveToCloud(data);
  }, SAVE_DELAY);
}

/* =====================================
   LOAD CLOUD DATA
===================================== */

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

    // Check whether the user changed while loading.
    if (!auth.currentUser || auth.currentUser.uid !== user.uid) {
      return;
    }

    if (documentSnapshot.exists()) {
      const cloudData = documentSnapshot.data()?.data;

      if (cloudData && cloudData.cpia && cloudData.unida) {
        applyingCloudData = true;

        window.replaceAppDatabase(cloudData);

        lastSavedJSON = JSON.stringify(
          window.getAppDatabase()
        );

        applyingCloudData = false;

        setSyncStatus("Cloud data loaded", "success");
      } else {
        throw new Error("Cloud data format is invalid.");
      }

    } else {
      // First login on this account:
      // Upload existing local data to Firestore.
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

    // Listen for changes from other devices.
    unsubscribeCloud = onSnapshot(
      userDocument,
      snapshot => {
        if (!snapshot.exists()) return;

        const cloudData = snapshot.data()?.data;
        if (!cloudData) return;

        const cloudJSON = JSON.stringify(cloudData);

        // Ignore the same data that is already on this device.
        if (cloudJSON === lastSavedJSON) {
          return;
        }

        // If a local save is waiting, don't overwrite it.
        if (saveTimer) {
          return;
        }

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
    window.setCloudSaveHandler(null);
    setSyncStatus("Cloud loading failed", "error");

    alert(
      "Could not load cloud data.\n\n" +
      friendlyError(error) +
      "\n\nPlease check your internet connection and Firestore Rules."
    );
  }
}

/* =====================================
   LOGOUT
===================================== */

logoutButton.addEventListener("click", async () => {
  const confirmed = confirm(
    "Are you sure you want to logout?"
  );

  if (!confirmed) return;

  try {
    // Finish any pending save before logout.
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

/* =====================================
   AUTHENTICATION STATE
===================================== */

onAuthStateChanged(auth, async user => {
  if (user) {
    await initializeUserData(user);
  } else {
    stopCloudSync();
    showLoginScreen();
  }
});
