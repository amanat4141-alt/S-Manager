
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

/* =========================================================
   FIREBASE CONFIG
========================================================= */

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

/* =========================================================
   INITIALIZE FIREBASE
========================================================= */

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

const $ = id => document.getElementById(id);

/* =========================================================
   HTML ELEMENTS
========================================================= */

const authScreen = $("authScreen");
const appWorkspace = $("appWorkspace");
const authMessage = $("authMessage");
const accountEmail = $("accountEmail");
const syncStatus = $("syncStatus");
const logoutButton = $("logoutButton");
const loginForm = $("loginForm");
const loginButton = $("loginButton");

/* =========================================================
   SYNC VARIABLES
========================================================= */

let currentUser = null;
let unsubscribeCloud = null;
let saveTimer = null;

let cloudReady = false;
let applyingCloudData = false;
let lastSavedJSON = "";

let authInitializationId = 0;

const SAVE_DELAY = 800;

/* =========================================================
   MESSAGE HELPERS
========================================================= */

function showMessage(message, type = "danger") {
  if (!authMessage) return;

  authMessage.textContent = message;
  authMessage.className = `auth-message text-${type}`;
}

function setSyncStatus(message, type = "") {
  if (!syncStatus) return;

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

/* =========================================================
   SCREEN CONTROL
========================================================= */


function showLoginScreen() {
  if (authScreen) {
    authScreen.classList.remove("d-none");
    authScreen.style.display = "block";
  }

  if (appWorkspace) {
    appWorkspace.classList.add("d-none");
    appWorkspace.style.display = "none";
  }

  if (accountEmail) {
    accountEmail.textContent = "";
  }

  if (logoutButton) {
    logoutButton.classList.add("d-none");
  }

  setSyncStatus("Not connected");
}

function showAppScreen(user) {
  if (authScreen) {
    authScreen.classList.add("d-none");
    authScreen.style.display = "none";
  }

  if (appWorkspace) {
    appWorkspace.classList.remove("d-none");
    appWorkspace.style.display = "block";
  }

  if (accountEmail) {
    accountEmail.textContent = user.email || "";
  }

  if (logoutButton) {
    logoutButton.classList.remove("d-none");
  }
}


/* =========================================================
   FRIENDLY ERROR MESSAGES
========================================================= */

function friendlyError(error) {
  const messages = {
    "auth/invalid-email":
      "Please enter a valid email address.",

    "auth/user-not-found":
      "No account found with this email.",

    "auth/wrong-password":
      "Incorrect password.",

    "auth/invalid-credential":
      "Incorrect email or password.",

    "auth/email-already-in-use":
      "This email is already registered.",

    "auth/weak-password":
      "Password must contain at least 6 characters.",

    "auth/network-request-failed":
      "Network error. Check your internet connection.",

    "auth/too-many-requests":
      "Too many attempts. Please try again later.",

    "permission-denied":
      "Firestore permission denied. Check your Firestore Rules."
  };

  return messages[error.code] ||
    error.message ||
    "Something went wrong. Please try again.";
}


/* =========================================================
   LOGIN
========================================================= */

if (loginForm) {
  loginForm.addEventListener("submit", async event => {
    event.preventDefault();

    const email = $("loginEmail")?.value.trim();
    const password = $("loginPassword")?.value;

    if (!email || !password) {
      showMessage("Please enter email and password.");
      return;
    }

    if (loginButton) {
      loginButton.disabled = true;
      loginButton.textContent = "Logging in...";
    }

    showMessage("");

    try {
      const credential = await signInWithEmailAndPassword(
        auth,
        email,
        password
      );

      // Immediately open the dashboard.
      showAppScreen(credential.user);

      showMessage("Login successful.", "success");

      // Cloud initialization is handled by
      // onAuthStateChanged below.

    } catch (error) {
      console.error("Login error:", error);
      showMessage(friendlyError(error));

    } finally {
      if (loginButton) {
        loginButton.disabled = false;
        loginButton.textContent = "Login";
      }
    }
  });
}


/* =========================================================
   USER FIRESTORE DOCUMENT
========================================================= */

function getUserDocument(user) {
  return doc(
    db,
    "users",
    user.uid,
    "appData",
    "main"
  );
}

/* =========================================================
   STOP CLOUD SYNC
========================================================= */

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

  if (typeof window.setCloudSaveHandler === "function") {
    window.setCloudSaveHandler(null);
  }
}

/* =========================================================
   SAVE TO FIRESTORE
========================================================= */

async function saveToCloud(data) {
  if (!currentUser || !cloudReady || applyingCloudData) {
    return;
  }

  const user = currentUser;
  const userDocument = getUserDocument(user);
  const json = JSON.stringify(data);

  if (json === lastSavedJSON) {
    return;
  }

  try {
    setSyncStatus("Saving...");

    await setDoc(userDocument, {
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

/* =========================================================
   AUTO SAVE SCHEDULER
========================================================= */

function scheduleCloudSave(data) {
  if (!currentUser || !cloudReady || applyingCloudData) {
    return;
  }

  if (saveTimer) {
    clearTimeout(saveTimer);
  }

  setSyncStatus("Changes pending...");

  const userId = currentUser.uid;

  saveTimer = setTimeout(() => {
    saveTimer = null;

    if (!currentUser || currentUser.uid !== userId) {
      return;
    }

    saveToCloud(data);

  }, SAVE_DELAY);
}

/* =========================================================
   INITIALIZE USER DATA
========================================================= */

async function initializeUserData(user) {
  stopCloudSync();

  currentUser = user;

  // Show dashboard immediately after successful login.
  showAppScreen(user);

  setSyncStatus("Loading cloud data...");

  const userDocument = getUserDocument(user);

  try {
    if (typeof window.getAppDatabase !== "function") {
      throw new Error(
        "App database is not ready. Check script.js loading."
      );
    }

    if (typeof window.replaceAppDatabase !== "function") {
      throw new Error(
        "Database update function is missing in script.js."
      );
    }

    const localData = window.getAppDatabase();
    const localJSON = JSON.stringify(localData);

    const documentSnapshot = await getDoc(userDocument);

    // Check whether the same user is still logged in.
    if (
      !auth.currentUser ||
      auth.currentUser.uid !== user.uid
    ) {
      return;
    }

    if (documentSnapshot.exists()) {
      const cloudData = documentSnapshot.data()?.data;

      // Validate cloud data without rejecting older
      // data that may not yet contain the COURSE department.
      if (
        !cloudData ||
        typeof cloudData !== "object" ||
        !cloudData.cpia ||
        !cloudData.unida
      ) {
        throw new Error("Cloud data format is invalid.");
      }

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
      // First-time cloud backup.
      await setDoc(userDocument, {
        data: localData,
        updatedAt: serverTimestamp()
      });

      if (
        !auth.currentUser ||
        auth.currentUser.uid !== user.uid
      ) {
        return;
      }

      lastSavedJSON = localJSON;

      setSyncStatus("First backup completed", "success");
    }

    if (
      !auth.currentUser ||
      auth.currentUser.uid !== user.uid
    ) {
      return;
    }

    // Enable automatic cloud saving.
    cloudReady = true;

    window.setCloudSaveHandler(scheduleCloudSave);

    /* =====================================================
       REAL-TIME CLOUD LISTENER
    ===================================================== */

    unsubscribeCloud = onSnapshot(
      userDocument,

      snapshot => {
        if (!snapshot.exists()) {
          return;
        }

        const cloudData = snapshot.data()?.data;

        if (!cloudData) {
          return;
        }

        const cloudJSON = JSON.stringify(cloudData);

        if (cloudJSON === lastSavedJSON) {
          return;
        }

        if (saveTimer) {
          return;
        }

        if (!auth.currentUser || auth.currentUser.uid !== user.uid) {
          return;
        }

        applyingCloudData = true;

        try {
          window.replaceAppDatabase(cloudData);

          lastSavedJSON = JSON.stringify(
            window.getAppDatabase()
          );

          setSyncStatus("Updated from cloud", "success");

        } catch (error) {
          console.error("Cloud update error:", error);
          setSyncStatus("Cloud update failed", "error");

        } finally {
          applyingCloudData = false;
        }
      },

      error => {
        console.error("Cloud listener error:", error);

        setSyncStatus(
          "Sync connection failed",
          "error"
        );
      }
    );

  } catch (error) {
    console.error("Cloud initialization error:", error);

    cloudReady = false;
    applyingCloudData = false;

    if (typeof window.setCloudSaveHandler === "function") {
      window.setCloudSaveHandler(null);
    }

    setSyncStatus("Cloud loading failed", "error");

    // Keep the dashboard visible even if cloud loading fails.
    if (auth.currentUser?.uid === user.uid) {
      showAppScreen(user);
    }

    alert(
      "Could not load cloud data.\n\n" +
      friendlyError(error) +
      "\n\nYour local app data has not been deleted."
    );
  }
}

/* =========================================================
   LOGOUT
========================================================= */

if (logoutButton) {
  logoutButton.addEventListener("click", async () => {
    const confirmed = confirm(
      "Are you sure you want to logout?"
    );

    if (!confirmed) {
      return;
    }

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
}

/* =========================================================
   AUTH STATE LISTENER
   Runs initialization only once per auth event.
========================================================= */

onAuthStateChanged(auth, async user => {
  const initializationId = ++authInitializationId;

  if (user) {
    showAppScreen(user);

    try {
      await initializeUserData(user);

      // Ignore an outdated initialization.
      if (initializationId !== authInitializationId) {
        return;
      }

    } catch (error) {
      console.error("User initialization error:", error);

      if (initializationId === authInitializationId) {
        showAppScreen(user);
        setSyncStatus("Cloud loading failed", "error");
      }
    }

  } else {
    stopCloudSync();
    showLoginScreen();
  }
});
