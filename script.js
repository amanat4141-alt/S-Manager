
const STORAGE_KEY = "certificate_manager_desktop_v7";

// এগুলো loadDatabase() চালানোর আগেই তৈরি থাকতে হবে।
const DEPARTMENTS = ["cpia", "unida", "course"];

const $ = id => document.getElementById(id);

const uid = () =>
  Date.now().toString(36) +
  Math.random().toString(36).slice(2, 8);

// এখন database লোড হবে।

/* DATABASE LOAD */

function loadDatabase() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);

    if (saved) {
      return normalizeData(JSON.parse(saved));
    }

    return normalizeData({});
  } catch (error) {
    console.error("Database load error:", error);

    return normalizeData({});
  }
}

/* DATABASE SAVE */

function saveDatabase() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(database)
    );

    if (typeof window.cloudSaveHandler === "function") {
      window.cloudSaveHandler(database);
    }
  } catch (error) {
    console.error("Database save error:", error);
    alert("Could not save data. Please check your device storage.");
  }
}





let database = loadDatabase();

let currentDepartment = null;
let selectedListId = null;
let currentFilter = "all";
let editMode = false;
let editingPersonId = null;
let pendingAction = null;
let confirmNoAction = null;

const departmentData = () =>
  currentDepartment ? database[currentDepartment] : null;

const currentList = () =>
  departmentData()?.lists.find(l => l.id === selectedListId);

const STATUS_ORDER = ["joma", "pending", "done"];


function normalizeStatus(status) {
  const value = String(status || "").toLowerCase();
  if (value === "joma") return "joma";
  if (value === "done" || value === "complete" || value === "completed") return "done";
  return "pending";
}

function nextStatus(status) {
  const index = STATUS_ORDER.indexOf(normalizeStatus(status));
  return STATUS_ORDER[(index + 1) % STATUS_ORDER.length];
}

function statusLabel(status) {
  const value = normalizeStatus(status);
  if (value === "joma") return "Joma";
  if (value === "done") return "Complete";
  return "Pending";
}

function statusClass(status) {
  const value = normalizeStatus(status);
  if (value === "joma") return "status-joma";
  if (value === "done") return "status-done";
  return "status-pending";
}

/* DATA NORMALIZATION */

function normalizeData(data) {
  const result = {
    ...(data && typeof data === "object" ? data : {}),
    cpia: {},
    unida: {},
    course: {}
  };

  DEPARTMENTS.forEach(type => {
    const source = data?.[type] && typeof data[type] === "object"
      ? data[type]
      : {};

    result[type] = {
      ...source,
      lists: (
        Array.isArray(source.lists) ? source.lists : []
      ).map(list => ({
        ...list,
        id: list.id || uid(),
        name: list.name || "Unnamed List",
        createdAt: list.createdAt || new Date().toISOString(),
        people: (
          Array.isArray(list.people) ? list.people : []
        ).map(p => ({
          ...p,
          id: p.id || uid(),
          nome: p.nome || "",
          cognome: p.cognome || "",
          luogo: p.luogo || "",
          data: p.data || "",
          sesso: p.sesso || "",
          number: p.number || "",
          reference: p.reference || "",
          status: normalizeStatus(p.status),

          // COURSE-এর তথ্যও অক্ষত থাকবে
          scadenza: p.scadenza || p.expiryDate || "",
          expiryDate: p.expiryDate || p.scadenza || "",
          coursePaid:
  p.coursePaid === true ||
  p.coursePaid === "true" ||
  p.coursePaid === 1 ||
  p.coursePaid === "1",
          paymentHistory: Array.isArray(p.paymentHistory)
            ? p.paymentHistory
            : []
        }))
      })),

      references: (
        Array.isArray(source.references) ? source.references : []
      ).map(r =>
        typeof r === "string"
          ? { id: uid(), name: r.trim() }
          : {
              ...r,
              id: r.id || uid(),
              name: String(r.name || "").trim()
            }
      ).filter(r => r.name)
    };

    // COURSE-এর মাসিক ফি
    if (type === "course") {
      const fee = Number(source.monthlyFee);
      result.course.monthlyFee =
        Number.isFinite(fee) && fee > 0 ? fee : 70;
    }
  });

  return result;
}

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
  return String(name || "certificate").replace(/[\\/:*?"<>|]/g, "_").trim();
}

/* DATE HELPERS */

function parseBirthDate(value) {
  if (!value) return null;

  const input = String(value).trim();

  let day;
  let month;
  let year;

  if (/^\d{2}\/\d{2}\/\d{4}$/.test(input)) {
    [day, month, year] = input.split("/").map(Number);
  } else if (/^\d{4}-\d{2}-\d{2}$/.test(input)) {
    [year, month, day] = input.split("-").map(Number);
  } else {
    return null;
  }

  if (year < 1000 || year > 9999) return null;

  const date = new Date(Date.UTC(year, month - 1, day));

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function formatDate(value) {
  if (!value) return "";

  const isoDate = parseBirthDate(value);
  if (!isoDate) return String(value);

  const [year, month, day] = isoDate.split("-");
  return `${day}/${month}/${year}`;
}

/* AUTOMATIC DATE FORMATTING */

document.addEventListener("input", function (event) {
  const input = event.target;

  if (!(input instanceof HTMLInputElement)) return;
  if (input.name !== "data") return;

  const oldValue = input.value;
  const oldCursor = input.selectionStart ?? oldValue.length;

  const digitsBeforeCursor = oldValue
    .slice(0, oldCursor)
    .replace(/\D/g, "").length;

  let digits = oldValue.replace(/\D/g, "").slice(0, 8);

  if (digits.length >= 2) {
    const day = Number(digits.slice(0, 2));
    if (day > 31) digits = "31" + digits.slice(2);
  }

  if (digits.length >= 4) {
    const month = Number(digits.slice(2, 4));
    if (month > 12) {
      digits = digits.slice(0, 2) + "12" + digits.slice(4);
    }
  }

  const day = digits.slice(0, 2);
  const month = digits.slice(2, 4);
  const year = digits.slice(4, 8);

  let formatted = day;

  if (digits.length >= 2) formatted += "/";
  if (digits.length > 2) formatted += month;
  if (digits.length >= 4) formatted += "/";
  if (digits.length > 4) formatted += year;

  input.value = formatted;

  let newCursor = Math.min(digitsBeforeCursor, digits.length);

  if (digitsBeforeCursor >= 2) newCursor++;
  if (digitsBeforeCursor >= 4) newCursor++;

  newCursor = Math.min(newCursor, formatted.length);
  input.setSelectionRange(newCursor, newCursor);
});

function normalizeReferenceName(value) {
  return String(value || "").trim().toLowerCase();
}

function fullPersonName(person) {
  return `${person.cognome || ""} ${person.nome || ""}`.trim();
}

/* PAGE NAVIGATION */

function getDepartmentTitle(type) {
  if (type === "cpia") return "CPIA Certificate";
  if (type === "unida") return "UNIDA Certificate";
  if (type === "course") return "COURSE";
  return "Certificate";
}

function getDepartmentIcon(type) {
  if (type === "cpia") return '<i class="bi bi-patch-check-fill"></i>';
  if (type === "unida") return '<i class="bi bi-mortarboard-fill"></i>';
  if (type === "course") return '<i class="bi bi-journal-bookmark-fill"></i>';
  return '<i class="bi bi-award-fill"></i>';
}

function openDepartment(type) {
  if (!DEPARTMENTS.includes(type)) return;

  currentDepartment = type;
  selectedListId = null;
  editMode = false;
  currentFilter = "all";

  $("homeScreen").classList.add("d-none");
  $("listPage").classList.add("d-none");
  $("departmentScreen").classList.remove("d-none");
  $("departmentScreen").classList.add("department-active");

  window.scrollTo({ top: 0, behavior: "instant" });

  $("departmentTitle").textContent = getDepartmentTitle(type);
  $("sectionIcon").innerHTML = getDepartmentIcon(type);

  $("globalSearch").value = "";
  $("globalSearchResults").innerHTML = "";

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
  if (!d) return;

  const people = d.lists.flatMap(l => l.people);

  $("statLists").textContent = d.lists.length;
  $("statPeople").textContent = people.length;
  $("statDone").textContent = people.filter(p => normalizeStatus(p.status) === "done").length;
  $("statRefs").textContent = d.references.length;
}

function createList() {
  const name = $("newListName").value.trim();

  if (!name) {
    $("newListName").focus();
    return;
  }

  if (departmentData().lists.some(l => l.name.toLowerCase() === name.toLowerCase())) {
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

/* RENDER LISTS */

function renderLists() {
  const lists = departmentData().lists;

  $("listCount").textContent = `${lists.length} Lists`;

  $("listsContainer").innerHTML = lists.length
    ? lists.map(list => `
      <div class="list-card">
        <button type="button" class="list-card-open"
          onclick="openList('${escapeHTML(list.id)}')"
          aria-label="Open ${escapeHTML(list.name)}">
          <span class="list-card-icon"><i class="bi bi-folder2-open"></i></span>
          <span class="list-card-text">
            <strong>${escapeHTML(list.name)}</strong>
            <small>${list.people.length} people · ${list.people.filter(p => normalizeStatus(p.status) === "done").length} completed</small>
          </span>
          <i class="bi bi-chevron-right"></i>
        </button>
        <button type="button" class="list-delete-btn"
          title="Delete List" aria-label="Delete ${escapeHTML(list.name)}"
          onclick="requestDeleteList('${escapeHTML(list.id)}')">
          <i class="bi bi-trash3-fill"></i>
        </button>
      </div>
    `).join("")
    : `<div class="empty-lists"><i class="bi bi-folder-plus"></i><h5 class="mt-2">No lists created yet</h5><p>Create your first list above.</p></div>`;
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

function openList(id, searchQuery = "") {
  if (!departmentData()?.lists.some(l => l.id === id)) return;

  selectedListId = id;
  editMode = false;
  currentFilter = "all";

  $("personSearch").value = String(searchQuery || "").trim();

  document.querySelectorAll("#filterButtons .filter-btn").forEach(b => {
    b.classList.toggle("active", b.dataset.filter === "all");
  });

  $("departmentScreen").classList.add("d-none");
  $("listPage").classList.remove("d-none");

  renderListPage();
}

/* OPEN EXACT PERSON FROM GLOBAL SEARCH */

function openListFromGlobalSearch(id, personId) {
  const list = departmentData()?.lists.find(l => l.id === id);
  if (!list) return;

  const person = list.people.find(p => p.id === personId);
  if (!person) return;

  openList(id, fullPersonName(person));
}

function renderListPage() {
  const list = currentList();
  if (!list) return;

  const people = list.people;

  $("selectedListTitle").textContent = list.name;
  $("selectedListInfo").textContent =
    `${people.length} people · Created ${new Date(list.createdAt).toLocaleDateString("it-IT")}`;

  $("listPeopleCount").textContent = people.length;
  $("listDoneCount").textContent = people.filter(p => normalizeStatus(p.status) === "done").length;
  $("listPendingCount").textContent = people.filter(p => normalizeStatus(p.status) === "pending").length;

  $("listReferenceCount").textContent = new Set(
    people.map(p => normalizeReferenceName(p.reference)).filter(Boolean)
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
  $("peopleTableBody").closest("table").classList.toggle("edit-mode", editMode);

  populateReferenceSelect();
  renderPeople();
}

/* RENAME LIST */

function requestRenameList() {
  const list = currentList();
  if (!list) return;

  const newName = prompt("Enter the new list name:", list.name);
  if (newName === null) return;

  const trimmedName = newName.trim();

  if (!trimmedName) {
    alert("List name cannot be empty.");
    return;
  }

  const duplicate = departmentData().lists.some(item =>
    item.id !== list.id &&
    item.name.trim().toLowerCase() === trimmedName.toLowerCase()
  );

  if (duplicate) {
    alert("A list with this name already exists.");
    return;
  }

  if (trimmedName === list.name) return;

  askConfirm(
    "Rename List?",
    `Change "${list.name}" to "${trimmedName}"?`,
    "Only the list name will change. All people and records inside this list will remain unchanged.",
    () => {
      list.name = trimmedName;
      saveDatabase();
      renderListPage();
      renderDepartment();
    }
  );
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

  document.querySelectorAll("#filterButtons .filter-btn").forEach(b => {
    b.classList.toggle("active", b === button);
  });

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
      p.cognome,
      p.nome,
      p.luogo,
      p.data,
      formatDate(p.data),
      p.sesso,
      p.number,
      p.reference || "No Reference",
      statusLabel(p.status)
    ].join(" ").toLowerCase();

    return text.includes(query);
  });

  if (currentFilter !== "all") {
    people = people.filter(p => normalizeStatus(p.status) === currentFilter);
  }

  $("peopleCountLabel").textContent = `${people.length} people`;
  $("emptyListMessage").classList.toggle("d-none", people.length !== 0);

  $("peopleTableBody").innerHTML = people.length
    ? people.map((p, i) => {
      const status = normalizeStatus(p.status);
      const label = statusLabel(status);
      const cssClass = statusClass(status);

      return `
      <tr>
        <td>${i + 1}</td>
        <td title="${escapeHTML(p.cognome)}">${escapeHTML(p.cognome)}</td>
        <td title="${escapeHTML(p.nome)}">${escapeHTML(p.nome)}</td>
        <td title="${escapeHTML(p.luogo)}">${escapeHTML(p.luogo)}</td>
        <td>${escapeHTML(formatDate(p.data))}</td>
        <td>${shortGender(p.sesso)}</td>
        <td title="${escapeHTML(p.number)}">${escapeHTML(p.number)}</td>
        <td title="${escapeHTML(p.reference || "No Reference")}">${escapeHTML(p.reference || "No Reference")}</td>
        <td><span class="status-dot ${cssClass}" title="${label}" aria-label="${label}"></span></td>
        ${editMode ? `
          <td>
            <div class="action-group">
              <button class="action-btn action-done" title="Change Status" onclick="requestStatus('${escapeHTML(p.id)}')"><i class="bi bi-arrow-repeat"></i></button>
              <button class="action-btn action-edit" title="Edit" onclick="requestEditPerson('${escapeHTML(p.id)}')"><i class="bi bi-pencil"></i></button>
              <button class="action-btn action-delete" title="Delete" onclick="requestDeletePerson('${escapeHTML(p.id)}')"><i class="bi bi-trash"></i></button>
            </div>
          </td>
        ` : ""}
      </tr>`;
    }).join("")
    : `<tr><td colspan="${editMode ? 10 : 9}" class="empty-cell">No matching people found.</td></tr>`;
}

/* CONFIRMATION MODAL */

function askConfirm(title, message, details, onYes, returnToModal = null, onNo = null) {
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
      previousElement.addEventListener("hidden.bs.modal", showConfirm, { once: true });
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
    departmentData().references.map(r =>
      `<option value="${escapeHTML(r.name)}">${escapeHTML(r.name)}</option>`
    ).join("");

  select.value = selected || "";
}

function confirmAddPerson(event) {
  event.preventDefault();
  if (!editMode) return;

  const form = $("personForm");
  if (!form.reportValidity()) return;

  const data = formObject(form);
  const normalizedDate = parseBirthDate(data.data);

  if (!normalizedDate) {
    alert("Please enter a valid date in DD/MM/YYYY format.");
    form.elements.data.focus();
    return;
  }

  data.data = normalizedDate;
  data.reference = (data.reference || "").trim();

  const summary = [
    `Cognome: ${data.cognome}`,
    `Nome: ${data.nome}`,
    `Luogo di nascita: ${data.luogo}`,
    `Data di nascita: ${formatDate(data.data)}`,
    `Sesso: ${data.sesso}`,
    `Number: ${data.number}`,
    `Reference: ${data.reference || "No Reference"}`,
    "Status: Joma"
  ].join("\n");

  askConfirm(
    "Confirm New Person",
    "Please check all details before saving.",
    summary,
    () => {
      currentList().people.push({
        ...data,
        id: uid(),
        status: "joma",
        createdAt: new Date().toISOString()
      });

      form.reset();
      saveDatabase();
      renderListPage();
      renderDepartment();
    }
  );
}

/* CHANGE STATUS */

function requestStatus(id) {
  const person = currentList().people.find(p => p.id === id);
  if (!person) return;

  const oldStatus = normalizeStatus(person.status);
  const newStatus = nextStatus(oldStatus);

  askConfirm(
    `Change Status to ${statusLabel(newStatus)}?`,
    `The status of this person will change from ${statusLabel(oldStatus)} to ${statusLabel(newStatus)}.`,
    `${fullPersonName(person)} · Number: ${person.number}`,
    () => {
      person.status = newStatus;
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
    `${fullPersonName(person)} · Number: ${person.number}`,
    () => {
      currentList().people = currentList().people.filter(p => p.id !== id);
      saveDatabase();
      renderListPage();
      renderDepartment();
    }
  );
}

/* EDIT PERSON */

const editFields = [
  ["cognome", "Cognome", "text"],
  ["nome", "Nome", "text"],
  ["luogo", "Luogo di nascita", "text"],
  ["data", "Data di nascita", "text"],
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
    fullPersonName(person),
    () => {
      editingPersonId = id;

      const referenceOptions = departmentData().references.map(r =>
        `<option value="${escapeHTML(r.name)}">${escapeHTML(r.name)}</option>`
      ).join("");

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
            </select>`;
        } else if (type === "select" && key === "reference") {
          control = `
            <select class="form-select form-select-lg" name="${key}">
              <option value="">No Reference</option>
              ${keepOldReference}
              ${referenceOptions}
            </select>`;
        } else if (key === "data") {
          control = `
            <input
              class="form-control form-control-lg"
              type="text"
              name="${key}"
              placeholder="DD/MM/YYYY"
              inputmode="numeric"
              maxlength="10"
              pattern="(0[1-9]|[12][0-9]|3[01])/(0[1-9]|1[0-2])/[0-9]{4}"
              title="Enter date in DD/MM/YYYY format, e.g. 15/03/1995"
              required
            >`;
        } else {
          control = `<input class="form-control form-control-lg" type="${type}" name="${key}" required>`;
        }

        return `<div class="col-md-6"><label class="form-label">${label}${key === "reference" ? "" : " *"}</label>${control}</div>`;
      }).join("");

      editFields.forEach(([key]) => {
        const input = $("editPersonForm").elements[key];

        if (input) {
          input.value = key === "data"
            ? formatDate(person[key])
            : (person[key] || "");
        }
      });

      bootstrap.Modal.getOrCreateInstance($("editPersonModal")).show();
    }
  );
}

function confirmSaveEdit() {
  const form = $("editPersonForm");
  if (!form.reportValidity()) return;

  const data = formObject(form);
  const normalizedDate = parseBirthDate(data.data);

  if (!normalizedDate) {
    alert("Please enter a valid date in DD/MM/YYYY format.");
    form.elements.data.focus();
    return;
  }

  data.data = normalizedDate;
  data.reference = (data.reference || "").trim();

  const person = currentList().people.find(p => p.id === editingPersonId);
  if (!person) return;

  const summary = editFields.map(([key, label]) =>
    `${label}: ${key === "data" ? formatDate(data[key]) : (data[key] || (key === "reference" ? "No Reference" : ""))}`
  ).join("\n");

  const reopenEditModal = () => {
    bootstrap.Modal.getOrCreateInstance($("editPersonModal")).show();
  };

  askConfirm(
    "Save Edited Information?",
    "Please confirm the updated details.",
    summary,
    () => {
      Object.assign(person, data);
      saveDatabase();
      editingPersonId = null;
      bootstrap.Modal.getOrCreateInstance($("editPersonModal")).hide();
      renderListPage();
      renderDepartment();
    },
    "editPersonModal",
    reopenEditModal
  );
}

/* REFERENCE MANAGER */

function openReferenceManager() {
  $("referenceSearch").value = "";
  renderReferenceList();
  bootstrap.Modal.getOrCreateInstance($("referenceModal")).show();
}

function addReference() {
  const input = $("newReferenceName");
  const name = input.value.trim();

  if (!name) {
    input.focus();
    return;
  }

  const refs = departmentData().references;

  if (refs.some(r =>
    normalizeReferenceName(r.name) === normalizeReferenceName(name)
  )) {
    alert("This reference already exists.");
    return;
  }

  refs.push({ id: uid(), name });

  input.value = "";
  saveDatabase();
  renderReferenceList();
  renderDepartment();

  if (selectedListId) renderListPage();
}

/* REFERENCE PEOPLE AND USAGE */

function getReferencePeople(referenceName) {
  const result = [];
  const targetName = normalizeReferenceName(referenceName);

  departmentData().lists.forEach(list => {
    list.people.forEach(person => {
      if (normalizeReferenceName(person.reference) === targetName) {
        result.push({ listId: list.id, listName: list.name, person });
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

/* RENDER REFERENCE DIRECTORY WITH SEARCH */

function renderReferenceList() {
  const refs = departmentData().references;
  const searchInput = $("referenceSearch");
  const query = searchInput ? searchInput.value.trim().toLowerCase() : "";

  const filteredRefs = refs.filter(r =>
    r.name.toLowerCase().includes(query)
  );

  $("referenceList").innerHTML = filteredRefs.length
    ? filteredRefs.map(r => {
      const people = getReferencePeople(r.name);
      const usage = getReferenceUsage(r.name);

      return `
        <div class="reference-row">
          <div>
            <button class="reference-name-button" onclick="showReferenceLists('${escapeHTML(r.id)}')">
              <i class="bi bi-bookmark-fill text-primary"></i> ${escapeHTML(r.name)}
            </button>
            <br>
            <small>${people.length} people · Used in ${usage.length} lists</small>
          </div>
          <div class="reference-actions">
            <button class="btn btn-outline-primary btn-sm" onclick="showReferenceLists('${escapeHTML(r.id)}')">
              <i class="bi bi-people"></i> View People &amp; Lists
            </button>
            <button class="btn btn-outline-danger btn-sm" onclick="deleteReference('${escapeHTML(r.id)}')">
              <i class="bi bi-trash"></i> Delete
            </button>
          </div>
        </div>`;
    }).join("")
    : `<p class="text-secondary text-center py-4">${
        query ? "No matching references found." : "No references created yet."
      }</p>`;
}

/* REFERENCE DETAILS */

function showReferenceLists(referenceId) {
  const ref = departmentData().references.find(r => r.id === referenceId);
  if (!ref) return;

  const usage = getReferenceUsage(ref.name);
  const people = getReferencePeople(ref.name);

  $("referenceDetailsTitle").textContent = ref.name;

  $("referenceDetailsBody").innerHTML = `
    <div class="row g-3 mb-4">
      <div class="col-6"><div class="stat-card stat-blue"><span>Total People</span><strong>${people.length}</strong></div></div>
      <div class="col-6"><div class="stat-card stat-purple"><span>Total Lists</span><strong>${usage.length}</strong></div></div>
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
          <button class="btn btn-primary btn-sm" onclick="openListFromReference('${escapeHTML(item.listId)}')">Open List</button>
        </div>
        <div class="reference-person-list">
          ${item.people.map(person => `
            <div class="reference-person">
              <div>
                <strong>${escapeHTML(fullPersonName(person))}</strong>
                <small>
                  Number: ${escapeHTML(person.number)} ·
                  ${escapeHTML(shortGender(person.sesso))} ·
                  ${statusLabel(person.status)}
                </small>
              </div>
              <button class="btn btn-outline-primary btn-sm" onclick="openListFromReference('${escapeHTML(item.listId)}')">View List</button>
            </div>
          `).join("")}
        </div>
      </div>
    `).join("") : '<div class="empty-lists">No people are using this reference yet.</div>'}
  `;

  bootstrap.Modal.getOrCreateInstance($("referenceDetailsModal")).show();
}

function openListFromReference(listId) {
  const detailsModal = bootstrap.Modal.getInstance($("referenceDetailsModal"));
  const managerModal = bootstrap.Modal.getInstance($("referenceModal"));

  if (detailsModal) detailsModal.hide();
  if (managerModal) managerModal.hide();

  setTimeout(() => openList(listId), 350);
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
    bootstrap.Modal.getOrCreateInstance($("referenceModal")).show();
  };

  askConfirm(
    "Delete Reference?",
    `Are you sure you want to delete "${ref.name}" from Reference Manager?`,
    details,
    () => {
      const targetName = normalizeReferenceName(ref.name);

      dept.references = dept.references.filter(r => r.id !== id);

      dept.lists.forEach(list => {
        list.people.forEach(person => {
          if (normalizeReferenceName(person.reference) === targetName) {
            person.reference = "";
          }
        });
      });

      saveDatabase();
      renderDepartment();

      if (selectedListId) renderListPage();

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
        person.cognome,
        person.nome,
        person.number,
        person.reference || "No Reference",
        person.luogo,
        person.data,
        formatDate(person.data),
        person.sesso,
        statusLabel(person.status)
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
          <div class="global-result-name-row">
            <strong>${escapeHTML(fullPersonName(x.person))}</strong>

            <span class="global-result-list-badge">
              <i class="bi bi-folder-fill"></i>
              ${escapeHTML(x.list.name)}
            </span>
          </div>

          <small>
            Number: ${escapeHTML(x.person.number)} ·
            Reference: ${escapeHTML(x.person.reference || "No Reference")} ·
            ${statusLabel(x.person.status)}
          </small>
        </div>

        <button class="btn btn-outline-primary btn-sm"
          onclick="openListFromGlobalSearch('${escapeHTML(x.list.id)}', '${escapeHTML(x.person.id)}')">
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
  const csv = rows.map(row => row.map(csvCell).join(",")).join("\r\n");
  downloadFile("\uFEFF" + csv, filename, "text/csv;charset=utf-8");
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
    ["Serial Number", "Cognome", "Nome", "Luogo di nascita", "Data di nascita", "Sesso", "Number", "Reference", "Status"],
    ...list.people.map((p, index) => [
      index + 1,
      p.cognome,
      p.nome,
      p.luogo,
      formatDate(p.data),
      shortGender(p.sesso),
      p.number,
      p.reference || "No Reference",
      statusLabel(p.status)
    ])
  ];

  downloadCSVRows(rows, `${safeFileName(list.name)}.csv`);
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
        "This will replace all current CPIA, UNIDA and COURSE data.",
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

/* FIREBASE DATABASE BRIDGE */

window.getAppDatabase = function () {
  return database;
};

window.replaceAppDatabase = function (data) {
  database = normalizeData(data);

  localStorage.setItem(STORAGE_KEY, JSON.stringify(database));

  renderDepartment();

  if (selectedListId) {
    if (currentList()) {
      renderListPage();
    } else {
      backToLists();
    }
  }
};

window.setCloudSaveHandler = function (handler) {
  window.cloudSaveHandler = handler;
};
