const STORAGE_KEY = "certificate_manager_desktop_v7";

let database = loadDatabase();
let currentDepartment = null;
let selectedListId = null;
let currentFilter = "all";
let editMode = false;
let editingPersonId = null;
let pendingAction = null;
let confirmNoAction = null;

const $ = id => document.getElementById(id);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

const departmentData = () => currentDepartment ? database[currentDepartment] : null;
const currentList = () => departmentData()?.lists.find(l => l.id === selectedListId);

/* DATA NORMALIZATION */

function normalizeData(data) {
  const result = {
    cpia: { lists: [], references: [] },
    unida: { lists: [], references: [] }
  };

  ["cpia", "unida"].forEach(type => {
    const source = data[type] || {};

    result[type].lists = (source.lists || []).map(list => ({
      ...list,
      id: list.id || uid(),
      name: list.name || "Unnamed List",
      createdAt: list.createdAt || new Date().toISOString(),
      people: (list.people || []).map(p => ({
        ...p,
        id: p.id || uid(),
        nome: p.nome || "",
        cognome: p.cognome || "",
        luogo: p.luogo || "",
        data: p.data || "",
        sesso: p.sesso || "",
        number: p.number || "",
        reference: p.reference || "",
        status: p.status || "pending"
      }))
    }));

    // Only load references saved in the Reference Directory.
    // Do not recreate deleted references from old person records.
    const refs = Array.isArray(source.references) ? source.references : [];

    result[type].references = refs.map(r =>
      typeof r === "string"
        ? { id: uid(), name: r.trim() }
        : { id: r.id || uid(), name: String(r.name || "").trim() }
    ).filter(r => r.name);
  });

  return result;
}

function loadDatabase() {
  const oldKeys = [
    "certificate_manager_desktop_v6",
    "certificate_manager_bootstrap_v5",
    "certificate_manager_bootstrap_v4",
    "certificate_manager_separate_modes_v3",
    "certificate_manager_final_v2"
  ];

  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved?.cpia && saved?.unida) return normalizeData(saved);
  } catch (e) {
    console.warn("Could not read saved data:", e);
  }

  for (const key of oldKeys) {
    try {
      const old = JSON.parse(localStorage.getItem(key));

      if (old?.cpia?.lists && old?.unida?.lists) {
        const migrated = normalizeData(old);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
        return migrated;
      }
    } catch (e) {
      console.warn("Could not migrate old data:", e);
    }
  }

  return normalizeData({});
}

/* LOCAL SAVE + FIREBASE CLOUD SAVE */

function saveDatabase() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(database));

    // Firebase module registers this handler after authentication.
    if (typeof window.cloudSaveHandler === "function") {
      window.cloudSaveHandler(database);
    }

  } catch (e) {
    alert("Data could not be saved. Your browser storage may be full.");
    console.error(e);
  }
}

/*
  Firebase module uses these functions to read and replace
  the application database without changing the existing features.
*/

window.getAppDatabase = function () {
  return database;
};

window.replaceAppDatabase = function (data) {
  database = normalizeData(data);

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(database));
  } catch (e) {
    console.error("Could not save cloud data locally:", e);
  }

  renderDepartment();

  if (selectedListId) {
    if (currentList()) {
      renderListPage();
    } else {
      selectedListId = null;
      editMode = false;

      $("listPage").classList.add("d-none");
      $("departmentScreen").classList.remove("d-none");
    }
  }
};

window.setCloudSaveHandler = function (handler) {
  window.cloudSaveHandler = handler;
};

/* HELPERS */

function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));
}

function safeFileName(name) {
  return String(name || "certificate")
    .replace(/[\\/:*?"<>|]/g, "_")
    .trim();
}

function formatDate(value) {
  if (!value) return "";

  const parts = String(value).split("-");

  if (parts.length === 3 && parts[0].length === 4) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }

  return value;
}

function normalizeReferenceName(value) {
  return String(value || "").trim().toLowerCase();
}

/* PAGE NAVIGATION */

function openDepartment(type) {
  currentDepartment = type;
  selectedListId = null;
  editMode = false;
  currentFilter = "all";

  $("homeScreen").classList.add("d-none");
  $("listPage").classList.add("d-none");
  $("departmentScreen").classList.remove("d-none");

  $("departmentTitle").textContent =
    type === "cpia" ? "CPIA Certificate" : "UNIDA Certificate";

  $("sectionIcon").innerHTML = type === "cpia"
    ? '<i class="bi bi-patch-check-fill"></i>'
    : '<i class="bi bi-mortarboard-fill"></i>';

  $("globalSearch").value = "";

  renderDepartment();
}

function goHome() {
  currentDepartment = null;
  selectedListId = null;
  editMode = false;

  $("departmentScreen").classList.add("d-none");
  $("listPage").classList.add("d-none");
  $("homeScreen").classList.remove("d-none");
}

function backToLists() {
  selectedListId = null;
  editMode = false;

  $("listPage").classList.add("d-none");
  $("departmentScreen").classList.remove("d-none");

  renderDepartment();
}

function renderDepartment() {
  if (!currentDepartment) return;

  renderStats();
  renderLists();
  renderGlobalSearch();
}

/* DASHBOARD */

function renderStats() {
  const d = departmentData();
  const people = d.lists.flatMap(l => l.people);

  $("statLists").textContent = d.lists.length;
  $("statPeople").textContent = people.length;
  $("statDone").textContent = people.filter(p => p.status === "done").length;
  $("statRefs").textContent = d.references.length;
}

function createList() {
  const name = $("newListName").value.trim();

  if (!name) {
    $("newListName").focus();
    return;
  }

  if (departmentData().lists.some(
    l => l.name.toLowerCase() === name.toLowerCase()
  )) {
    alert("A list with this name already exists.");
    return;
  }

  const list = {
    id: uid(),
    name,
    createdAt: new Date().toISOString(),
    people: []
  };

  departmentData().lists.unshift(list);

  saveDatabase();

  $("newListName").value = "";

  renderDepartment();
  openList(list.id);
}

/* RENDER LISTS WITH DELETE BUTTON */

function renderLists() {
  const lists = departmentData().lists;

  $("listCount").textContent = `${lists.length} Lists`;

  $("listsContainer").innerHTML = lists.length
    ? lists.map(list => `
      <div class="list-card">

        <button
          type="button"
          class="list-card-open"
          onclick="openList('${escapeHTML(list.id)}')"
          aria-label="Open ${escapeHTML(list.name)}">

          <span class="list-card-icon">
            <i class="bi bi-folder2-open"></i>
          </span>

          <span class="list-card-text">
            <strong>${escapeHTML(list.name)}</strong>
            <small>
              ${list.people.length} people ·
              ${list.people.filter(p => p.status === "done").length} completed
            </small>
          </span>

          <i class="bi bi-chevron-right"></i>
        </button>

        <button
          type="button"
          class="list-delete-btn"
          title="Delete List"
          aria-label="Delete ${escapeHTML(list.name)}"
          onclick="requestDeleteList('${escapeHTML(list.id)}')">

          <i class="bi bi-trash3-fill"></i>
        </button>

      </div>
    `).join("")
    : `
      <div class="empty-lists">
        <i class="bi bi-folder-plus"></i>
        <h5 class="mt-2">No lists created yet</h5>
        <p>Create your first list above.</p>
      </div>
    `;
}

/* DELETE LIST */

function requestDeleteList(id) {
  const dept = departmentData();
  if (!dept) return;

  const list = dept.lists.find(l => l.id === id);
  if (!list) return;

  const peopleCount = list.people.length;

  askConfirm(
    "Delete This List?",
    `Are you sure you want to delete "${list.name}"?`,
    [
      "WARNING: This action cannot be undone.",
      "",
      `List Name: ${list.name}`,
      `Total People: ${peopleCount}`,
      "",
      `The list and all ${peopleCount} people inside it will be permanently deleted.`,
      "",
      "Other lists and the Reference Directory will remain unchanged."
    ].join("\n"),
    () => {
      dept.lists = dept.lists.filter(l => l.id !== id);

      if (selectedListId === id) {
        selectedListId = null;
        editMode = false;

        $("listPage").classList.add("d-none");
        $("departmentScreen").classList.remove("d-none");
      }

      saveDatabase();
      renderDepartment();
    }
  );
}

/* INDIVIDUAL LIST PAGE */

function openList(id) {
  if (!departmentData()?.lists.some(l => l.id === id)) return;

  selectedListId = id;
  editMode = false;
  currentFilter = "all";

  $("personSearch").value = "";

  document.querySelectorAll(".filter-btn").forEach(b => {
    b.classList.toggle("active", b.textContent.trim() === "All");
  });

  $("departmentScreen").classList.add("d-none");
  $("listPage").classList.remove("d-none");

  renderListPage();
}

function renderListPage() {
  const list = currentList();
  if (!list) return;

  const people = list.people;

  $("selectedListTitle").textContent = list.name;

  $("selectedListInfo").textContent =
    `${people.length} people · Created ${new Date(list.createdAt).toLocaleDateString("it-IT")}`;

  $("listPeopleCount").textContent = people.length;

  $("listDoneCount").textContent =
    people.filter(p => p.status === "done").length;

  $("listPendingCount").textContent =
    people.filter(p => p.status !== "done").length;

  $("listReferenceCount").textContent =
    new Set(
      people
        .map(p => normalizeReferenceName(p.reference))
        .filter(Boolean)
    ).size;

  $("editStatus").classList.toggle("editing", editMode);

  $("editStatus").innerHTML = editMode
    ? '<i class="bi bi-pencil-fill"></i> Editing Enabled'
    : '<i class="bi bi-eye"></i> Only List';

  $("listEditButton").innerHTML = editMode
    ? '<i class="bi bi-lock-fill"></i> Finish Editing'
    : '<i class="bi bi-pencil-square"></i> List Edit';

  $("addPersonPanel").classList.toggle("d-none", !editMode);
  $("actionHeading").classList.toggle("d-none", !editMode);

  $("peopleTableBody")
    .closest("table")
    .classList.toggle("edit-mode", editMode);

  populateReferenceSelect();
  renderPeople();
}

/* EDIT MODE */

function requestListEdit() {
  if (editMode) {
    askConfirm(
      "Finish Editing?",
      "Do you want to close editing mode?",
      "The list will return to Only List mode.",
      () => {
        editMode = false;
        renderListPage();
      }
    );

    return;
  }

  askConfirm(
    "List Edit Confirmation",
    "Do you want to enable editing for this list?",
    "Press OK to enable editing. Press NO to keep the list in Only List mode.",
    () => {
      editMode = true;
      renderListPage();
    }
  );
}

/* SEARCH AND FILTER */

function setFilter(filter, button) {
  currentFilter = filter;

  document.querySelectorAll(".filter-btn").forEach(b => {
    b.classList.remove("active");
  });

  button.classList.add("active");

  renderPeople();
}

function shortGender(value) {
  const gender = String(value || "").trim().toLowerCase();

  if (gender === "m" || gender.startsWith("maschio")) return "M";
  if (gender === "f" || gender.startsWith("femmina")) return "F";

  return "";
}

/* PEOPLE TABLE */

function renderPeople() {
  const list = currentList();
  if (!list) return;

  const query = $("personSearch").value.trim().toLowerCase();

  let people = list.people.filter(p => {
    const text = [
      p.nome,
      p.cognome,
      p.luogo,
      p.data,
      formatDate(p.data),
      p.sesso,
      p.number,
      p.reference || "No Reference"
    ].join(" ").toLowerCase();

    return text.includes(query);
  });

  if (currentFilter === "done") {
    people = people.filter(p => p.status === "done");
  }

  if (currentFilter === "pending") {
    people = people.filter(p => p.status !== "done");
  }

  $("peopleCountLabel").textContent = `${people.length} people`;

  $("emptyListMessage").classList.toggle(
    "d-none",
    people.length !== 0
  );

  $("peopleTableBody").innerHTML = people.length
    ? people.map((p, i) => `
      <tr>
        <td>${i + 1}</td>
        <td title="${escapeHTML(p.nome)}">${escapeHTML(p.nome)}</td>
        <td title="${escapeHTML(p.cognome)}">${escapeHTML(p.cognome)}</td>
        <td title="${escapeHTML(p.luogo)}">${escapeHTML(p.luogo)}</td>
        <td>${escapeHTML(formatDate(p.data))}</td>
        <td>${shortGender(p.sesso)}</td>
        <td title="${escapeHTML(p.number)}">${escapeHTML(p.number)}</td>
        <td title="${escapeHTML(p.reference || "No Reference")}">${escapeHTML(p.reference || "No Reference")}</td>
        <td>
          <span
            class="status-dot ${p.status === "done" ? "status-done" : "status-pending"}"
            title="${p.status === "done" ? "Complete" : "Pending"}"
            aria-label="${p.status === "done" ? "Complete" : "Pending"}">
          </span>
        </td>

        ${editMode ? `
          <td>
            <div class="action-group">

              <button
                class="action-btn action-done"
                title="Complete / Undo"
                aria-label="Complete or undo"
                onclick="requestStatus('${escapeHTML(p.id)}')">
                <i class="bi ${p.status === "done" ? "bi-arrow-counterclockwise" : "bi-check-lg"}"></i>
              </button>

              <button
                class="action-btn action-edit"
                title="Edit"
                aria-label="Edit"
                onclick="requestEditPerson('${escapeHTML(p.id)}')">
                <i class="bi bi-pencil"></i>
              </button>

              <button
                class="action-btn action-delete"
                title="Delete"
                aria-label="Delete"
                onclick="requestDeletePerson('${escapeHTML(p.id)}')">
                <i class="bi bi-trash"></i>
              </button>

            </div>
          </td>
        ` : ""}
      </tr>
    `).join("")
    : `<tr><td colspan="${editMode ? 10 : 9}" class="empty-cell">No matching people found.</td></tr>`;
}

/* CONFIRMATION MODAL */

function askConfirm(
  title,
  message,
  details,
  onYes,
  returnToModal = null,
  onNo = null
) {
  const confirmElement = $("confirmModal");
  const confirmModal = bootstrap.Modal.getOrCreateInstance(confirmElement);

  pendingAction = typeof onYes === "function" ? onYes : null;
  confirmNoAction = typeof onNo === "function" ? onNo : null;

  $("confirmTitle").textContent = title;
  $("confirmMessage").textContent = message;
  $("confirmDetails").textContent = details || "";

  $("confirmDetails").classList.toggle("d-none", !details);

  const showConfirm = () => confirmModal.show();

  if (returnToModal) {
    const previousElement = $(returnToModal);
    const previousModal = bootstrap.Modal.getInstance(previousElement);

    if (previousElement.classList.contains("show") && previousModal) {
      previousElement.addEventListener(
        "hidden.bs.modal",
        showConfirm,
        { once: true }
      );

      previousModal.hide();
    } else {
      showConfirm();
    }
  } else {
    showConfirm();
  }

  $("confirmYes").onclick = () => {
    const action = pendingAction;

    pendingAction = null;
    confirmNoAction = null;

    confirmElement.addEventListener("hidden.bs.modal", () => {
      if (action) action();
    }, { once: true });

    confirmModal.hide();
  };

  $("confirmNo").onclick = () => {
    const noAction = confirmNoAction;

    pendingAction = null;
    confirmNoAction = null;

    confirmElement.addEventListener("hidden.bs.modal", () => {
      if (noAction) noAction();
    }, { once: true });

    confirmModal.hide();
  };
}

/* ADD PERSON */

function formObject(form) {
  return Object.fromEntries(new FormData(form).entries());
}

function populateReferenceSelect(selected = "") {
  const select = $("personReference");
  if (!select) return;

  select.innerHTML =
    '<option value="">No Reference</option>' +
    departmentData().references.map(r => `
      <option value="${escapeHTML(r.name)}">${escapeHTML(r.name)}</option>
    `).join("");

  select.value = selected || "";
}

function confirmAddPerson(event) {
  event.preventDefault();

  if (!editMode) return;

  const form = $("personForm");

  if (!form.reportValidity()) return;

  const data = formObject(form);
  data.reference = (data.reference || "").trim();

  const summary = [
    `Nome: ${data.nome}`,
    `Cognome: ${data.cognome}`,
    `Luogo di nascita: ${data.luogo}`,
    `Data di nascita: ${formatDate(data.data)}`,
    `Sesso: ${data.sesso}`,
    `Number: ${data.number}`,
    `Reference: ${data.reference || "No Reference"}`
  ].join("\n");

  askConfirm(
    "Confirm New Person",
    "Please check all details before saving.",
    summary,
    () => {
      currentList().people.push({
        ...data,
        id: uid(),
        status: "pending",
        createdAt: new Date().toISOString()
      });

      form.reset();

      saveDatabase();
      renderListPage();
      renderDepartment();
    }
  );
}

/* DONE / UNDO / DELETE PERSON */

function requestStatus(id) {
  const person = currentList().people.find(p => p.id === id);
  if (!person) return;

  const done = person.status !== "done";

  askConfirm(
    done ? "Mark as DONE?" : "Undo Completion?",
    done
      ? "Confirm that this certificate is completed."
      : "Move this record back to pending.",
    `${person.nome} ${person.cognome} · Number: ${person.number}`,
    () => {
      person.status = done ? "done" : "pending";

      saveDatabase();
      renderListPage();
      renderDepartment();
    }
  );
}

function requestDeletePerson(id) {
  const person = currentList().people.find(p => p.id === id);
  if (!person) return;

  askConfirm(
    "Delete This Person?",
    "This record will be permanently deleted from this list. Are you sure?",
    `${person.nome} ${person.cognome} · Number: ${person.number}`,
    () => {
      currentList().people =
        currentList().people.filter(p => p.id !== id);

      saveDatabase();
      renderListPage();
      renderDepartment();
    }
  );
}

/* EDIT PERSON */

const editFields = [
  ["nome", "Nome", "text"],
  ["cognome", "Cognome", "text"],
  ["luogo", "Luogo di nascita", "text"],
  ["data", "Data di nascita", "date"],
  ["sesso", "Sesso", "select"],
  ["number", "Number", "text"],
  ["reference", "Reference", "select"]
];

function requestEditPerson(id) {
  const person = currentList().people.find(p => p.id === id);
  if (!person) return;

  askConfirm(
    "Edit This Person?",
    "Do you want to open this record for editing?",
    `${person.nome} ${person.cognome}`,
    () => {
      editingPersonId = id;

      const referenceOptions = departmentData().references.map(r => `
        <option value="${escapeHTML(r.name)}">${escapeHTML(r.name)}</option>
      `).join("");

      const oldReference = person.reference || "";

      const referenceExists = departmentData().references.some(r =>
        normalizeReferenceName(r.name) === normalizeReferenceName(oldReference)
      );

      const keepOldReference = oldReference && !referenceExists
        ? `<option value="${escapeHTML(oldReference)}">${escapeHTML(oldReference)} (saved value)</option>`
        : "";

      $("editPersonFields").innerHTML = editFields.map(([key, label, type]) => {
        let control = "";

        if (type === "select" && key === "sesso") {
          control = `
            <select class="form-select form-select-lg" name="${key}" required>
              <option value="">Select</option>
              <option>Maschio</option>
              <option>Femmina</option>
            </select>
          `;
        } else if (type === "select" && key === "reference") {
          control = `
            <select class="form-select form-select-lg" name="${key}">
              <option value="">No Reference</option>
              ${keepOldReference}
              ${referenceOptions}
            </select>
          `;
        } else {
          control = `
            <input
              class="form-control form-control-lg"
              type="${type}"
              name="${key}"
              required>
          `;
        }

        return `
          <div class="col-md-6">
            <label class="form-label">
              ${label}${key === "reference" ? "" : " *"}
            </label>
            ${control}
          </div>
        `;
      }).join("");

      editFields.forEach(([key]) => {
        const input = $("editPersonForm").elements[key];
        if (input) input.value = person[key] || "";
      });

      bootstrap.Modal
        .getOrCreateInstance($("editPersonModal"))
        .show();
    }
  );
}

function confirmSaveEdit() {
  const form = $("editPersonForm");

  if (!form.reportValidity()) return;

  const data = formObject(form);
  data.reference = (data.reference || "").trim();

  const person = currentList().people.find(
    p => p.id === editingPersonId
  );

  if (!person) return;

  const summary = editFields.map(([key, label]) =>
    `${label}: ${
      key === "data"
        ? formatDate(data[key])
        : (data[key] || (key === "reference" ? "No Reference" : ""))
    }`
  ).join("\n");

  const reopenEditModal = () => {
    bootstrap.Modal
      .getOrCreateInstance($("editPersonModal"))
      .show();
  };

  askConfirm(
    "Save Edited Information?",
    "Please confirm the updated details.",
    summary,
    () => {
      Object.assign(person, data);

      saveDatabase();

      editingPersonId = null;

      bootstrap.Modal
        .getOrCreateInstance($("editPersonModal"))
        .hide();

      renderListPage();
      renderDepartment();
    },
    "editPersonModal",
    reopenEditModal
  );
}

/* REFERENCE MANAGER */

function openReferenceManager() {
  renderReferenceList();

  bootstrap.Modal
    .getOrCreateInstance($("referenceModal"))
    .show();
}

function addReference() {
  const input = $("newReferenceName");
  const name = input.value.trim();

  if (!name) {
    input.focus();
    return;
  }

  const refs = departmentData().references;

  if (refs.some(
    r => normalizeReferenceName(r.name) === normalizeReferenceName(name)
  )) {
    alert("This reference already exists.");
    return;
  }

  refs.push({
    id: uid(),
    name
  });

  input.value = "";

  saveDatabase();
  renderReferenceList();
  renderDepartment();

  if (selectedListId) {
    renderListPage();
  }
}

/* REFERENCE PEOPLE AND USAGE */

function getReferencePeople(referenceName) {
  const result = [];
  const targetName = normalizeReferenceName(referenceName);

  departmentData().lists.forEach(list => {
    list.people.forEach(person => {
      if (
        normalizeReferenceName(person.reference) === targetName
      ) {
        result.push({
          listId: list.id,
          listName: list.name,
          person
        });
      }
    });
  });

  return result;
}

function getReferenceUsage(referenceName) {
  const result = [];
  const targetName = normalizeReferenceName(referenceName);

  departmentData().lists.forEach(list => {
    const matching = list.people.filter(p =>
      normalizeReferenceName(p.reference) === targetName
    );

    if (matching.length) {
      result.push({
        listName: list.name,
        listId: list.id,
        count: matching.length,
        people: matching
      });
    }
  });

  return result;
}

/* RENDER REFERENCE DIRECTORY */

function renderReferenceList() {
  const refs = departmentData().references;

  $("referenceList").innerHTML = refs.length
    ? refs.map(r => {
      const people = getReferencePeople(r.name);
      const usage = getReferenceUsage(r.name);

      return `
        <div class="reference-row">
          <div>
            <button
              class="reference-name-button"
              onclick="showReferenceLists('${escapeHTML(r.id)}')">

              <i class="bi bi-bookmark-fill text-primary"></i>
              ${escapeHTML(r.name)}
            </button>

            <br>

            <small>
              ${people.length} people · Used in ${usage.length} lists
            </small>
          </div>

          <div class="reference-actions">
            <button
              class="btn btn-outline-primary btn-sm"
              onclick="showReferenceLists('${escapeHTML(r.id)}')">

              <i class="bi bi-people"></i>
              View People & Lists
            </button>

            <button
              class="btn btn-outline-danger btn-sm"
              onclick="deleteReference('${escapeHTML(r.id)}')">

              <i class="bi bi-trash"></i>
              Delete
            </button>
          </div>
        </div>
      `;
    }).join("")
    : '<p class="text-secondary text-center py-4">No references created yet.</p>';
}

/* REFERENCE DETAILS */

function showReferenceLists(referenceId) {
  const ref = departmentData().references.find(
    r => r.id === referenceId
  );

  if (!ref) return;

  const usage = getReferenceUsage(ref.name);
  const people = getReferencePeople(ref.name);

  $("referenceDetailsTitle").textContent = ref.name;

  $("referenceDetailsBody").innerHTML = `
    <div class="row g-3 mb-4">

      <div class="col-6">
        <div class="stat-card stat-blue">
          <span>Total People</span>
          <strong>${people.length}</strong>
        </div>
      </div>

      <div class="col-6">
        <div class="stat-card stat-purple">
          <span>Total Lists</span>
          <strong>${usage.length}</strong>
        </div>
      </div>

    </div>

    <h5 class="fw-bold mb-3">People Using This Reference</h5>

    ${usage.length ? usage.map(item => `
      <div class="reference-list-group">

        <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">

          <h6 class="mb-0">
            <i class="bi bi-folder2-open text-primary"></i>
            ${escapeHTML(item.listName)}
            <span class="badge text-bg-light">${item.count} people</span>
          </h6>

          <button
            class="btn btn-primary btn-sm"
            onclick="openListFromReference('${escapeHTML(item.listId)}')">
            Open List
          </button>

        </div>

        <div class="reference-person-list">

          ${item.people.map(person => `
            <div class="reference-person">

              <div>
                <strong>
                  ${escapeHTML(person.nome)}
                  ${escapeHTML(person.cognome)}
                </strong>

                <small>
                  Number: ${escapeHTML(person.number)}
                  · ${escapeHTML(shortGender(person.sesso))}
                  · ${person.status === "done" ? "DONE" : "PENDING"}
                </small>
              </div>

              <button
                class="btn btn-outline-primary btn-sm"
                onclick="openListFromReference('${escapeHTML(item.listId)}')">
                View List
              </button>

            </div>
          `).join("")}

        </div>
      </div>
    `).join("") : `
      <div class="empty-lists">
        No people are using this reference yet.
      </div>
    `}
  `;

  bootstrap.Modal
    .getOrCreateInstance($("referenceDetailsModal"))
    .show();
}

function openListFromReference(listId) {
  const detailsModal = bootstrap.Modal.getInstance(
    $("referenceDetailsModal")
  );

  const managerModal = bootstrap.Modal.getInstance(
    $("referenceModal")
  );

  if (detailsModal) detailsModal.hide();
  if (managerModal) managerModal.hide();

  setTimeout(() => {
    openList(listId);
  }, 350);
}

/* DELETE REFERENCE */

function deleteReference(id) {
  const dept = departmentData();
  if (!dept) return;

  const ref = dept.references.find(r => r.id === id);
  if (!ref) return;

  const used = getReferenceUsage(ref.name);
  const count = used.reduce((sum, item) => sum + item.count, 0);

  const details = count
    ? [
        `${count} people in ${used.length} lists currently use "${ref.name}".`,
        "",
        "If you continue:",
        "1. The Reference Directory entry will be deleted.",
        "2. The matching Reference field will be cleared from all those people.",
        "3. Other person information and all lists will remain unchanged.",
        "",
        "This action cannot be undone."
      ].join("\n")
    : [
        `"${ref.name}" is not currently used by any person.`,
        "",
        "Only the Reference Directory entry will be deleted."
      ].join("\n");

  const reopenManager = () => {
    renderReferenceList();

    bootstrap.Modal
      .getOrCreateInstance($("referenceModal"))
      .show();
  };

  askConfirm(
    "Delete Reference?",
    `Are you sure you want to delete "${ref.name}" from Reference Manager?`,
    details,
    () => {
      const targetName = normalizeReferenceName(ref.name);

      // Remove the reference from the directory.
      dept.references = dept.references.filter(
        r => r.id !== id
      );

      // Clear this reference from every person in every list
      // belonging to the currently selected department.
      dept.lists.forEach(list => {
        list.people.forEach(person => {
          if (
            normalizeReferenceName(person.reference) === targetName
          ) {
            person.reference = "";
          }
        });
      });

      saveDatabase();

      renderDepartment();

      if (selectedListId) {
        renderListPage();
      }

      reopenManager();
    },
    "referenceModal",
    reopenManager
  );
}

/* GLOBAL SEARCH */

function renderGlobalSearch() {
  if (!currentDepartment) return;

  const q = $("globalSearch").value.trim().toLowerCase();
  const box = $("globalSearchResults");

  if (!q) {
    box.innerHTML = "";
    return;
  }

  const matches = [];

  departmentData().lists.forEach(list => {
    list.people.forEach(person => {
      const text = [
        person.nome,
        person.cognome,
        person.number,
        person.reference || "No Reference",
        person.luogo,
        person.data,
        formatDate(person.data),
        person.sesso
      ].join(" ").toLowerCase();

      if (text.includes(q)) {
        matches.push({ list, person });
      }
    });
  });

  box.innerHTML = matches.length
    ? matches.slice(0, 100).map(x => `
      <div class="global-result">

        <div>
          <strong>
            ${escapeHTML(x.person.nome)}
            ${escapeHTML(x.person.cognome)}
          </strong>

          <small>
            ${escapeHTML(x.list.name)}
            · Number: ${escapeHTML(x.person.number)}
            · Reference: ${escapeHTML(x.person.reference || "No Reference")}
          </small>
        </div>

        <button
          class="btn btn-outline-primary btn-sm"
          onclick="openList('${escapeHTML(x.list.id)}')">
          Open List
        </button>

      </div>
    `).join("")
    : '<p class="text-secondary small">No matching records found.</p>';
}

/* CSV EXPORT */

function csvCell(value) {
  return '"' + String(value ?? "").replace(/"/g, '""') + '"';
}

function downloadCSVRows(rows, filename) {
  const csv = rows
    .map(row => row.map(csvCell).join(","))
    .join("\r\n");

  downloadFile(
    "\uFEFF" + csv,
    filename,
    "text/csv;charset=utf-8"
  );
}

function exportCSV() {
  const list = currentList();

  if (!list) {
    alert("Select a list first.");
    return;
  }

  if (!list.people.length) {
    alert("There are no people to export.");
    return;
  }

  const rows = [
    [
      "Serial Number",
      "Nome",
      "Cognome",
      "Luogo di nascita",
      "Data di nascita",
      "Sesso",
      "Number",
      "Reference",
      "Status"
    ],

    ...list.people.map((p, index) => [
      index + 1,
      p.nome,
      p.cognome,
      p.luogo,
      formatDate(p.data),
      shortGender(p.sesso),
      p.number,
      p.reference || "No Reference",
      p.status === "done" ? "Complete" : "Pending"
    ])
  ];

  downloadCSVRows(
    rows,
    `${safeFileName(list.name)}.csv`
  );
}

/* BACKUP AND RESTORE */

function downloadBackup() {
  downloadFile(
    JSON.stringify(database, null, 2),
    `certificate-backup-${currentDepartment || "all"}.json`,
    "application/json"
  );
}

function downloadFile(content, name, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");

  a.href = url;
  a.download = name;

  document.body.appendChild(a);

  a.click();
  a.remove();

  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function restoreBackup(event) {
  const file = event.target.files[0];
  if (!file) return;

  const reader = new FileReader();

  reader.onload = () => {
    try {
      const backup = JSON.parse(reader.result);

      if (!backup.cpia?.lists || !backup.unida?.lists) {
        throw new Error("Invalid backup");
      }

      const restored = normalizeData(backup);

      askConfirm(
        "Restore Backup?",
        "This will replace all current CPIA and UNIDA data.",
        "Make sure you have downloaded a backup of your current data.",
        () => {
          database = restored;

          saveDatabase();

          selectedListId = null;
          editMode = false;

          $("listPage").classList.add("d-none");
          $("departmentScreen").classList.remove("d-none");

          renderDepartment();
        }
      );

    } catch (e) {
      alert("Invalid backup file.");
      console.error(e);
    }

    event.target.value = "";
  };

  reader.onerror = () => {
    alert("Could not read the selected backup file.");
    event.target.value = "";
  };

  reader.readAsText(file);
}

/* INITIAL LOAD */

renderDepartment();
