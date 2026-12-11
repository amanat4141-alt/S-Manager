
/* =========================================================
   COURSE MANAGER
   Separate COURSE app
   CPIA / UNIDA data is preserved.
========================================================= */

const STORAGE_KEY = "certificate_manager_desktop_v7";
const $ = id => document.getElementById(id);

const uid = () =>
  Date.now().toString(36) +
  Math.random().toString(36).slice(2, 9);

const todayString = () => {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

const escapeHTML = value =>
  String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);

function parseDate(value) {
  if (!value) return null;
  const parts = String(value).split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  const date = new Date(parts[0], parts[1] - 1, parts[2]);
  date.setHours(0, 0, 0, 0);
  return date;
}

function dayDifference(dateValue) {
  const expiry = parseDate(dateValue);
  const today = parseDate(todayString());
  if (!expiry || !today) return null;
  return Math.round((expiry - today) / 86400000);
}

function formatDate(value) {
  if (!value) return "—";
  const date = parseDate(value);
  if (!date) return value;
  return date.toLocaleDateString("it-IT");
}

/* =========================================================
   DATABASE
========================================================= */

function normalizeCourse(course) {
  const result = {
    ...(course && typeof course === "object" ? course : {})
  };

  result.monthlyFee =
    Number(result.monthlyFee) >= 0
      ? Number(result.monthlyFee)
      : 70;

  if (!Array.isArray(result.lists)) {
    result.lists = [];
  }

  result.lists = result.lists.map(list => ({
    ...list,
    id: list.id || uid(),
    name: list.name || "Studenti COURSE",
    people: Array.isArray(list.people)
      ? list.people.map(person => ({
          ...person,
          id: person.id || uid(),
          nome: person.nome || "",
          cognome: person.cognome || "",
          scadenza: person.scadenza || person.expiryDate || "",
          coursePaid: person.coursePaid === true ||
            person.coursePaid === "true",
          paymentHistory: Array.isArray(person.paymentHistory)
            ? person.paymentHistory
            : []
        }))
      : []
  }));

  if (!result.lists.length) {
    result.lists.push({
      id: uid(),
      name: "Studenti COURSE",
      people: []
    });
  }

  if (!Array.isArray(result.references)) {
    result.references = [];
  }

  return result;
}

function loadDatabase() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);

    if (saved) {
      const parsed = JSON.parse(saved);

      if (parsed && typeof parsed === "object") {
        return {
          ...parsed,
          course: normalizeCourse(parsed.course)
        };
      }
    }
  } catch (error) {
    console.error("Database loading error:", error);
  }

  console.warn(
    "Existing database was not found. Make sure CPIA/UNIDA data is already stored before using COURSE."
  );

  return {
    course: normalizeCourse({})
  };
}

let database = loadDatabase();
let activeFilter = "all";
let editingStudentId = null;
let selectedStudentId = null;
let cloudSaveHandler = null;

function currentCourse() {
  return database.course;
}

function currentList() {
  const course = currentCourse();

  if (!course.lists.length) {
    course.lists.push({
      id: uid(),
      name: "Studenti COURSE",
      people: []
    });
  }

  return course.lists[0];
}

function allStudents() {
  return currentCourse().lists.flatMap(list =>
    (list.people || []).map(person => ({
      ...person,
      _listId: list.id
    }))
  );
}

function findStudent(id) {
  for (const list of currentCourse().lists) {
    const student = list.people.find(person => person.id === id);
    if (student) return { student, list };
  }
  return null;
}

function saveDatabase() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(database));

    if (typeof cloudSaveHandler === "function") {
      cloudSaveHandler(database);
    }

    renderDashboard();
    renderStudents();
  } catch (error) {
    console.error("Save error:", error);
    alert("Database save error. Please check your storage.");
  }
}

/* Firebase bridge: firebase-sync.js uses these functions. */

window.getAppDatabase = function () {
  return database;
};

window.replaceAppDatabase = function (data) {
  if (!data || typeof data !== "object") return;

  // Preserve CPIA, UNIDA and every other top-level property.
  database = {
    ...data,
    course: normalizeCourse(data.course)
  };

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(database));
  } catch (error) {
    console.error("Cloud data local save error:", error);
  }

  updateFeeInput();
  renderDashboard();
  renderStudents();
};

window.setCloudSaveHandler = function (handler) {
  cloudSaveHandler = handler;
};

/* =========================================================
   STUDENT STATUS
========================================================= */

function getExpiryInfo(student) {
  const days = dayDifference(student.scadenza);

  if (days === null) {
    return {
      type: "no-date",
      label: "No Scadenza",
      className: "status-pending"
    };
  }

  if (days < 0) {
    return {
      type: "expired",
      label: `Scaduta da ${Math.abs(days)} gg`,
      className: "status-expired"
    };
  }

  if (days === 0) {
    return {
      type: "today",
      label: "Scade oggi",
      className: "status-today"
    };
  }

  return {
    type: "future",
    label: `Tra ${days} gg`,
    className: "status-done"
  };
}

function getStudentFilter(student) {
  const expiry = getExpiryInfo(student);

  if (expiry.type === "expired") return "expired";

  if (
    expiry.type === "today" ||
    (expiry.type === "future" &&
      dayDifference(student.scadenza) <= 30)
  ) {
    return "upcoming";
  }

  if (student.coursePaid) return "paid";

  return "unpaid";
}

/* =========================================================
   DASHBOARD
========================================================= */

function renderDashboard() {
  const students = allStudents();
  const fee = Number(currentCourse().monthlyFee) || 0;

  const paid = students.filter(student =>
    student.coursePaid &&
    getStudentFilter(student) !== "expired"
  );

  const unpaid = students.filter(student =>
    !student.coursePaid &&
    getStudentFilter(student) !== "expired"
  );

  const expired = students.filter(student =>
    getStudentFilter(student) === "expired"
  );

  if ($("totalStudents")) {
    $("totalStudents").textContent = students.length;
  }

  if ($("paidStudents")) {
    $("paidStudents").textContent = paid.length;
  }

  if ($("unpaidStudents")) {
    $("unpaidStudents").textContent = unpaid.length;
  }

  if ($("totalToCollect")) {
    $("totalToCollect").textContent =
      "€" + (unpaid.length * fee).toFixed(2);
  }

  if ($("monthlyFee")) {
    $("monthlyFee").value = fee;
  }

  // Optional: if an expired counter is added later.
  if ($("expiredStudents")) {
    $("expiredStudents").textContent = expired.length;
  }
}

function updateFeeInput() {
  if ($("monthlyFee")) {
    $("monthlyFee").value = currentCourse().monthlyFee;
  }
}

/* =========================================================
   STUDENT LIST
========================================================= */

function renderStudents() {
  const container = $("studentList");
  if (!container) return;

  const search = ($("studentSearch")?.value || "")
    .trim()
    .toLowerCase();

  let students = allStudents();

  if (activeFilter !== "all") {
    students = students.filter(student =>
      getStudentFilter(student) === activeFilter
    );
  }

  if (search) {
    students = students.filter(student =>
      `${student.nome} ${student.cognome}`
        .toLowerCase()
        .includes(search)
    );
  }

  students.sort((a, b) => {
    const da = parseDate(a.scadenza);
    const db = parseDate(b.scadenza);
    if (!da && !db) return 0;
    if (!da) return 1;
    if (!db) return -1;
    return da - db;
  });

  if (!students.length) {
    container.innerHTML = `
      <div class="empty-state">
        <i class="bi bi-people"></i>
        <p>No students found.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = students.map(student => {
    const expiry = getExpiryInfo(student);
    const paymentStatus = student.coursePaid
      ? "Pagato"
      : "Da pagare";

    return `
      <div class="panel student-card mb-3"
           data-student-id="${escapeHTML(student.id)}">

        <div class="d-flex justify-content-between
                    align-items-start gap-2 flex-wrap">

          <div>
            <h6 class="mb-1">
              ${escapeHTML(student.nome)}
              ${escapeHTML(student.cognome)}
            </h6>

            <div class="small text-muted">
              Scadenza: ${escapeHTML(formatDate(student.scadenza))}
            </div>

            <div class="mt-2">
              <span class="status-dot ${expiry.className}">
                ${escapeHTML(expiry.label)}
              </span>
              <span class="badge ${
                student.coursePaid
                  ? "text-bg-success"
                  : "text-bg-warning"
              } ms-1">
                ${paymentStatus}
              </span>
            </div>
          </div>

          <div class="action-group">
            <button class="action-btn action-edit"
                    data-action="edit"
                    data-id="${escapeHTML(student.id)}"
                    title="Edit">
              <i class="bi bi-pencil"></i>
            </button>

            <button class="action-btn action-delete"
                    data-action="delete"
                    data-id="${escapeHTML(student.id)}"
                    title="Delete">
              <i class="bi bi-trash"></i>
            </button>
          </div>
        </div>

        <div class="d-flex flex-wrap gap-2 mt-3">
          <button class="btn btn-success btn-sm"
                  data-action="payment"
                  data-id="${escapeHTML(student.id)}">
            <i class="bi bi-cash"></i> Payment Record
          </button>

          <button class="btn btn-outline-primary btn-sm"
                  data-action="history"
                  data-id="${escapeHTML(student.id)}">
            <i class="bi bi-clock-history"></i> Payment History
          </button>
        </div>
      </div>
    `;
  }).join("");
}

/* =========================================================
   FILTER BUTTONS
========================================================= */

function setupFilters() {
  const filters = $("studentFilters");
  if (!filters) return;

  filters.addEventListener("click", event => {
    const button = event.target.closest("[data-filter]");
    if (!button) return;

    activeFilter = button.dataset.filter;

    filters.querySelectorAll("[data-filter]")
      .forEach(item => item.classList.remove("active"));

    button.classList.add("active");
    renderStudents();
  });
}

/* =========================================================
   ADD / EDIT STUDENT
========================================================= */

function resetStudentForm() {
  $("studentForm")?.reset();

  if ($("studentId")) $("studentId").value = "";
  if ($("studentPaid")) $("studentPaid").value = "false";

  editingStudentId = null;

  if ($("studentSubmit")) {
    $("studentSubmit").innerHTML =
      '<i class="bi bi-plus-circle"></i> Add Student';
  }

  if ($("cancelEdit")) {
    $("cancelEdit").style.display = "none";
  }
}

function editStudent(id) {
  const found = findStudent(id);
  if (!found) return;

  const student = found.student;

  editingStudentId = id;

  $("studentId").value = id;
  $("studentNome").value = student.nome || "";
  $("studentCognome").value = student.cognome || "";
  $("studentExpiry").value = student.scadenza || "";
  $("studentPaid").value = student.coursePaid ? "true" : "false";

  $("studentSubmit").innerHTML =
    '<i class="bi bi-check-circle"></i> Update Student';

  $("cancelEdit").style.display = "block";

  $("studentForm").scrollIntoView({
    behavior: "smooth",
    block: "center"
  });
}

function handleStudentSubmit(event) {
  event.preventDefault();

  const nome = $("studentNome").value.trim();
  const cognome = $("studentCognome").value.trim();
  const scadenza = $("studentExpiry").value;
  const coursePaid = $("studentPaid").value === "true";

  if (!nome || !cognome || !scadenza) {
    alert("Please complete all student fields.");
    return;
  }

  if (editingStudentId) {
    const found = findStudent(editingStudentId);
    if (!found) return;

    Object.assign(found.student, {
      nome,
      cognome,
      scadenza,
      coursePaid
    });
  } else {
    currentList().people.push({
      id: uid(),
      nome,
      cognome,
      scadenza,
      coursePaid,
      paymentHistory: []
    });
  }

  saveDatabase();
  resetStudentForm();
}

/* =========================================================
   DELETE STUDENT
========================================================= */

function deleteStudent(id) {
  const found = findStudent(id);
  if (!found) return;

  const name =
    `${found.student.nome} ${found.student.cognome}`;

  if (!confirm(`Delete ${name}?`)) return;

  found.list.people = found.list.people.filter(
    student => student.id !== id
  );

  saveDatabase();
}

/* =========================================================
   PAYMENT RECORD
========================================================= */

function openPaymentModal(id) {
  const found = findStudent(id);
  if (!found) return;

  const student = found.student;
  selectedStudentId = id;

  $("paymentStudentId").value = id;
  $("paymentStudentName").textContent =
    `${student.nome} ${student.cognome}`;

  $("paymentAmount").value =
    Number(currentCourse().monthlyFee).toFixed(2);

  $("paymentDate").value = todayString();
  $("paymentExpiry").value = student.scadenza || "";

  bootstrap.Modal.getOrCreateInstance(
    $("paymentModal")
  ).show();
}

function handlePaymentSubmit(event) {
  event.preventDefault();

  const id = $("paymentStudentId").value;
  const found = findStudent(id);
  if (!found) return;

  const amount = Number($("paymentAmount").value);
  const paymentDate = $("paymentDate").value;
  const newExpiry = $("paymentExpiry").value;

  if (!Number.isFinite(amount) || amount <= 0) {
    alert("Enter a valid payment amount.");
    return;
  }

  if (!paymentDate || !newExpiry) {
    alert("Enter payment date and new Scadenza.");
    return;
  }

  const student = found.student;

  if (!Array.isArray(student.paymentHistory)) {
    student.paymentHistory = [];
  }

  student.paymentHistory.push({
    id: uid(),
    amount,
    paymentDate,
    oldExpiry: student.scadenza || "",
    newExpiry,
    createdAt: new Date().toISOString()
  });

  student.scadenza = newExpiry;
  student.coursePaid = true;

  saveDatabase();

  bootstrap.Modal.getOrCreateInstance(
    $("paymentModal")
  ).hide();

  $("paymentForm").reset();

  alert("Payment saved successfully.");
}

/* =========================================================
   PAYMENT HISTORY
========================================================= */

function showPaymentHistory(id) {
  const found = findStudent(id);
  if (!found) return;

  const student = found.student;
  const history = student.paymentHistory || [];

  $("paymentHistoryContent").innerHTML = `
    <h6>
      ${escapeHTML(student.nome)}
      ${escapeHTML(student.cognome)}
    </h6>

    ${
      history.length
        ? `
          <div class="table-responsive">
            <table class="table table-bordered table-sm">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Amount</th>
                  <th>Old Scadenza</th>
                  <th>New Scadenza</th>
                </tr>
              </thead>
              <tbody>
                ${history.slice().reverse().map(payment => `
                  <tr>
                    <td>${escapeHTML(formatDate(payment.paymentDate))}</td>
                    <td>€${Number(payment.amount || 0).toFixed(2)}</td>
                    <td>${escapeHTML(formatDate(payment.oldExpiry))}</td>
                    <td>${escapeHTML(formatDate(payment.newExpiry))}</td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>
        `
        : `<div class="empty-state">No payment history yet.</div>`
    }
  `;

  bootstrap.Modal.getOrCreateInstance(
    $("historyModal")
  ).show();
}

/* =========================================================
   MONTHLY FEE
========================================================= */

function saveMonthlyFee() {
  const fee = Number($("monthlyFee").value);

  if (!Number.isFinite(fee) || fee < 0) {
    alert("Enter a valid monthly fee.");
    return;
  }

  currentCourse().monthlyFee = fee;
  saveDatabase();

  alert("Monthly fee updated.");
}

/* =========================================================
   EVENT LISTENERS
========================================================= */

function setupEvents() {
  $("studentForm")?.addEventListener(
    "submit",
    handleStudentSubmit
  );

  $("cancelEdit")?.addEventListener(
    "click",
    resetStudentForm
  );

  $("saveFeeButton")?.addEventListener(
    "click",
    saveMonthlyFee
  );

  $("paymentForm")?.addEventListener(
    "submit",
    handlePaymentSubmit
  );

  $("studentSearch")?.addEventListener(
    "input",
    renderStudents
  );

  $("studentList")?.addEventListener("click", event => {
    const button = event.target.closest("[data-action]");
    if (!button) return;

    const id = button.dataset.id;
    const action = button.dataset.action;

    if (action === "edit") editStudent(id);
    if (action === "delete") deleteStudent(id);
    if (action === "payment") openPaymentModal(id);
    if (action === "history") showPaymentHistory(id);
  });

  setupFilters();
}

/* =========================================================
   START
========================================================= */

document.addEventListener("DOMContentLoaded", () => {
  setupEvents();
  updateFeeInput();
  renderDashboard();
  renderStudents();
});
