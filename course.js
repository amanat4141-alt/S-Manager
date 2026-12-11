
"use strict";

/*
  COURSE DATABASE BRIDGE
  CPIA এবং UNIDA-র ডেটা অপরিবর্তিত রাখা হবে।
*/

const STORAGE_KEY = "certificate_manager_desktop_v7";

const uid = () =>
  Date.now().toString(36) +
  Math.random().toString(36).slice(2, 8);

let database = loadCourseDatabase();

let selectedStudentId = null;
let studentFilter = "all";

function loadCourseDatabase() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));

    if (saved && saved.cpia && saved.unida) {
      return {
        ...saved,
        cpia: saved.cpia,
        unida: saved.unida,
        course: normalizeCourse(saved.course)
      };
    }
  } catch (error) {
    console.error("Database read error:", error);
  }

  return {
    cpia: { lists: [], references: [] },
    unida: { lists: [], references: [] },
    course: normalizeCourse({})
  };
}

function normalizeCourse(source) {
  source = source && typeof source === "object" ? source : {};

  const course = {
    ...source,
    lists: Array.isArray(source.lists) ? source.lists : [],
    references: Array.isArray(source.references) ? source.references : [],
    monthlyFee: Number.isFinite(Number(source.monthlyFee))
      ? Number(source.monthlyFee)
      : 70
  };

  course.lists = course.lists.map(list => ({
    ...list,
    id: list.id || uid(),
    name: list.name || "COURSE Students",
    createdAt: list.createdAt || new Date().toISOString(),
    people: Array.isArray(list.people) ? list.people : []
  }));

  return course;
}

function allStudents() {
  return database.course.lists.flatMap(list =>
    list.people.map(person => ({
      ...person,
      _listId: list.id
    }))
  );
}

function saveCourseDatabase() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(database));

    if (typeof window.cloudSaveHandler === "function") {
      window.cloudSaveHandler(database);
    }

    renderDashboard();
    renderStudents();
    renderPaymentHistory();
  } catch (error) {
    console.error(error);
    alert("Could not save data. Please check your browser storage.");
  }
}

/*
  Firebase sync bridge.
  CPIA/UNIDA cloud data is kept as received.
*/

window.getAppDatabase = function () {
  return database;
};

window.replaceAppDatabase = function (data) {
  if (!data || !data.cpia || !data.unida) {
    console.error("Invalid cloud database.");
    return;
  }

  database = {
    ...data,
    cpia: data.cpia,
    unida: data.unida,
    course: normalizeCourse(data.course)
  };

  localStorage.setItem(STORAGE_KEY, JSON.stringify(database));

  renderDashboard();
  renderStudents();
  renderPaymentHistory();
};

window.setCloudSaveHandler = function (handler) {
  window.cloudSaveHandler = handler;
};

/* DATE HELPERS */

function todayISO() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function dateDifference(dateValue) {
  if (!dateValue) return null;

  const date = new Date(dateValue + "T00:00:00");
  if (Number.isNaN(date.getTime())) return null;

  const today = new Date(todayISO() + "T00:00:00");

  return Math.round((date - today) / 86400000);
}

function expiryInfo(student) {
  const days = dateDifference(student.scadenza);

  if (days === null) {
    return { type: "invalid", label: "No date", days: null };
  }

  if (days < 0) {
    return {
      type: "expired",
      label: `Scaduta da ${Math.abs(days)} gg`,
      days
    };
  }

  if (days === 0) {
    return { type: "today", label: "Scade oggi", days };
  }

  return {
    type: "upcoming",
    label: `Tra ${days} gg`,
    days
  };
}

function formatItalianDate(value) {
  if (!value) return "—";

  const parts = value.split("-");
  if (parts.length !== 3) return value;

  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function euro(value) {
  return "€" + Number(value || 0).toFixed(2);
}

function escapeCourseHTML(value = "") {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[char]));
}

/* STUDENT STORAGE */

function ensureStudentList() {
  if (!database.course.lists.length) {
    database.course.lists.push({
      id: uid(),
      name: "COURSE Students",
      createdAt: new Date().toISOString(),
      people: []
    });
  }

  return database.course.lists[0];
}

function findStudent(id) {
  for (const list of database.course.lists) {
    const student = list.people.find(person => person.id === id);
    if (student) return { student, list };
  }

  return null;
}

/* ADD STUDENT */

function addStudent(event) {
  event.preventDefault();

  const form = document.getElementById("studentForm");
  if (!form.reportValidity()) return;

  const data = Object.fromEntries(new FormData(form).entries());

  const nome = data.nome.trim();
  const cognome = data.cognome.trim();
  const scadenza = data.scadenza;

  if (!nome || !cognome || !scadenza) return;

  const list = ensureStudentList();

  list.people.push({
    id: uid(),
    nome,
    cognome,
    scadenza,
    coursePaid: data.paid === "true",
    paymentHistory: [],
    createdAt: new Date().toISOString()
  });

  form.reset();

  saveCourseDatabase();
}

/* DASHBOARD */

function renderDashboard() {
  const students = allStudents();

  const paid = students.filter(student => student.coursePaid === true);
  const unpaid = students.filter(student => student.coursePaid !== true);

  const fee = Number(database.course.monthlyFee || 0);

  document.getElementById("totalStudents").textContent = students.length;
  document.getElementById("paidStudents").textContent = paid.length;
  document.getElementById("unpaidStudents").textContent = unpaid.length;
  document.getElementById("totalDue").textContent =
    euro(unpaid.length * fee);

  document.getElementById("monthlyFee").value = fee;
}

function saveMonthlyFee() {
  const input = document.getElementById("monthlyFee");
  const fee = Number(input.value);

  if (!Number.isFinite(fee) || fee < 0) {
    alert("Please enter a valid monthly fee.");
    return;
  }

  database.course.monthlyFee = fee;

  saveCourseDatabase();
  alert("Monthly fee updated.");
}

/* STUDENT FILTER */

function setStudentFilter(filter, button) {
  studentFilter = filter;

  document.querySelectorAll("#studentFilters .filter-btn")
    .forEach(item => item.classList.toggle("active", item === button));

  renderStudents();
}

function studentMatchesFilter(student) {
  const expiry = expiryInfo(student);

  switch (studentFilter) {
    case "expired":
      return expiry.type === "expired";

    case "upcoming":
      return expiry.type === "upcoming" || expiry.type === "today";

    case "paid":
      return student.coursePaid === true;

    case "unpaid":
      return student.coursePaid !== true;

    default:
      return true;
  }
}

/* RENDER STUDENTS */

function renderStudents() {
  const body = document.getElementById("studentTableBody");
  if (!body) return;

  const query = document.getElementById("studentSearch").value
    .trim().toLowerCase();

  const students = allStudents().filter(student => {
    const name = `${student.cognome || ""} ${student.nome || ""}`.toLowerCase();

    return name.includes(query) && studentMatchesFilter(student);
  });

  document.getElementById("studentCount").textContent =
    `${students.length} studenti`;

  document.getElementById("studentEmpty")
    .classList.toggle("d-none", students.length > 0);

  body.innerHTML = students.length
    ? students.map(student => {
        const expiry = expiryInfo(student);

        let expiryClass = "text-success";
        if (expiry.type === "expired") expiryClass = "text-danger fw-bold";
        if (expiry.type === "today") expiryClass = "text-warning fw-bold";

        const paidLabel = student.coursePaid
          ? '<span class="badge text-bg-success">Pagato</span>'
          : '<span class="badge text-bg-warning">Da pagare</span>';

        return `
          <tr>
            <td>
              <strong>${escapeCourseHTML(student.cognome)} ${escapeCourseHTML(student.nome)}</strong>
            </td>

            <td>${formatItalianDate(student.scadenza)}</td>

            <td>
              <span class="${expiryClass}">
                ${escapeCourseHTML(expiry.label)}
              </span>
            </td>

            <td>${paidLabel}</td>

            <td>
              <div class="action-group">
                <button class="action-btn action-edit"
                  title="Edit"
                  onclick="editStudent('${student.id}')">
                  <i class="bi bi-pencil"></i>
                </button>

                <button class="action-btn action-done"
                  title="Payment Record"
                  onclick="openPayment('${student.id}')">
                  <i class="bi bi-cash-coin"></i>
                </button>

                <button class="action-btn action-delete"
                  title="Delete"
                  onclick="deleteStudent('${student.id}')">
                  <i class="bi bi-trash"></i>
                </button>
              </div>
            </td>
          </tr>
        `;
      }).join("")
    : "";
}

/* EDIT STUDENT */

function editStudent(id) {
  const found = findStudent(id);
  if (!found) return;

  const form = document.getElementById("editStudentForm");

  form.elements.id.value = found.student.id;
  form.elements.nome.value = found.student.nome || "";
  form.elements.cognome.value = found.student.cognome || "";
  form.elements.scadenza.value = found.student.scadenza || "";

  bootstrap.Modal.getOrCreateInstance(
    document.getElementById("editStudentModal")
  ).show();
}

function saveStudentEdit() {
  const form = document.getElementById("editStudentForm");

  if (!form.reportValidity()) return;

  const found = findStudent(form.elements.id.value);
  if (!found) return;

  found.student.nome = form.elements.nome.value.trim();
  found.student.cognome = form.elements.cognome.value.trim();
  found.student.scadenza = form.elements.scadenza.value;

  bootstrap.Modal.getOrCreateInstance(
    document.getElementById("editStudentModal")
  ).hide();

  saveCourseDatabase();
}

/* DELETE STUDENT */

function deleteStudent(id) {
  const found = findStudent(id);
  if (!found) return;

  const name = `${found.student.cognome} ${found.student.nome}`;

  if (!confirm(`Delete ${name}? This cannot be undone.`)) return;

  found.list.people = found.list.people.filter(person => person.id !== id);

  saveCourseDatabase();
}

/* PAYMENT RECORD */

function openPayment(id) {
  const found = findStudent(id);
  if (!found) return;

  selectedStudentId = id;

  const student = found.student;

  document.getElementById("paymentStudentName").textContent =
    `${student.cognome} ${student.nome}`;

  document.getElementById("paymentAmount").value =
    database.course.monthlyFee || 70;

  document.getElementById("paymentDate").value = todayISO();

  document.getElementById("newScadenza").value =
    student.scadenza || "";

  bootstrap.Modal.getOrCreateInstance(
    document.getElementById("paymentModal")
  ).show();
}

function confirmPayment() {
  const found = findStudent(selectedStudentId);
  if (!found) return;

  const amount = Number(document.getElementById("paymentAmount").value);
  const paymentDate = document.getElementById("paymentDate").value;
  const newScadenza = document.getElementById("newScadenza").value;

  if (!Number.isFinite(amount) || amount < 0) {
    alert("Enter a valid payment amount.");
    return;
  }

  if (!paymentDate || !newScadenza) {
    alert("Please enter payment date and new Scadenza.");
    return;
  }

  const student = found.student;

  if (!Array.isArray(student.paymentHistory)) {
    student.paymentHistory = [];
  }

  student.paymentHistory.unshift({
    id: uid(),
    amount,
    paymentDate,
    oldScadenza: student.scadenza || "",
    newScadenza,
    createdAt: new Date().toISOString()
  });

  student.coursePaid = true;
  student.scadenza = newScadenza;

  bootstrap.Modal.getOrCreateInstance(
    document.getElementById("paymentModal")
  ).hide();

  selectedStudentId = null;

  saveCourseDatabase();
}

/* PAYMENT HISTORY */

function renderPaymentHistory() {
  const box = document.getElementById("paymentHistory");
  if (!box) return;

  const records = [];

  allStudents().forEach(student => {
    (student.paymentHistory || []).forEach(payment => {
      records.push({
        ...payment,
        studentName: `${student.cognome || ""} ${student.nome || ""}`.trim()
      });
    });
  });

  records.sort((a, b) =>
    String(b.paymentDate || "").localeCompare(String(a.paymentDate || ""))
  );

  box.innerHTML = records.length
    ? records.map(record => `
        <div class="reference-row">
          <div>
            <strong>${escapeCourseHTML(record.studentName)}</strong>
            <small class="d-block text-secondary">
              ${formatItalianDate(record.paymentDate)}
              · New Scadenza: ${formatItalianDate(record.newScadenza)}
            </small>
          </div>
          <strong class="text-success">${euro(record.amount)}</strong>
        </div>
      `).join("")
    : '<div class="empty-state"><p>No payment records yet.</p></div>';
}

/* INITIAL PAGE */

document.addEventListener("DOMContentLoaded", () => {
  renderDashboard();
  renderStudents();
  renderPaymentHistory();
});
