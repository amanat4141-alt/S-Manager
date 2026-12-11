
/* =========================================================
   COURSE MERGED SYSTEM
   Works inside Certificate Manager Pro.
   CPIA / UNIDA data and Firebase bridge are preserved.
========================================================= */

(() => {
  "use strict";

  const STORAGE_KEY = "certificate_manager_desktop_v7";

  let activeListId = null;
  let activeFilter = "all";
  let searchText = "";
let courseEditMode = false;
   

  const $ = id => document.getElementById(id);

  const uid = () =>
    Date.now().toString(36) +
    Math.random().toString(36).slice(2, 9);

  const esc = value =>
    String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    })[char]);

  function getDB() {
    if (typeof window.getAppDatabase !== "function") {
      console.error("Main database bridge not found.");
      return null;
    }

    const database = window.getAppDatabase();

    if (!database || typeof database !== "object") return null;

    if (!database.course || typeof database.course !== "object") {
      database.course = {
        monthlyFee: 70,
        lists: [],
        references: []
      };
    }

    const course = database.course;

    if (!Array.isArray(course.lists)) course.lists = [];
    if (!Array.isArray(course.references)) course.references = [];

    const fee = Number(course.monthlyFee);
    course.monthlyFee =
      Number.isFinite(fee) && fee >= 0 ? fee : 70;

    course.lists.forEach(list => {
      if (!Array.isArray(list.people)) list.people = [];

      list.people.forEach(person => {
        if (!Array.isArray(person.paymentHistory)) {
          person.paymentHistory = [];
        }

        person.scadenza =
          person.scadenza || person.expiryDate || "";

        person.coursePaid =
          person.coursePaid === true ||
          person.coursePaid === "true";
      });
    });

    return database;
  }

  function course() {
    return getDB()?.course;
  }

  function save() {
    if (!getDB()) return;

    try {
      // Uses the existing main app save function.
      if (typeof window.saveDatabase === "function") {
        window.saveDatabase();
      } else {
        localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify(getDB())
        );

        if (typeof window.cloudSaveHandler === "function") {
          window.cloudSaveHandler(getDB());
        }
      }

      render();
    } catch (error) {
      console.error("COURSE save error:", error);
      alert("COURSE data could not be saved.");
    }
  }

  function allStudents() {
    const lists = course()?.lists || [];

    return lists.flatMap(list =>
      (list.people || []).map(person => ({
        ...person,
        _listId: list.id,
        _listName: list.name
      }))
    );
  }

  function findStudent(id) {
    for (const list of course()?.lists || []) {
      const student = list.people.find(p => p.id === id);

      if (student) return { student, list };
    }

    return null;
  }

  function findList(id) {
    return (course()?.lists || []).find(list => list.id === id);
  }

  function dateValue(value) {
    if (!value) return null;

    const text = String(value).trim();
    let date;

    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
      const [y, m, d] = text.split("-").map(Number);
      date = new Date(y, m - 1, d);
    } else if (/^\d{2}\/\d{2}\/\d{4}$/.test(text)) {
      const [d, m, y] = text.split("/").map(Number);
      date = new Date(y, m - 1, d);
    } else {
      return null;
    }

    if (
      date.getFullYear() !== Number(
        text.includes("/") ? text.split("/")[2] : text.split("-")[0]
      )
    ) return null;

    date.setHours(0, 0, 0, 0);
    return date;
  }

  function today() {
    const d = new Date();

    return new Date(
      d.getFullYear(),
      d.getMonth(),
      d.getDate()
    );
  }

  function dateString() {
    const d = new Date();

    return [
      d.getFullYear(),
      String(d.getMonth() + 1).padStart(2, "0"),
      String(d.getDate()).padStart(2, "0")
    ].join("-");
  }

  function daysLeft(value) {
    const expiry = dateValue(value);
    if (!expiry) return null;

    return Math.round(
      (expiry.getTime() - today().getTime()) / 86400000
    );
  }

  function formatDate(value) {
    const d = dateValue(value);

    return d ? d.toLocaleDateString("it-IT") : "—";
  }

  function expiryInfo(student) {
    const days = daysLeft(student.scadenza);

    if (days === null) {
      return {
        label: "No Scadenza",
        className: "status-pending",
        type: "no-date"
      };
    }

    if (days < 0) {
      return {
        label: `Scaduta da ${Math.abs(days)} gg`,
        className: "status-expired",
        type: "expired"
      };
    }

    if (days === 0) {
      return {
        label: "Scade oggi",
        className: "status-today",
        type: "today"
      };
    }

    return {
      label: `Tra ${days} gg`,
      className: "status-done",
      type: "future"
    };
  }

  function studentStatus(student) {
    const expiry = expiryInfo(student);

    if (expiry.type === "expired") return "expired";
    if (student.coursePaid) return "paid";
    return "unpaid";
  }

  /* =======================================================
     COURSE SCREEN
  ======================================================= */

  function createScreen() {
    if ($("courseScreen")) return $("courseScreen");

    const main = document.querySelector(".main-container");
    if (!main) return null;

    const screen = document.createElement("section");

    screen.id = "courseScreen";
    screen.className = "d-none";

    screen.innerHTML = `
      <style>
        #courseScreen .course-stat {
          border-radius: 16px;
          padding: 18px;
          background: #fff;
          box-shadow: 0 4px 18px rgba(30,40,70,.06);
          height: 100%;
        }

        #courseScreen .course-stat strong {
          display: block;
          font-size: 1.65rem;
          margin-top: 5px;
        }

        #courseScreen .course-stat span {
          color: #68738a;
          font-size: .88rem;
        }

        #courseScreen .course-panel {
          background: #fff;
          border-radius: 16px;
          padding: 20px;
          box-shadow: 0 4px 18px rgba(30,40,70,.05);
        }

        #courseScreen .course-list-card {
          background: #fff;
          border: 1px solid #e7eaf1;
          border-radius: 15px;
          padding: 17px;
          height: 100%;
        }

        #courseScreen .course-list-card h5 {
          overflow-wrap: anywhere;
        }

        #courseScreen .course-student {
          background: #fff;
          border: 1px solid #e7eaf1;
          border-radius: 14px;
          padding: 16px;
          margin-bottom: 12px;
        }

        #courseScreen .course-status {
          display: inline-block;
          padding: 5px 10px;
          border-radius: 20px;
          font-size: .78rem;
          font-weight: 600;
        }

        #courseScreen .course-paid {
          color: #087443;
          background: #d8f6e7;
        }

        #courseScreen .course-unpaid {
          color: #b42318;
          background: #fee4e2;
        }

        #courseScreen .course-expired {
          color: #b42318;
          background: #fee4e2;
        }

        #courseScreen .course-action-row {
          display: flex;
          flex-wrap: wrap;
          gap: 7px;
          margin-top: 13px;
        }

        #courseScreen .course-action-row .btn {
          font-size: .82rem;
        }

        #courseScreen .course-filter.active {
          background: #6254dc;
          color: white;
          border-color: #6254dc;
        }

        #courseScreen .course-back {
          position: sticky;
          top: 0;
          z-index: 5;
          background: #f6f7fb;
          padding: 8px 0 12px;
        }
      </style>

      <div class="course-back">
        <button class="btn btn-light back-btn"
                data-action="home">
          <i class="bi bi-arrow-left"></i> Home
        </button>
      </div>

      <div id="courseDashboard">

        <div class="page-heading mb-4">
          <div>
            <span class="eyebrow">COURSE WORKSPACE</span>
            <h2>COURSE Manager</h2>
            <p class="text-secondary mb-0">
              Manage students, expiry dates and payments.
            </p>
          </div>
        </div>

        <div class="row g-3 mb-4">

          <div class="col-6 col-xl-3">
            <div class="course-stat">
              <span>Total Students</span>
              <strong id="courseTotalStudents">0</strong>
              <i class="bi bi-people text-primary"></i>
            </div>
          </div>

          <div class="col-6 col-xl-3">
            <div class="course-stat">
              <span>Paid Students</span>
              <strong id="coursePaidStudents">0</strong>
              <i class="bi bi-check-circle text-success"></i>
            </div>
          </div>

          <div class="col-6 col-xl-3">
            <div class="course-stat">
              <span>Unpaid Students</span>
              <strong id="courseUnpaidStudents">0</strong>
              <i class="bi bi-clock text-danger"></i>
            </div>
          </div>

          <div class="col-6 col-xl-3">
            <div class="course-stat">
              <span>Total To Collect</span>
              <strong id="courseTotalCollect">€0.00</strong>
              <i class="bi bi-cash-stack text-warning"></i>
            </div>
          </div>

        </div>

        <div class="course-panel mb-4">
          <h5><i class="bi bi-currency-euro"></i> Monthly Fee</h5>

          <div class="input-group input-group-lg">
            <input id="courseMonthlyFee"
                   type="number"
                   min="0"
                   step="0.01"
                   class="form-control"
                   placeholder="Monthly fee">

            <button class="btn btn-primary"
                    data-action="save-fee">
              <i class="bi bi-check2"></i> Save Fee
            </button>
          </div>
        </div>

        <div class="course-panel mb-4">
          <h5><i class="bi bi-folder-plus"></i> Create New List</h5>

          <form id="courseListForm" class="input-group input-group-lg">
            <input id="courseNewListName"
                   class="form-control"
                   placeholder="Enter list name"
                   required>

            <button class="btn btn-primary" type="submit">
              <i class="bi bi-plus-lg"></i> Create
            </button>
          </form>
        </div>

        <div class="course-panel mb-4">
          <h5><i class="bi bi-search"></i> Search All COURSE</h5>

          <input id="courseGlobalSearch"
                 class="form-control form-control-lg"
                 placeholder="Search list or student name...">

          <div id="courseGlobalResults" class="mt-3"></div>
        </div>

        <div class="course-panel">
          <div class="d-flex justify-content-between
                      align-items-center flex-wrap gap-2 mb-3">
            <div>
              <h5 class="mb-1">My COURSE Lists</h5>
              <small class="text-secondary">
                Open a list to manage its students.
              </small>
            </div>

            <span class="badge text-bg-primary"
                  id="courseListCount">0 Lists</span>
          </div>

          <div class="row g-3" id="courseLists"></div>
        </div>
      </div>

      <div id="courseListPage" class="d-none">

        <div class="page-heading mb-3">
          <div>
            <span class="eyebrow">COURSE STUDENT LIST</span>
            <h2 id="courseSelectedListName">Student List</h2>
            <p id="courseSelectedListInfo"
               class="text-secondary"></p>
          </div>
        </div>

        <div class="course-panel mb-4">

          <div class="d-flex flex-wrap gap-2
                      justify-content-between align-items-center mb-3">
            <h5 class="mb-0">Students</h5>

            <button class="btn btn-success"
                    data-action="add-student">
              <i class="bi bi-person-plus"></i> Add Student
            </button>
          </div>

          <div class="row g-2 mb-3">
            <div class="col-md-8">
              <input id="courseStudentSearch"
                     class="form-control"
                     placeholder="Search student name...">
            </div>

            <div class="col-md-4">
              <select id="courseStudentFilter"
                      class="form-select">
                <option value="all">All Students</option>
                <option value="paid">Paid</option>
                <option value="unpaid">Unpaid</option>
                <option value="expired">Expired</option>
              </select>
            </div>
          </div>

          <div class="d-flex flex-wrap gap-2 mb-3">
            <button class="btn btn-sm btn-outline-primary course-filter active"
                    data-filter="all">All</button>
            <button class="btn btn-sm btn-outline-success course-filter"
                    data-filter="paid">Paid</button>
            <button class="btn btn-sm btn-outline-danger course-filter"
                    data-filter="unpaid">Unpaid</button>
            <button class="btn btn-sm btn-outline-secondary course-filter"
                    data-filter="expired">Expired</button>
          </div>

          <div id="courseStudents"></div>
        </div>

        <button class="btn btn-light back-btn"
                data-action="back-lists">
          <i class="bi bi-arrow-left"></i> Back to My Lists
        </button>
      </div>

      <div class="modal fade" id="courseModal" tabindex="-1">
        <div class="modal-dialog modal-dialog-centered modal-dialog-scrollable">
          <div class="modal-content">

            <div class="modal-header">
              <h5 class="modal-title" id="courseModalTitle">COURSE</h5>
              <button class="btn-close"
                      data-bs-dismiss="modal"></button>
            </div>

            <div class="modal-body" id="courseModalBody"></div>

          </div>
        </div>
      </div>
    `;

    main.appendChild(screen);

    return screen;
  }

  function showModal(title, content) {
    $("courseModalTitle").textContent = title;
    $("courseModalBody").innerHTML = content;

    bootstrap.Modal.getOrCreateInstance(
      $("courseModal")
    ).show();
  }

  function closeModal() {
    const modal = bootstrap.Modal.getInstance($("courseModal"));
    if (modal) modal.hide();
  }

  /* =======================================================
     DASHBOARD RENDER
  ======================================================= */

  function renderDashboard() {
    const c = course();
    if (!c) return;

    const students = allStudents();

    const paid = students.filter(s =>
      s.coursePaid && studentStatus(s) !== "expired"
    );

    const unpaid = students.filter(s =>
      !s.coursePaid && studentStatus(s) !== "expired"
    );

    const fee = Number(c.monthlyFee) || 0;

    $("courseTotalStudents").textContent = students.length;
    $("coursePaidStudents").textContent = paid.length;
    $("courseUnpaidStudents").textContent = unpaid.length;
    $("courseTotalCollect").textContent =
      "€" + (unpaid.length * fee).toFixed(2);

    $("courseMonthlyFee").value = fee;

    $("courseListCount").textContent =
      `${c.lists.length} Lists`;

    const container = $("courseLists");

    if (!c.lists.length) {
      container.innerHTML = `
        <div class="col-12">
          <div class="text-center text-secondary py-4">
            <i class="bi bi-folder2-open fs-1"></i>
            <p class="mt-2">No COURSE lists yet.</p>
          </div>
        </div>
      `;
      return;
    }

    container.innerHTML = c.lists.map(list => `
      <div class="col-md-6 col-xl-4">
        <div class="course-list-card">

          <div class="d-flex justify-content-between gap-2">
            <div>
              <i class="bi bi-folder-fill fs-3 text-primary"></i>
              <h5 class="mt-2 mb-1">${esc(list.name)}</h5>
              <small class="text-secondary">
                ${(list.people || []).length} Students
              </small>
            </div>
          </div>

          <div class="d-flex flex-wrap gap-2 mt-3">
            <button class="btn btn-primary btn-sm"
                    data-action="open-list"
                    data-id="${esc(list.id)}">
              <i class="bi bi-folder2-open"></i> Open
            </button>

            <button class="btn btn-outline-secondary btn-sm"
                    data-action="rename-list"
                    data-id="${esc(list.id)}">
              <i class="bi bi-pencil"></i> Rename
            </button>

            <button class="btn btn-outline-danger btn-sm"
                    data-action="delete-list"
                    data-id="${esc(list.id)}">
              <i class="bi bi-trash"></i> Delete
            </button>
          </div>

        </div>
      </div>
    `).join("");
  }

  /* =======================================================
     STUDENT LIST RENDER
  ======================================================= */

  function renderStudents() {
    const list = findList(activeListId);
    if (!list) return;

    const search =
      ($("courseStudentSearch")?.value || "")
        .trim().toLowerCase();

    const filter =
      $("courseStudentFilter")?.value || activeFilter;

    let students = [...(list.people || [])];

    if (filter !== "all") {
      students = students.filter(student =>
        studentStatus(student) === filter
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
      const da = dateValue(a.scadenza);
      const db = dateValue(b.scadenza);

      if (!da && !db) return 0;
      if (!da) return 1;
      if (!db) return -1;

      return da - db;
    });

    $("courseSelectedListName").textContent = list.name;
    $("courseSelectedListInfo").textContent =
      `${list.people.length} students in this list`;

    const container = $("courseStudents");

    if (!students.length) {
      container.innerHTML = `
        <div class="text-center text-secondary py-4">
          <i class="bi bi-people fs-1"></i>
          <p class="mt-2">No students found.</p>
        </div>
      `;
      return;
    }

    container.innerHTML = students.map(student => {
      const expiry = expiryInfo(student);
      const paid = student.coursePaid;

      return `
        <div class="course-student">

          <div class="d-flex justify-content-between
                      align-items-start flex-wrap gap-2">

            <div>
              <h6 class="mb-1">
                ${esc(student.nome)} ${esc(student.cognome)}
              </h6>

              <div class="small text-secondary">
                Scadenza: ${esc(formatDate(student.scadenza))}
              </div>

              <div class="mt-2">
                <span class="course-status ${
                  expiry.type === "expired" || expiry.type === "today"
                    ? "course-expired"
                    : "course-paid"
                }">
                  ${esc(expiry.label)}
                </span>

                <span class="course-status ${
                  paid ? "course-paid" : "course-unpaid"
                }">
                  ${paid ? "PAID" : "UNPAID"}
                </span>
              </div>
            </div>

          </div>

          <div class="course-action-row">

            <button class="btn btn-outline-primary btn-sm"
                    data-action="view-student"
                    data-id="${esc(student.id)}">
              <i class="bi bi-eye"></i> View
            </button>

            <button class="btn btn-outline-secondary btn-sm"
                    data-action="edit-student"
                    data-id="${esc(student.id)}">
              <i class="bi bi-pencil"></i> Edit
            </button>

            <button class="btn btn-outline-danger btn-sm"
                    data-action="delete-student"
                    data-id="${esc(student.id)}">
              <i class="bi bi-trash"></i> Delete
            </button>

            <button class="btn btn-success btn-sm"
                    data-action="payment"
                    data-id="${esc(student.id)}">
              <i class="bi bi-cash"></i> Payment
            </button>

            <button class="btn btn-outline-dark btn-sm"
                    data-action="history"
                    data-id="${esc(student.id)}">
              <i class="bi bi-clock-history"></i> History
            </button>

          </div>
        </div>
      `;
    }).join("");
  }

  function render() {
    if (!$("courseScreen")) return;

    renderDashboard();

    if (activeListId) {
      renderStudents();
    }
  }

  /* =======================================================
     LIST MANAGEMENT
  ======================================================= */

  function createList(event) {
    event.preventDefault();

    const input = $("courseNewListName");
    const name = input.value.trim();

    if (!name) return;

    course().lists.push({
      id: uid(),
      name,
      createdAt: new Date().toISOString(),
      people: []
    });

    input.value = "";
    save();
  }

  function openList(id) {
    const list = findList(id);
    if (!list) return;

    activeListId = id;
    activeFilter = "all";

    $("courseDashboard").classList.add("d-none");
    $("courseListPage").classList.remove("d-none");

    $("courseStudentSearch").value = "";
    $("courseStudentFilter").value = "all";

    document.querySelectorAll("#courseScreen [data-filter]")
      .forEach(button => {
        button.classList.toggle(
          "active",
          button.dataset.filter === "all"
        );
      });

    renderStudents();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function backToLists() {
    activeListId = null;

    $("courseListPage").classList.add("d-none");
    $("courseDashboard").classList.remove("d-none");

    renderDashboard();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function renameList(id) {
    const list = findList(id);
    if (!list) return;

    const name = prompt("Enter new list name:", list.name);

    if (name === null) return;

    if (!name.trim()) {
      alert("List name cannot be empty.");
      return;
    }

    list.name = name.trim();
    save();
  }

  function deleteList(id) {
    const list = findList(id);
    if (!list) return;

    if (!confirm(
      `Delete "${list.name}" and all its students?`
    )) return;

    course().lists = course().lists.filter(item =>
      item.id !== id
    );

    if (activeListId === id) backToLists();

    save();
  }

  /* =======================================================
     STUDENT FORMS
  ======================================================= */

  function studentForm(student = null) {
    showModal(
      student ? "Edit Student" : "Add Student",
      `
        <form id="courseStudentForm"
              data-mode="${student ? "edit" : "add"}"
              data-id="${esc(student?.id || "")}">

          <div class="mb-3">
            <label class="form-label">Nome *</label>
            <input name="nome"
                   class="form-control"
                   required
                   value="${esc(student?.nome || "")}">
          </div>

          <div class="mb-3">
            <label class="form-label">Cognome *</label>
            <input name="cognome"
                   class="form-control"
                   required
                   value="${esc(student?.cognome || "")}">
          </div>

          <div class="mb-3">
            <label class="form-label">Scadenza *</label>
            <input name="scadenza"
                   type="date"
                   class="form-control"
                   required
                   value="${esc(student?.scadenza || "")}">
          </div>

          <div class="mb-3">
            <label class="form-label">Payment Status</label>
            <select name="coursePaid" class="form-select">
              <option value="false" ${
                student?.coursePaid ? "" : "selected"
              }>UNPAID</option>

              <option value="true" ${
                student?.coursePaid ? "selected" : ""
              }>PAID</option>
            </select>
          </div>

          <button type="submit" class="btn btn-primary w-100">
            <i class="bi bi-check-circle"></i>
            ${student ? "Update Student" : "Save Student"}
          </button>

        </form>
      `
    );
  }

  function saveStudentForm(event) {
    event.preventDefault();

    const form = event.target;
    if (form.id !== "courseStudentForm") return;

    const data = new FormData(form);

    const nome = String(data.get("nome") || "").trim();
    const cognome = String(data.get("cognome") || "").trim();
    const scadenza = String(data.get("scadenza") || "");
    const coursePaid = data.get("coursePaid") === "true";

    if (!nome || !cognome || !dateValue(scadenza)) {
      alert("Please enter a valid name and expiry date.");
      return;
    }

    if (form.dataset.mode === "edit") {
      const found = findStudent(form.dataset.id);
      if (!found) return;

      Object.assign(found.student, {
        nome,
        cognome,
        scadenza,
        expiryDate: scadenza,
        coursePaid
      });
    } else {
      const list = findList(activeListId);
      if (!list) return;

      list.people.push({
        id: uid(),
        nome,
        cognome,
        scadenza,
        expiryDate: scadenza,
        coursePaid,
        paymentHistory: []
      });
    }

    closeModal();
    save();
  }

  function deleteStudent(id) {
    const found = findStudent(id);
    if (!found) return;

    const name =
      `${found.student.nome} ${found.student.cognome}`;

    if (!confirm(`Delete ${name}?`)) return;

    found.list.people = found.list.people.filter(
      student => student.id !== id
    );

    save();
  }

  function viewStudent(id) {
    const found = findStudent(id);
    if (!found) return;

    const s = found.student;
    const expiry = expiryInfo(s);

    showModal(
      "Student Details",
      `
        <h5>${esc(s.nome)} ${esc(s.cognome)}</h5>

        <hr>

        <p><strong>Expiry Date:</strong>
          ${esc(formatDate(s.scadenza))}
        </p>

        <p><strong>Expiry Status:</strong>
          ${esc(expiry.label)}
        </p>

        <p><strong>Payment:</strong>
          ${s.coursePaid ? "PAID" : "UNPAID"}
        </p>

        <p><strong>List:</strong>
          ${esc(found.list.name)}
        </p>

        <p><strong>Payment Records:</strong>
          ${(s.paymentHistory || []).length}
        </p>
      `
    );
  }

  /* =======================================================
     PAYMENT
  ======================================================= */

  function paymentForm(id) {
    const found = findStudent(id);
    if (!found) return;

    const student = found.student;

    showModal(
      "Payment Record",
      `
        <form id="coursePaymentForm" data-id="${esc(id)}">

          <h6 class="mb-3">
            ${esc(student.nome)} ${esc(student.cognome)}
          </h6>

          <div class="mb-3">
            <label class="form-label">Amount (€)</label>
            <input name="amount"
                   type="number"
                   min="0.01"
                   step="0.01"
                   class="form-control"
                   value="${Number(course().monthlyFee).toFixed(2)}"
                   required>
          </div>

          <div class="mb-3">
            <label class="form-label">Payment Date</label>
            <input name="paymentDate"
                   type="date"
                   class="form-control"
                   value="${dateString()}"
                   required>
          </div>

          <div class="mb-3">
            <label class="form-label">New Expiry Date</label>
            <input name="newExpiry"
                   type="date"
                   class="form-control"
                   value="${esc(student.scadenza || "")}"
                   required>
          </div>

          <button type="submit" class="btn btn-success w-100">
            <i class="bi bi-cash-coin"></i> Save Payment
          </button>

        </form>
      `
    );
  }

  function savePayment(event) {
    event.preventDefault();

    const form = event.target;
    if (form.id !== "coursePaymentForm") return;

    const found = findStudent(form.dataset.id);
    if (!found) return;

    const data = new FormData(form);

    const amount = Number(data.get("amount"));
    const paymentDate = String(data.get("paymentDate") || "");
    const newExpiry = String(data.get("newExpiry") || "");

    if (!Number.isFinite(amount) || amount <= 0) {
      alert("Enter a valid payment amount.");
      return;
    }

    if (!dateValue(paymentDate) || !dateValue(newExpiry)) {
      alert("Enter valid payment and expiry dates.");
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
    student.expiryDate = newExpiry;
    student.coursePaid = true;

    closeModal();
    save();

    alert("Payment saved successfully.");
  }

  /* =======================================================
     PAYMENT HISTORY
  ======================================================= */

  function showHistory(id) {
    const found = findStudent(id);
    if (!found) return;

    const student = found.student;
    const history = [...(student.paymentHistory || [])].reverse();

    showModal(
      "Payment History",
      `
        <h6 class="mb-3">
          ${esc(student.nome)} ${esc(student.cognome)}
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
                      <th>Old Expiry</th>
                      <th>New Expiry</th>
                    </tr>
                  </thead>

                  <tbody>
                    ${history.map(payment => `
                      <tr>
                        <td>${esc(formatDate(payment.paymentDate))}</td>
                        <td>€${Number(payment.amount || 0).toFixed(2)}</td>
                        <td>${esc(formatDate(payment.oldExpiry))}</td>
                        <td>${esc(formatDate(payment.newExpiry))}</td>
                      </tr>
                    `).join("")}
                  </tbody>
                </table>
              </div>
            `
            : `<p class="text-secondary">No payment history yet.</p>`
        }
      `
    );
  }

  /* =======================================================
     MONTHLY FEE
  ======================================================= */

  function saveFee() {
    const fee = Number($("courseMonthlyFee").value);

    if (!Number.isFinite(fee) || fee < 0) {
      alert("Enter a valid monthly fee.");
      return;
    }

    course().monthlyFee = fee;
    save();

    alert("Monthly fee updated.");
  }

  /* =======================================================
     GLOBAL SEARCH
  ======================================================= */

  function renderGlobalSearch() {
    const input = $("courseGlobalSearch");
    const output = $("courseGlobalResults");

    if (!input || !output) return;

    const query = input.value.trim().toLowerCase();

    if (!query) {
      output.innerHTML = "";
      return;
    }

    const results = [];

    for (const list of course().lists) {
      if (list.name.toLowerCase().includes(query)) {
        results.push({
          type: "list",
          id: list.id,
          title: list.name,
          subtitle: `${list.people.length} students`
        });
      }

      for (const student of list.people || []) {
        const name =
          `${student.nome} ${student.cognome}`.toLowerCase();

        if (name.includes(query)) {
          results.push({
            type: "student",
            id: student.id,
            listId: list.id,
            title: `${student.nome} ${student.cognome}`,
            subtitle: list.name
          });
        }
      }
    }

    output.innerHTML = results.length
      ? results.map(item => `
          <button type="button"
                  class="btn btn-light text-start w-100 mb-2"
                  data-action="${
                    item.type === "list"
                      ? "open-list"
                      : "open-search-student"
                  }"
                  data-id="${esc(item.id)}"
                  data-list-id="${esc(item.listId || "")}">

            <strong>${esc(item.title)}</strong>
            <small class="d-block text-secondary">
              ${esc(item.subtitle)}
            </small>

          </button>
        `).join("")
      : `<p class="text-secondary mb-0">No results found.</p>`;
  }

  /* =======================================================
     EVENTS
  ======================================================= */

  function setupEvents() {
    const screen = $("courseScreen");
    if (!screen || screen.dataset.ready === "true") return;

    screen.dataset.ready = "true";

    $("courseListForm").addEventListener(
      "submit",
      createList
    );

    $("courseGlobalSearch").addEventListener(
      "input",
      renderGlobalSearch
    );

    $("courseStudentSearch").addEventListener(
      "input",
      renderStudents
    );

    $("courseStudentFilter").addEventListener(
      "change",
      event => {
        activeFilter = event.target.value;

        document.querySelectorAll(
          "#courseScreen [data-filter]"
        ).forEach(button => {
          button.classList.toggle(
            "active",
            button.dataset.filter === activeFilter
          );
        });

        renderStudents();
      }
    );

    screen.addEventListener("submit", event => {
      if (event.target.id === "courseStudentForm") {
        saveStudentForm(event);
      }

      if (event.target.id === "coursePaymentForm") {
        savePayment(event);
      }
    });

    screen.addEventListener("click", event => {
      const filterButton = event.target.closest("[data-filter]");

      if (filterButton) {
        activeFilter = filterButton.dataset.filter;
        $("courseStudentFilter").value = activeFilter;

        document.querySelectorAll(
          "#courseScreen [data-filter]"
        ).forEach(button => {
          button.classList.toggle(
            "active",
            button === filterButton
          );
        });

        renderStudents();
        return;
      }

      const button = event.target.closest("[data-action]");
      if (!button) return;

      const action = button.dataset.action;
      const id = button.dataset.id;

      if (action === "home") {
        if (typeof window.goHome === "function") {
          window.goHome();
        }
      }

      if (action === "back-lists") backToLists();
      if (action === "open-list") openList(id);
      if (action === "rename-list") renameList(id);
      if (action === "delete-list") deleteList(id);

      if (action === "add-student") studentForm();
      if (action === "edit-student") {
        const found = findStudent(id);
        if (found) studentForm(found.student);
      }

      if (action === "delete-student") deleteStudent(id);
      if (action === "view-student") viewStudent(id);
      if (action === "payment") paymentForm(id);
      if (action === "history") showHistory(id);
      if (action === "save-fee") saveFee();

      if (action === "open-search-student") {
        openList(button.dataset.listId);
        setTimeout(() => viewStudent(id), 100);
      }
    });
  }

  /* =======================================================
     INTEGRATION WITH EXISTING APP
  ======================================================= */

  function showCourse() {
    createScreen();
    setupEvents();

    $("homeScreen")?.classList.add("d-none");
    $("departmentScreen")?.classList.add("d-none");
    $("listPage")?.classList.add("d-none");

    $("courseScreen")?.classList.remove("d-none");

    activeListId = null;

    $("courseDashboard")?.classList.remove("d-none");
    $("courseListPage")?.classList.add("d-none");

    render();

    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const originalOpenDepartment = window.openDepartment;

  if (typeof originalOpenDepartment === "function") {
    window.openDepartment = function(type) {
      if (String(type).toLowerCase() === "course") {
        showCourse();
        return;
      }

      $("courseScreen")?.classList.add("d-none");

      return originalOpenDepartment.apply(this, arguments);
    };
  }

  const originalGoHome = window.goHome;

  if (typeof originalGoHome === "function") {
    window.goHome = function() {
      $("courseScreen")?.classList.add("d-none");

      return originalGoHome.apply(this, arguments);
    };
  }

  // Keep the COURSE screen updated when Firebase sends new data.
  const originalReplaceDatabase = window.replaceAppDatabase;

  if (typeof originalReplaceDatabase === "function") {
    window.replaceAppDatabase = function(data) {
      originalReplaceDatabase.apply(this, arguments);

      if (data && typeof data === "object") {
        getDB();
        render();
      }
    };
  }

  document.addEventListener("DOMContentLoaded", () => {
    createScreen();
    setupEvents();
    render();
  });

})();
