/* =========================================================
   COURSE DATABASE BRIDGE
   Uses the same local database and Firebase document.
========================================================= */

const STORAGE_KEY = "certificate_manager_desktop_v7";

let database = loadCourseDatabase();
let activeTab = "all";

function loadCourseDatabase() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");

    return {
      ...saved,
      cpia: saved.cpia || { lists: [], references: [] },
      unida: saved.unida || { lists: [], references: [] },
      course: saved.course || { lists: [], references: [] }
    };
  } catch (error) {
    console.error("Database loading error:", error);

    return {
      cpia: { lists: [], references: [] },
      unida: { lists: [], references: [] },
      course: { lists: [], references: [] }
    };
  }
}

function ensureCourseList() {
  if (!database.course) {
    database.course = { lists: [], references: [] };
  }

  if (!Array.isArray(database.course.lists)) {
    database.course.lists = [];
  }

  if (!Array.isArray(database.course.references)) {
    database.course.references = [];
  }

  if (!database.course.lists.length) {
    database.course.lists.push({
      id: "course_students",
      name: "COURSE Students",
      people: []
    });
  }

  database.course.lists.forEach(list => {
    if (!Array.isArray(list.people)) list.people = [];
  });
}

function getStudents() {
  ensureCourseList();

  const students = [];

  database.course.lists.forEach(list => {
    list.people.forEach(person => {
      students.push({
        ...person,
        _listId: list.id
      });
    });
  });

  return students;
}

function saveCourseDatabase() {
  ensureCourseList();

  localStorage.setItem(STORAGE_KEY, JSON.stringify(database));

  if (typeof window.cloudSaveHandler === "function") {
    window.cloudSaveHandler(database);
  }
}

/* Firebase uses these same bridge functions. */
window.getAppDatabase = function () {
  return database;
};

window.replaceAppDatabase = function (data) {
  if (!data || typeof data !== "object") return;

  database = {
    ...data,
    cpia: data.cpia || { lists: [], references: [] },
    unida: data.unida || { lists: [], references: [] },
    course: data.course || { lists: [], references: [] }
  };

  ensureCourseList();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(database));
  renderStudents();
  updateDashboard();
};

window.setCloudSaveHandler = function (handler) {
  window.cloudSaveHandler = handler;
};

ensureCourseList();

/* =========================================================
   HELPERS
========================================================= */

const $ = id => document.getElementById(id);

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function todayString() {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function daysUntil(dateString) {
  if (!dateString) return null;

  const parts = dateString.split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;

  const expiry = Date.UTC(parts[0], parts[1] - 1, parts[2]);
  const today = new Date();
  const current = Date.UTC(
    today.getFullYear(),
    today.getMonth(),
    today.getDate()
  );

  return Math.round((expiry - current) / 86400000);
}

function formatDate(dateString) {
  if (!dateString) return "—";

  const parts = dateString.split("-");
  if (parts.length !== 3) return dateString;

  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function getExpiryInfo(student) {
  const days = daysUntil(student.scadenza);

  if (days === null) {
    return {
      text: "Scadenza non impostata",
      className: "bg-secondary"
    };
  }

  if (days < 0) {
    return {
      text: `Scaduta da ${Math.abs(days)} gg`,
      className: "bg-danger"
    };
  }

  if (days === 0) {
    return {
      text: "Scade oggi",
      className: "bg-success"
    };
  }

  return {
    text: `Tra ${days} gg`,
    className: "bg-success"
  };
}

function findStudent(studentId) {
  ensureCourseList();

  for (const list of database.course.lists) {
    const person = list.people.find(p => p.id === studentId);

    if (person) {
      return { person, list };
    }
  }

  return null;
}

function getMonthlyFee() {
  const fee = Number(database.course.monthlyFee);
  return Number.isFinite(fee) && fee >= 0 ? fee : 70;
}

/* =========================================================
   DASHBOARD
========================================================= */

function updateDashboard() {
  const students = getStudents();

  const unpaid = students.filter(student => student.coursePaid !== true);
  const paid = students.filter(student => student.coursePaid === true);

  const fee = getMonthlyFee();

  $("unpaidCount").textContent = unpaid.length;
  $("unpaidAmount").textContent = `€${(unpaid.length * fee).toFixed(2)}`;
  $("paidCount").textContent = paid.length;
  $("monthlyFee").value = fee;
}

function saveFee() {
  const fee = Number($("monthlyFee").value);

  if (!Number.isFinite(fee) || fee < 0) {
    alert("Inserisci una quota valida.");
    return;
  }

  database.course.monthlyFee = fee;
  saveCourseDatabase();
  updateDashboard();

  alert("Quota mensile aggiornata.");
}

/* =========================================================
   TABS AND STUDENT LIST
========================================================= */

function changeTab(tab, button) {
  activeTab = tab;

  document.querySelectorAll(".tabs button").forEach(btn => {
    btn.classList.remove("active");
  });

  if (button) button.classList.add("active");

  renderStudents();
}

function studentMatchesTab(student) {
  const days = daysUntil(student.scadenza);

  if (activeTab === "expired") {
    return days !== null && days < 0;
  }

  if (activeTab === "upcoming") {
    return days !== null && days >= 0;
  }

  if (activeTab === "paid") {
    return student.coursePaid === true;
  }

  if (activeTab === "unpaid") {
    return student.coursePaid !== true;
  }

  return true;
}

function renderStudents() {
  const container = $("studentList");
  if (!container) return;

  const search = ($("searchStudent")?.value || "").trim().toLowerCase();

  const students = getStudents().filter(student => {
    const fullName = `${student.nome || ""} ${student.cognome || ""}`.toLowerCase();

    return studentMatchesTab(student) && fullName.includes(search);
  });

  container.innerHTML = "";

  $("emptyMessage").classList.toggle("d-none", students.length !== 0);

  students.forEach(student => {
    const expiry = getExpiryInfo(student);
    const days = daysUntil(student.scadenza);

    let cardClass = "";

    if (days !== null && days < 0) {
      cardClass = "expired";
    } else if (student.coursePaid === true) {
      cardClass = "paid";
    } else {
      cardClass = "upcoming";
    }

    const paymentLabel = student.coursePaid === true
      ? '<span class="badge bg-primary">Pagato</span>'
      : '<span class="badge bg-warning text-dark">Da pagare</span>';

    const card = document.createElement("div");
    card.className = `student ${cardClass}`;

    card.innerHTML = `
      <div class="d-flex justify-content-between flex-wrap gap-2">
        <div>
          <h6 class="mb-1">${escapeHTML(student.nome)} ${escapeHTML(student.cognome)}</h6>
          <div class="small text-muted">Scadenza: ${formatDate(student.scadenza)}</div>
          <div class="mt-2">
            <span class="badge ${expiry.className} badge-status">${expiry.text}</span>
            ${paymentLabel}
          </div>
        </div>

        <div class="d-flex flex-wrap gap-1 align-items-center">
          <button class="btn btn-sm btn-outline-primary"
            onclick="editStudent('${student.id}')">
            <i class="bi bi-pencil"></i> Edit
          </button>

          <button class="btn btn-sm btn-outline-danger"
            onclick="deleteStudent('${student.id}')">
            <i class="bi bi-trash"></i> Delete
          </button>

          <button class="btn btn-sm btn-success"
            onclick="openPayment('${student.id}')">
            <i class="bi bi-cash"></i> Payment Record
          </button>
        </div>
      </div>
    `;

    container.appendChild(card);
  });

  updateDashboard();
}

/* =========================================================
   ADD / EDIT STUDENT
========================================================= */

function openStudentForm() {
  $("studentModalTitle").textContent = "Nuovo studente";
  $("studentId").value = "";
  $("studentName").value = "";
  $("studentSurname").value = "";
  $("studentExpiry").value = "";

  bootstrap.Modal.getOrCreateInstance($("studentModal")).show();
}

function editStudent(studentId) {
  const result = findStudent(studentId);
  if (!result) return;

  const student = result.person;

  $("studentModalTitle").textContent = "Modifica studente";
  $("studentId").value = student.id;
  $("studentName").value = student.nome || "";
  $("studentSurname").value = student.cognome || "";
  $("studentExpiry").value = student.scadenza || "";

  bootstrap.Modal.getOrCreateInstance($("studentModal")).show();
}

function saveStudent() {
  const id = $("studentId").value;
  const nome = $("studentName").value.trim();
  const cognome = $("studentSurname").value.trim();
  const scadenza = $("studentExpiry").value;

  if (!nome || !cognome || !scadenza) {
    alert("Compila Nome, Cognome e Scadenza.");
    return;
  }

  if (id) {
    const result = findStudent(id);

    if (result) {
      result.person.nome = nome;
      result.person.cognome = cognome;
      result.person.scadenza = scadenza;
    }
  } else {
    ensureCourseList();

    const targetList = database.course.lists[0];

    targetList.people.push({
      id: "course_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
      nome,
      cognome,
      scadenza,
      coursePaid: false,
      paymentHistory: []
    });
  }

  saveCourseDatabase();
  bootstrap.Modal.getOrCreateInstance($("studentModal")).hide();
  renderStudents();
}

function deleteStudent(studentId) {
  const result = findStudent(studentId);
  if (!result) return;

  const confirmed = confirm(
    `Vuoi eliminare ${result.person.nome} ${result.person.cognome}?`
  );

  if (!confirmed) return;

  result.list.people = result.list.people.filter(
    person => person.id !== studentId
  );

  saveCourseDatabase();
  renderStudents();
}

/* =========================================================
   PAYMENT RECORD
========================================================= */

function openPayment(studentId) {
  const result = findStudent(studentId);
  if (!result) return;

  const student = result.person;

  $("paymentStudentId").value = studentId;
  $("paymentStudentName").textContent =
    `${student.nome} ${student.cognome}`;

  $("paymentAmount").value = getMonthlyFee();
  $("paymentDate").value = todayString();
  $("paymentExpiry").value = student.scadenza || "";

  const history = Array.isArray(student.paymentHistory)
    ? student.paymentHistory
    : [];

  $("paymentHistory").innerHTML = history.length
    ? history.slice().reverse().map(payment => `
        <div class="border-bottom py-2">
          ${formatDate(payment.date)} — €${Number(payment.amount).toFixed(2)}
          <br><span class="text-muted">Nuova scadenza: ${formatDate(payment.expiry)}</span>
        </div>
      `).join("")
    : '<span class="text-muted">Nessun pagamento registrato.</span>';

  bootstrap.Modal.getOrCreateInstance($("paymentModal")).show();
}

function recordPayment() {
  const studentId = $("paymentStudentId").value;
  const result = findStudent(studentId);

  if (!result) return;

  const amount = Number($("paymentAmount").value);
  const date = $("paymentDate").value;
  const newExpiry = $("paymentExpiry").value;

  if (!Number.isFinite(amount) || amount <= 0 || !date || !newExpiry) {
    alert("Inserisci importo, data pagamento e nuova scadenza.");
    return;
  }

  const student = result.person;

  if (!Array.isArray(student.paymentHistory)) {
    student.paymentHistory = [];
  }

  student.paymentHistory.push({
    amount,
    date,
    expiry: newExpiry
  });

  student.scadenza = newExpiry;
  student.coursePaid = true;

  saveCourseDatabase();

  bootstrap.Modal.getOrCreateInstance($("paymentModal")).hide();
  renderStudents();

  alert("Pagamento registrato correttamente.");
}

/* =========================================================
   INITIAL DISPLAY
========================================================= */

document.addEventListener("DOMContentLoaded", () => {
  ensureCourseList();

  if (!database.course.monthlyFee) {
    database.course.monthlyFee = 70;
    saveCourseDatabase();
  }

  renderStudents();
  updateDashboard();
});
