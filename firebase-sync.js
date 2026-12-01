import { initializeApp } from
  "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";

import {
  getAuth,
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut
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
  apiKey: "AIzaSyC7Rm8e51zNMV0mBK1r0K5JD-jx_kDycA",
  authDomain: "fir-manager-95d4d.firebaseapp.com",
  projectId: "fir-manager-95d4d",
  storageBucket: "fir-manager-95d4d.firebasestorage.app",
  messagingSenderId: "305117450431",
  appId: "1:305117450431:web:f45f033199d52b25b7f60a",
  measurementId: "G-TH41E8J8TC"
};


/* =====================================
   INITIALIZE FIREBASE
===================================== */

const firebaseApp = initializeApp(firebaseConfig);

const auth = getAuth(firebaseApp);

const db = getFirestore(firebaseApp);


/* =====================================
   APPLICATION STATE
===================================== */

let currentUser = null;

let unsubscribeSnapshot = null;

let cloudReady = false;

let cloudSaveTimer = null;

let localChangesPending = false;

let authOperation = 0;


/* =====================================
   HTML ELEMENTS
===================================== */

const authScreen = document.getElementById("authScreen");
const appWorkspace = document.getElementById("appWorkspace");

const loginSection = document.getElementById("loginSection");
const registerSection = document.getElementById("registerSection");

const loginForm = document.getElementById("loginForm");
const registerForm = document.getElementById("registerForm");

const loginButton = document.getElementById("loginButton");
const registerButton = document.getElementById("registerButton");

const showRegisterButton = document.getElementById("showRegister");
const showLoginButton = document.getElementById("showLogin");

const logoutButton = document.getElementById("logoutButton");

const accountEmail = document.getElementById("accountEmail");

const syncStatus = document.getElementById("syncStatus");

const authMessage = document.getElementById("authMessage");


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
   AUTH MESSAGE
===================================== */

function showAuthMessage(message, type = "danger") {
  authMessage.textContent = message;

  authMessage.className =
    `auth-message alert alert-${type}`;

  authMessage.classList.remove("d-none");
}

function clearAuthMessage() {
  authMessage.textContent = "";
  authMessage.classList.add("d-none");
}


/* =====================================
   SYNC STATUS
===================================== */

function setSyncStatus(message, state = "normal") {
  const icons = {
    normal: "bi-cloud-check",
    loading: "bi-arrow-repeat",
    success: "bi-cloud-check-fill",
    error: "bi-cloud-slash-fill"
  };

  syncStatus.className = "live-label";

  if (state === "error") {
    syncStatus.classList.add("sync-error");
  } else if (state === "success") {
    syncStatus.classList.add("sync-success");
  }

  syncStatus.innerHTML = `
    <i class="bi ${icons[state] || icons.normal}"></i>
    ${message}
  `;
}


/* =====================================
   AUTH ERROR MESSAGES
===================================== */

function readableAuthError(error) {
  const code = error?.code || "";

  const messages = {
    "auth/invalid-email":
      "Please enter a valid email address.",

    "auth/user-not-found":
      "No account found with this email address.",

    "auth/wrong-password":
      "Incorrect password. Please try again.",

    "auth/invalid-credential":
      "Incorrect email or password.",

    "auth/email-already-in-use":
      "This email is already registered. Please sign in.",

    "auth/weak-password":
      "Password must contain at least 6 characters.",

    "auth/network-request-failed":
      "Network error. Please check your internet connection.",

    "auth/too-many-requests":
      "Too many attempts. Please try again later.",

    "permission-denied":
      "Firebase permission denied. Please check Firestore Security Rules.",

    "unavailable":
      "Firebase is temporarily unavailable. Please try again."
  };

  return messages[code] ||
    error?.message ||
    "Something went wrong. Please try again.";
}


/* =====================================
   SHOW LOGIN / REGISTER
===================================== */

showRegisterButton.addEventListener("click", () => {
  clearAuthMessage();

  loginSection.classList.add("d-none");
  registerSection.classList.remove("d-none");
});

showLoginButton.addEventListener("click", () => {
  clearAuthMessage();

  registerSection.classList.add("d-none");
  loginSection.classList.remove("d-none");
});


/* =====================================
   LOGIN
===================================== */

loginForm.addEventListener("submit", async event => {
  event.preventDefault();

  clearAuthMessage();

  const email =
    document.getElementById("loginEmail").value.trim();

  const password =
    document.getElementById("loginPassword").value;

  loginButton.disabled = true;

  loginButton.innerHTML = `
    <span class="spinner-border spinner-border-sm"></span>
    Signing In...
  `;

  try {
    await signInWithEmailAndPassword(
      auth,
      email,
      password
    );

  } catch (error) {
    showAuthMessage(readableAuthError(error));

  } finally {
    loginButton.disabled = false;

    loginButton.innerHTML = `
      <i class="bi bi-box-arrow-in-right"></i>
      Sign In
    `;
  }
});


/* =====================================
   REGISTER
===================================== */

registerForm.addEventListener("submit", async event => {
  event.preventDefault();

  clearAuthMessage();

  const email =
    document.getElementById("registerEmail").value.trim();

  const password =
    document.getElementById("registerPassword").value;

  const confirmPassword =
    document.getElementById("confirmPassword").value;

  if (password.length < 6) {
    showAuthMessage(
      "Password must contain at least 6 characters."
    );
    return;
  }

  if (password !== confirmPassword) {
    showAuthMessage(
      "Password and Confirm Password do not match."
    );
    return;
  }

  registerButton.disabled = true;

  registerButton.innerHTML = `
    <span class="spinner-border spinner-border-sm"></span>
    Creating Account...
  `;

  try {
    await createUserWithEmailAndPassword(
      auth,
      email,
      password
    );

  } catch (error) {
    showAuthMessage(readableAuthError(error));

  } finally {
    registerButton.disabled = false;

    registerButton.innerHTML = `
      <i class="bi bi-person-plus-fill"></i>
      Create Account
    `;
  }
});


/* =====================================
   LOGOUT
===================================== */

logoutButton.addEventListener("click", async () => {
  const confirmed = confirm(
    "Are you sure you want to logout?"
  );

  if (!confirmed) return;

  try {
    await signOut(auth);

  } catch (error) {
    alert(readableAuthError(error));
  }
});


/* =====================================
   STOP CLOUD LISTENER
===================================== */

function stopCloudSync() {
  cloudReady = false;
  localChangesPending = false;

  if (cloudSaveTimer) {
    clearTimeout(cloudSaveTimer);
    cloudSaveTimer = null;
  }

  if (unsubscribeSnapshot) {
    unsubscribeSnapshot();
    unsubscribeSnapshot = null;
  }

  window.setCloudSaveHandler(null);
}


/* =====================================
   SAVE DATA TO FIRESTORE
===================================== */

async function saveToCloud(data, user) {
  if (!user || !cloudReady) return;

  if (currentUser?.uid !== user.uid) return;

  const documentRef = getUserDocument(user);

  try {
    setSyncStatus("Saving to Cloud...", "loading");

    await setDoc(
      documentRef,
      {
        data: JSON.parse(JSON.stringify(data)),
        updatedAt: serverTimestamp()
      },
      {
        merge: true
      }
    );

    if (currentUser?.uid === user.uid) {
      localChangesPending = false;

      setSyncStatus("Cloud Synced", "success");
    }

  } catch (error) {
    console.error("Cloud save error:", error);

    setSyncStatus("Sync Failed", "error");

    console.error(
      "Please check your internet connection and Firestore rules."
    );
  }
}


/* =====================================
   DEBOUNCED CLOUD SAVE
===================================== */

function scheduleCloudSave(data) {
  if (!currentUser || !cloudReady) return;

  localChangesPending = true;

  const user = currentUser;

  const dataCopy = JSON.parse(
    JSON.stringify(data)
  );

  if (cloudSaveTimer) {
    clearTimeout(cloudSaveTimer);
  }

  cloudSaveTimer = setTimeout(() => {
    cloudSaveTimer = null;

    saveToCloud(dataCopy, user);

  }, 700);
}


/* =====================================
   REGISTER CLOUD SAVE HANDLER
===================================== */

window.setCloudSaveHandler(scheduleCloudSave);


/* =====================================
   INITIAL CLOUD LOAD
===================================== */

async function initializeUserCloud(user, operation) {
  stopCloudSync();

  currentUser = user;

  setSyncStatus("Loading Cloud Data...", "loading");

  const documentRef = getUserDocument(user);

  try {
    const documentSnapshot = await getDoc(documentRef);

    // Ignore an old login operation.
    if (operation !== authOperation) return;

    if (documentSnapshot.exists()) {
      const cloudDocument = documentSnapshot.data();

      if (
        !cloudDocument.data ||
        !cloudDocument.data.cpia ||
        !cloudDocument.data.unida
      ) {
        throw new Error(
          "Cloud data format is invalid. Please check your backup."
        );
      }

      // Existing cloud data takes priority over local data.
      window.replaceAppDatabase(cloudDocument.data);

    } else {
      // First login: upload existing local data.
      const localData = window.getAppDatabase();

      await setDoc(documentRef, {
        data: localData,
        updatedAt: serverTimestamp()
      });

      if (operation !== authOperation) return;
    }

    if (operation !== authOperation) return;

    cloudReady = true;
    window.setCloudSaveHandler(scheduleCloudSave);

    startRealtimeSync(user, operation);

    authScreen.classList.add("d-none");
    appWorkspace.classList.remove("d-none");

    accountEmail.textContent = user.email || "";

    accountEmail.classList.remove("d-none");
    logoutButton.classList.remove("d-none");

    setSyncStatus("Cloud Synced", "success");

  } catch (error) {
    console.error("Cloud initialization error:", error);

    if (operation !== authOperation) return;

    cloudReady = false;

    setSyncStatus("Cloud Error", "error");

    authScreen.classList.remove("d-none");
    appWorkspace.classList.add("d-none");

    showAuthMessage(
      "Could not load your cloud data: " +
      readableAuthError(error)
    );

    // Do not automatically overwrite cloud data after an error.
  }
}


/* =====================================
   REALTIME CLOUD SYNC
===================================== */

function startRealtimeSync(user, operation) {
  const documentRef = getUserDocument(user);

  if (unsubscribeSnapshot) {
    unsubscribeSnapshot();
    unsubscribeSnapshot = null;
  }

  unsubscribeSnapshot = onSnapshot(
    documentRef,

    snapshot => {
      if (operation !== authOperation) return;

      if (!snapshot.exists()) return;

      const cloudDocument = snapshot.data();

      if (!cloudDocument.data) return;

      // If local changes are waiting to upload,
      // do not replace them with an older snapshot.
      if (localChangesPending) return;

      const localData = window.getAppDatabase();

      const localJSON = JSON.stringify(localData);

      const cloudJSON = JSON.stringify(cloudDocument.data);

      // No need to reload identical data.
      if (localJSON !== cloudJSON) {
        window.replaceAppDatabase(cloudDocument.data);
      }

      setSyncStatus("Cloud Synced", "success");
    },

    error => {
      console.error("Realtime sync error:", error);

      setSyncStatus("Sync Error", "error");
    }
  );
}


/* =====================================
   AUTHENTICATION STATE LISTENER
===================================== */

onAuthStateChanged(auth, async user => {
  const operation = ++authOperation;

  stopCloudSync();

  if (!user) {
    currentUser = null;

    authScreen.classList.remove("d-none");
    appWorkspace.classList.add("d-none");

    accountEmail.classList.add("d-none");
    logoutButton.classList.add("d-none");

    setSyncStatus("Sign In Required", "normal");

    return;
  }

  currentUser = user;

  clearAuthMessage();

  await initializeUserCloud(user, operation);
});
