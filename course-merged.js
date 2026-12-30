/* =========================================================
   COURSE MERGED SYSTEM
   CPIA / UNIDA data and Firebase bridge are preserved.
   Updated:
   - Monthly Expiry
   - Payment Report with individual payment amounts
   - Styled Confirmation Only
   - Responsive Cards
   - Sticky Navigation
========================================================= */

(() => {
  "use strict";

  const STORAGE_KEY = "certificate_manager_desktop_v7";

  let activeListId = null;
  let activeFilter = "all";
  let courseEditMode = false;

  const $ = id => document.getElementById(id);

  const uid = () =>
    Date.now().toString(36) + Math.random().toString(36).slice(2, 9);

  const esc = value =>
    String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    })[char]);

  /* =======================================================
     DATABASE
  ======================================================= */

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

    const c = database.course;

    if (!Array.isArray(c.lists)) c.lists = [];
    if (!Array.isArray(c.references)) c.references = [];

    const fee = Number(c.monthlyFee);
    c.monthlyFee =
      Number.isFinite(fee) && fee >= 0 ? fee : 70;

    c.lists.forEach(list => {
      if (!list.id) list.id = uid();
      if (!list.name) list.name = "Unnamed List";
      if (!Array.isArray(list.people)) list.people = [];

      list.people.forEach(person => {
        if (!person.id) person.id = uid();

        if (!Array.isArray(person.paymentHistory)) {
          person.paymentHistory = [];
        }

        person.scadenza =
          person.scadenza || person.expiryDate || "";

        person.expiryDate =
          person.expiryDate || person.scadenza || "";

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
    const db = getDB();
    if (!db) return;

    try {
      if (typeof window.saveDatabase === "function") {
        window.saveDatabase();
      } else {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(db));

        if (typeof window.cloudSaveHandler === "function") {
          window.cloudSaveHandler(db);
        }
      }

      render();

    } catch (error) {
      console.error("COURSE save error:", error);
      alert("COURSE data could not be saved.");
    }
  }

  /* =======================================================
     STYLED CONFIRMATION
     No native window.confirm fallback.
  ======================================================= */

  function confirmCourse(
    title,
    message,
    details,
    onYes,
    returnToModal = null,
    onNo = null
  ) {
    if (typeof window.askConfirm === "function") {
      window.askConfirm(
        title,
        message,
        details || "",
        onYes,
        returnToModal,
        onNo
      );

      return;
    }

    console.error(
      "Main Styled Confirmation Modal is unavailable. Action cancelled."
    );

    if (typeof onNo === "function") {
      onNo();
    }

    if (typeof window.showToast === "function") {
      window.showToast(
        "Confirmation system unavailable. Please refresh the page.",
        "error"
      );
    }
  }

  /* =======================================================
     STUDENT HELPERS
  ======================================================= */

  function allStudents() {
    return (course()?.lists || []).flatMap(list =>
      (list.people || []).map(person => ({
        ...person,
        _listId: list.id,
        _listName: list.name
      }))
    );
  }

  function findStudent(id) {
    for (const list of course()?.lists || []) {
      const student = (list.people || []).find(p => p.id === id);

      if (student) {
        return { student, list };
      }
    }

    return null;
  }

  function findList(id) {
    return (course()?.lists || []).find(list => list.id === id);
  }

  /* =======================================================
     DATE SYSTEM
  ======================================================= */

  function dateValue(value) {
    if (!value) return null;

    const text = String(value).trim();

    let y, m, d;

    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
      [y, m, d] = text.split("-").map(Number);

    } else if (/^\d{2}\/\d{2}\/\d{4}$/.test(text)) {
      [d, m, y] = text.split("/").map(Number);

    } else {
      return null;
    }

    const date = new Date(y, m - 1, d);

    if (
      date.getFullYear() !== y ||
      date.getMonth() !== m - 1 ||
      date.getDate() !== d
    ) {
      return null;
    }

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

  function dateString(date = new Date()) {
    return [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, "0"),
      String(date.getDate()).padStart(2, "0")
    ].join("-");
  }

  /* Add exactly one calendar month, preserving day when possible. */

  function addOneMonth(value) {
    const base = dateValue(value);

    if (!base) return "";

    const year = base.getFullYear();
    const month = base.getMonth() + 1;
    const day = base.getDate();

    const lastDay = new Date(
      year,
      month + 1,
      0
    ).getDate();

    const nextDate = new Date(
      year,
      month,
      Math.min(day, lastDay)
    );

    return dateString(nextDate);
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

  function monthKey(value) {
    if (!value) return "";

    const text = String(value).trim();

    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
      return text.slice(0, 7);
    }

    if (/^\d{2}\/\d{2}\/\d{4}$/.test(text)) {
      const [d, m, y] = text.split("/");
      return `${y}-${m}`;
    }

    return "";
  }

  /* =======================================================
     EXPIRY STATUS
  ======================================================= */

  function expiryInfo(student) {
    const days = daysLeft(
      student.scadenza || student.expiryDate
    );

    if (days === null) {
      return {
        label: "No Scadenza",
        type: "no-date"
      };
    }

    if (days < 0) {
      return {
        label: `Scaduta da ${Math.abs(days)} gg`,
        type: "expired"
      };
    }

    if (days === 0) {
      return {
        label: "Scade oggi",
        type: "today"
      };
    }

    return {
      label: `Tra ${days} gg`,
      type: "future"
    };
  }

  function studentStatus(student) {
    const expiry = expiryInfo(student);

    if (expiry.type === "expired") {
      return "expired";
    }

    if (student.coursePaid) {
      return "paid";
    }

    return "unpaid";
  }

  /* =======================================================
     AUTOMATIC EXPIRED PAYMENT RESET
     Payment History is never deleted.
  ======================================================= */

  function syncExpiredPaidStudents() {
    let changed = false;

    for (const list of course()?.lists || []) {
      for (const student of list.people || []) {

        if (
          student.coursePaid &&
          expiryInfo(student).type === "expired"
        ) {
          student.coursePaid = false;
          changed = true;
        }

      }
    }

    if (changed) {
      const db = getDB();

      try {
        if (typeof window.saveDatabase === "function") {
          window.saveDatabase();
        } else {
          localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify(db)
          );

          if (typeof window.cloudSaveHandler === "function") {
            window.cloudSaveHandler(db);
          }
        }

      } catch (error) {
        console.error("Expiry status sync failed:", error);
      }
    }
  }

  /* =======================================================
     CREATE COURSE SCREEN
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
          background:#fff;
          border-radius:16px;
          padding:18px;
          min-height:112px;
          box-shadow:0 4px 18px rgba(30,40,70,.06);
          position:relative;
          overflow:hidden;
        }

        #courseScreen .course-stat span {
          color:#68738a;
          font-size:.88rem;
        }

        #courseScreen .course-stat strong {
          display:block;
          font-size:1.65rem;
          margin-top:5px;
          color:#202b3c;
        }

        #courseScreen .course-stat>i {
          position:absolute;
          right:17px;
          bottom:15px;
          font-size:1.5rem;
        }

        #courseScreen .course-panel {
          background:#fff;
          border-radius:16px;
          padding:20px;
          box-shadow:0 4px 18px rgba(30,40,70,.05);
        }

        /* Sticky Home Bar */

        #courseScreen .course-back {
          position:sticky;
          top:76px;
          z-index:45;
          background:#f6f7fb;
          padding:8px 0 12px;
        }

        /* Sticky Student Toolbar */

        #courseScreen .course-list-toolbar {
          position:sticky;
          top:130px;
          z-index:40;
          display:flex;
          align-items:center;
          justify-content:space-between;
          gap:8px;
          flex-wrap:wrap;
          background:#f6f7fb;
          padding:10px 0;
          border-bottom:1px solid #e6eaf0;
        }

        #courseScreen .course-list-toolbar .toolbar-actions {
          display:flex;
          gap:6px;
          align-items:center;
        }

        #courseScreen .course-list-toolbar .btn {
          white-space:nowrap;
        }

        /* Status */

        #courseScreen .course-status {
          display:inline-block;
          padding:5px 10px;
          border-radius:20px;
          font-size:.78rem;
          font-weight:650;
          white-space:nowrap;
        }

        #courseScreen .course-paid {
          color:#087443;
          background:#d8f6e7;
        }

        #courseScreen .course-unpaid,
        #courseScreen .course-expired {
          color:#b42318;
          background:#fee4e2;
        }

        #courseScreen .course-today {
          color:#b54708;
          background:#fff0d9;
        }

        #courseScreen .course-future {
          color:#087443;
          background:#d8f6e7;
        }

        #courseScreen .course-no-date {
          color:#475467;
          background:#eaecf0;
        }

        /* Student Table */

        #courseScreen .course-table-wrap {
          overflow-x:auto;
          border:1px solid #e6eaf0;
          border-radius:12px;
          background:#fff;
          -webkit-overflow-scrolling:touch;
        }

        #courseScreen .course-table {
          min-width:850px;
          margin:0;
          vertical-align:middle;
        }

        #courseScreen .course-table thead th {
          background:#f1f4fa;
          color:#344054;
          font-size:.82rem;
          white-space:nowrap;
          padding:13px 10px;
          border-bottom:1px solid #e3e8ef;
        }

        #courseScreen .course-table tbody td {
          padding:12px 10px;
          white-space:nowrap;
          font-size:.88rem;
        }

        #courseScreen .course-table tbody tr:hover {
          background:#f8faff;
        }

        #courseScreen .course-name {
          font-weight:650;
          color:#202b3c;
        }

        #courseScreen .course-row-actions {
          display:flex;
          gap:5px;
          flex-wrap:nowrap;
        }

        #courseScreen .course-row-actions .btn {
          padding:5px 9px;
          font-size:.8rem;
        }

        #courseScreen .course-filter.active {
          background:#6254dc;
          color:#fff;
          border-color:#6254dc;
        }

        #courseScreen .course-mode-notice {
          border-radius:10px;
          font-size:.85rem;
        }

        /* Responsive List Cards */

        #courseScreen .course-list-card {
          height:100%;
          background:#fff;
          border:1px solid #e7eaf1;
          border-radius:15px;
          padding:17px;
          transition:.2s ease;
          box-shadow:0 3px 12px rgba(30,40,70,.04);
        }

        #courseScreen #courseLists .list-card {
          min-width:0;
          width:100%;
          padding:16px;
          border:1px solid #e7eaf1;
          border-radius:15px;
          background:#fff;
          box-shadow:0 3px 12px rgba(30,40,70,.05);
          transition:.2s;
        }

        #courseScreen #courseLists .list-card:hover {
          box-shadow:0 8px 22px rgba(30,40,70,.1);
          transform:translateY(-2px);
        }

        #courseScreen #courseLists .list-card-open {
          display:flex;
          align-items:center;
          gap:12px;
          min-width:0;
          flex:1;
        }

        #courseScreen #courseLists .list-card-text {
          min-width:0;
          overflow-wrap:anywhere;
        }

        #courseScreen #courseLists .list-card-text h5 {
          font-size:1rem;
          margin:0 0 4px;
          overflow-wrap:anywhere;
        }

        /* Monthly Report */

        #courseScreen .course-report-summary {
          display:grid;
          grid-template-columns:repeat(3,minmax(0,1fr));
          gap:8px;
          margin:12px 0;
        }

        #courseScreen .course-report-stat {
          background:#f4f6fb;
          border:1px solid #e6eaf0;
          border-radius:10px;
          padding:10px;
        }

        #courseScreen .course-report-stat small {
          display:block;
          color:#667085;
        }

        #courseScreen .course-report-stat strong {
          font-size:1.1rem;
        }

        #courseScreen .course-report-table {
          min-width:600px;
        }

        @media(max-width:767.98px) {

          #courseScreen .course-back {
            top:62px;
          }

          #courseScreen .course-list-toolbar {
            top:116px;
          }

        }

        @media(max-width:576px) {

          #courseScreen .course-panel {
            padding:15px;
          }

          #courseScreen .course-stat {
            padding:14px;
          }

          #courseScreen .course-stat strong {
            font-size:1.35rem;
          }

          #courseScreen .course-table {
            min-width:820px;
          }

          #courseScreen .course-list-toolbar {
            align-items:center;
          }

          #courseScreen .course-list-toolbar .toolbar-actions {
            margin-left:auto;
          }

          #courseScreen .course-report-summary {
            grid-template-columns:1fr 1fr;
          }

          #courseScreen .course-report-stat:last-child {
            grid-column:span 2;
          }

        }

      </style>

      <!-- HOME BAR -->

      <div class="course-back" id="courseHomeBar">
        <button class="btn btn-light back-btn" data-action="home">
          <i class="bi bi-arrow-left"></i> Home
        </button>
      </div>

      <!-- DASHBOARD -->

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

        <div class="row g-3 stats-row mb-4">

          <div class="col-6 col-xl-3">
            <div class="stat-card stat-blue">
              <span>Total Students</span>
              <strong id="courseTotalStudents">0</strong>
              <i class="bi bi-people"></i>
            </div>
          </div>

          <div class="col-6 col-xl-3">
            <div class="stat-card stat-green">
              <span>Paid Students</span>
              <strong id="coursePaidStudents">0</strong>
              <i class="bi bi-check-circle"></i>
            </div>
          </div>

          <div class="col-6 col-xl-3">
            <div class="stat-card stat-orange">
              <span>Unpaid Students</span>
              <strong id="courseUnpaidStudents">0</strong>
              <i class="bi bi-clock"></i>
            </div>
          </div>

          <div class="col-6 col-xl-3">
            <div class="stat-card stat-purple">
              <span>Total To Collect</span>
              <strong id="courseTotalCollect">€0.00</strong>
              <i class="bi bi-cash-stack"></i>
            </div>
          </div>

        </div>

        <div class="row g-4 mb-4">

          <div class="col-xl-4">
            <div class="panel create-panel h-100">

              <div class="panel-heading">
                <div>
                  <span class="eyebrow">COURSE SETTINGS</span>
                  <h4>Monthly Fee</h4>
                </div>

                <i class="bi bi-currency-euro panel-icon"></i>
              </div>

              <div class="input-group input-group-lg">

                <input id="courseMonthlyFee"
                       type="number"
                       min="0"
                       step="0.01"
                       class="form-control"
                       placeholder="Monthly fee">

                <button class="btn btn-primary"
                        data-action="save-fee">
                  <i class="bi bi-check2"></i> Save
                </button>

              </div>

            </div>
          </div>

          <div class="col-xl-8">
            <div class="panel search-panel h-100">

              <div class="panel-heading">
                <div>
                  <span class="eyebrow">QUICK FIND</span>
                  <h4>Search All COURSE</h4>
                </div>
              </div>

              <div class="search-wrap">
                <i class="bi bi-search"></i>

                <input id="courseGlobalSearch"
                       class="form-control form-control-lg"
                       placeholder="Search list or student name...">
              </div>

              <div id="courseGlobalResults"
                   class="global-results mt-2"></div>

            </div>
          </div>

        </div>

        <div class="panel create-panel mb-4">

          <div class="panel-heading">
            <div>
              <span class="eyebrow">CREATE WORKSPACE</span>
              <h4>Create New List</h4>
            </div>

            <i class="bi bi-folder-plus panel-icon"></i>
          </div>

          <form id="courseListForm"
                class="input-group input-group-lg">

            <input id="courseNewListName"
                   class="form-control"
                   placeholder="Enter list name"
                   required>

            <button class="btn btn-primary" type="submit">
              <i class="bi bi-plus-lg"></i> Create
            </button>

          </form>

        </div>

        <div class="panel my-lists-panel">

          <div class="panel-heading">
            <div>
              <span class="eyebrow">YOUR SAVED LISTS</span>
              <h4>My COURSE Lists</h4>

              <small class="text-secondary">
                Open a list to view or manage it.
              </small>
            </div>

            <span class="count-pill" id="courseListCount">
              0 Lists
            </span>
          </div>

          <div class="row g-3 list-grid" id="courseLists"></div>

        </div>

      </div>

      <!-- STUDENT LIST PAGE -->

      <div id="courseListPage" class="d-none">

        <div class="course-list-toolbar">

          <button class="btn btn-light back-btn"
                  data-action="back-lists">
            <i class="bi bi-arrow-left"></i> Back to My Lists
          </button>

          <div class="toolbar-actions">

            <button class="btn btn-primary"
                    id="courseEditModeButton"
                    data-action="toggle-edit">
              <i class="bi bi-pencil-square"></i> Edit
            </button>

            <button class="btn btn-outline-primary d-none"
                    id="courseViewModeButton"
                    data-action="switch-view">
              <i class="bi bi-eye"></i> View
            </button>

          </div>

        </div>

        <!-- Rename is NOT sticky -->

        <div class="page-heading list-title-heading mb-3 mt-3">

          <div>

            <span class="eyebrow">COURSE STUDENT LIST</span>

            <div class="d-flex flex-wrap gap-2 align-items-center">

              <h2 id="courseSelectedListName" class="mb-0">
                Student List
              </h2>

              <button class="btn btn-sm btn-outline-secondary"
                      data-action="rename-current-list">
                <i class="bi bi-pencil"></i> Rename
              </button>

            </div>

            <p id="courseSelectedListInfo"
               class="text-secondary mb-0"></p>

          </div>

        </div>

        <div class="course-panel mb-4">

          <div class="d-flex flex-wrap gap-2
                      justify-content-between align-items-center mb-3">

            <h5 class="mb-0">Students</h5>

            <div class="d-flex flex-wrap gap-2">

              <button class="btn btn-outline-primary"
                      data-action="monthly-report">
                <i class="bi bi-calendar-month"></i>
                Monthly Payment Report
              </button>

              <button class="btn btn-success d-none"
                      id="courseAddStudentButton"
                      data-action="add-student">
                <i class="bi bi-person-plus"></i>
                Add Student
              </button>

            </div>

          </div>

          <div id="courseModeNotice"
               class="alert alert-info course-mode-notice py-2 mb-3">
            <i class="bi bi-eye"></i>
            View mode — click Edit to make changes.
          </div>

          <div class="row g-2 mb-3">

            <div class="col-md-8">
              <input id="courseStudentSearch"
                     class="form-control"
                     placeholder="Search student name...">
            </div>

            <div class="col-md-4">
              <select id="courseStudentFilter" class="form-select">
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

      </div>

      <!-- COURSE MODAL -->

      <div class="modal fade" id="courseModal" tabindex="-1">

        <div class="modal-dialog modal-dialog-centered
                    modal-dialog-scrollable modal-lg">

          <div class="modal-content">

            <div class="modal-header">

              <h5 class="modal-title" id="courseModalTitle">
                COURSE
              </h5>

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

  /* =======================================================
     MODAL HELPERS
  ======================================================= */

  function showModal(title, content) {
    $("courseModalTitle").textContent = title;
    $("courseModalBody").innerHTML = content;

    bootstrap.Modal
      .getOrCreateInstance($("courseModal"))
      .show();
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
      !s.coursePaid || studentStatus(s) === "expired"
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
          <div class="empty-lists text-center py-4">
            <i class="bi bi-folder2-open fs-1"></i>
            <p class="mt-2 mb-0">No COURSE lists yet.</p>
          </div>
        </div>`;

      return;
    }

    container.innerHTML = c.lists.map(list => `
      <div class="col-12 col-md-6 col-xl-4">

        <div class="list-card h-100 d-flex align-items-center gap-2">

          <div class="list-card-open flex-grow-1"
               role="button"
               data-action="open-list"
               data-id="${esc(list.id)}">

            <div class="list-card-icon">
              <i class="bi bi-folder-fill"></i>
            </div>

            <div class="list-card-text">
              <h5>${esc(list.name)}</h5>
              <small>${(list.people || []).length} Students</small>
            </div>

          </div>

          <button class="btn btn-sm btn-outline-danger flex-shrink-0"
                  data-action="delete-list"
                  data-id="${esc(list.id)}"
                  title="Delete List">
            <i class="bi bi-trash"></i>
          </button>

        </div>

      </div>
    `).join("");
  }

  /* =======================================================
     STUDENT TABLE RENDER
  ======================================================= */

  function renderStudents() {
    const list = findList(activeListId);

    if (!list) return;

    const search =
      ($("courseStudentSearch")?.value || "")
        .trim()
        .toLowerCase();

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
        `${student.nome || ""} ${student.cognome || ""}`
          .toLowerCase()
          .includes(search)
      );
    }

    students.sort((a, b) => {
      const da = dateValue(a.scadenza || a.expiryDate);
      const db = dateValue(b.scadenza || b.expiryDate);

      if (!da && !db) return 0;
      if (!da) return 1;
      if (!db) return -1;

      return da - db;
    });

    $("courseSelectedListName").textContent = list.name;

    $("courseSelectedListInfo").textContent =
      `${list.people.length} students in this list`;

    $("courseAddStudentButton").classList.toggle(
      "d-none",
      !courseEditMode
    );

    $("courseEditModeButton").classList.toggle(
      "d-none",
      courseEditMode
    );

    $("courseViewModeButton").classList.toggle(
      "d-none",
      !courseEditMode
    );

    const notice = $("courseModeNotice");

    notice.className = courseEditMode
      ? "alert alert-warning course-mode-notice py-2 mb-3"
      : "alert alert-info course-mode-notice py-2 mb-3";

    notice.innerHTML = courseEditMode
      ? '<i class="bi bi-pencil-square"></i> Edit mode — you can add, edit, delete and record payments.'
      : '<i class="bi bi-eye"></i> View mode — click Edit to make changes.';

    const container = $("courseStudents");

    if (!students.length) {
      container.innerHTML = `
        <div class="empty-lists text-center py-4">
          <i class="bi bi-people fs-1"></i>
          <p class="mt-2 mb-0">No students found.</p>
        </div>`;

      return;
    }

    container.innerHTML = `
      <div class="course-table-wrap">

        <table class="table table-hover course-table">

          <thead>
            <tr>
              <th>#</th>
              <th>Student Name</th>
              <th>Expiry Date</th>
              <th>Expiry Status</th>
              <th>Payment</th>
              <th>Actions</th>
            </tr>
          </thead>

          <tbody>

            ${students.map((student, index) => {

              const expiry = expiryInfo(student);

              const paid =
                student.coursePaid &&
                expiry.type !== "expired";

              let expiryClass = "course-no-date";

              if (expiry.type === "expired") {
                expiryClass = "course-expired";
              } else if (expiry.type === "today") {
                expiryClass = "course-today";
              } else if (expiry.type === "future") {
                expiryClass = "course-future";
              }

              return `
                <tr>

                  <td>${index + 1}</td>

                  <td>
                    <span class="course-name">
                      ${esc(student.nome)}
                      ${esc(student.cognome)}
                    </span>
                  </td>

                  <td>
                    ${esc(formatDate(
                      student.scadenza || student.expiryDate
                    ))}
                  </td>

                  <td>
                    <span class="course-status ${expiryClass}">
                      ${esc(expiry.label)}
                    </span>
                  </td>

                  <td>
                    <span class="course-status ${
                      paid ? "course-paid" : "course-unpaid"
                    }">
                      ${paid ? "PAID" : "UNPAID"}
                    </span>
                  </td>

                  <td>

                    <div class="course-row-actions">

                      <button class="btn btn-outline-primary"
                              data-action="view-student"
                              data-id="${esc(student.id)}"
                              title="View">
                        <i class="bi bi-eye"></i>
                      </button>

                      ${courseEditMode ? `

                        <button class="btn btn-outline-secondary"
                                data-action="edit-student"
                                data-id="${esc(student.id)}"
                                title="Edit">
                          <i class="bi bi-pencil"></i>
                        </button>

                        <button class="btn btn-outline-danger"
                                data-action="delete-student"
                                data-id="${esc(student.id)}"
                                title="Delete">
                          <i class="bi bi-trash"></i>
                        </button>

                        <button class="btn btn-success"
                                data-action="payment"
                                data-id="${esc(student.id)}"
                                title="Payment">
                          <i class="bi bi-cash"></i>
                        </button>

                      ` : ""}

                      <button class="btn btn-outline-dark"
                              data-action="history"
                              data-id="${esc(student.id)}"
                              title="Payment History">
                        <i class="bi bi-clock-history"></i>
                      </button>

                    </div>

                  </td>

                </tr>`;
            }).join("")}

          </tbody>

        </table>

      </div>
    `;
  }

  function render() {
    if (!$("courseScreen")) return;

    syncExpiredPaidStudents();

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

    confirmCourse(
      "Create New List",
      "Do you want to create this list?",
      `List name: ${name}`,
      () => {

        const newList = {
          id: uid(),
          name,
          createdAt: new Date().toISOString(),
          people: []
        };

        course().lists.push(newList);

        input.value = "";

        save();

        openList(newList.id);
      }
    );
  }

  function deleteList(id) {
    const list = findList(id);

    if (!list) return;

    confirmCourse(
      "Delete List",
      `Delete "${list.name}" and all its students?`,
      "This action cannot be undone.",
      () => {

        course().lists = course().lists.filter(
          item => item.id !== id
        );

        save();
      }
    );
  }

  function openList(id) {
    const list = findList(id);

    if (!list) return;

    activeListId = id;
    activeFilter = "all";
    courseEditMode = false;

    $("courseDashboard").classList.add("d-none");
    $("courseListPage").classList.remove("d-none");

    $("courseHomeBar").classList.remove("d-none");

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

    window.scrollTo({
      top: 0,
      behavior: "smooth"
    });
  }

  function backToLists() {
    activeListId = null;
    courseEditMode = false;

    $("courseListPage").classList.add("d-none");
    $("courseDashboard").classList.remove("d-none");

    $("courseHomeBar").classList.remove("d-none");

    renderDashboard();

    window.scrollTo({
      top: 0,
      behavior: "smooth"
    });
  }

  function renameCurrentList() {
    const list = findList(activeListId);

    if (!list) return;

    const name = prompt(
      "Enter new list name:",
      list.name
    );

    if (name === null) return;

    if (!name.trim()) {
      alert("List name cannot be empty.");
      return;
    }

    confirmCourse(
      "Rename List",
      "Do you want to change this list name?",
      `Old name: ${list.name}\nNew name: ${name.trim()}`,
      () => {

        list.name = name.trim();

        save();
      }
    );
  }

  /* =======================================================
     STUDENT FORMS
  ======================================================= */

  function studentForm(student = null) {
    if (!courseEditMode) return;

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
                   value="${esc(
                     student?.scadenza ||
                     student?.expiryDate ||
                     ""
                   )}">
          </div>

          <div class="mb-3">
            <label class="form-label">Payment Status</label>

            <select name="coursePaid" class="form-select">

              <option value="false" ${
                student?.coursePaid ? "" : "selected"
              }>
                UNPAID
              </option>

              <option value="true" ${
                student?.coursePaid ? "selected" : ""
              }>
                PAID
              </option>

            </select>
          </div>

          <button type="submit"
                  class="btn btn-primary w-100">

            <i class="bi bi-check-circle"></i>

            ${student ? "Update Student" : "Save Student"}

          </button>

        </form>
      `
    );
  }

  function saveStudentForm(event) {
    event.preventDefault();

    if (!courseEditMode) return;

    const form = event.target;

    if (form.id !== "courseStudentForm") return;

    const data = new FormData(form);

    const nome = String(
      data.get("nome") || ""
    ).trim();

    const cognome = String(
      data.get("cognome") || ""
    ).trim();

    const scadenza = String(
      data.get("scadenza") || ""
    );

    let coursePaid =
      data.get("coursePaid") === "true";

    if (
      !nome ||
      !cognome ||
      !dateValue(scadenza)
    ) {
      alert("Please enter a valid name and expiry date.");
      return;
    }

    if (daysLeft(scadenza) < 0) {
      coursePaid = false;
    }

    const isEdit = form.dataset.mode === "edit";
    const studentId = form.dataset.id;

    const details =
      `Name: ${nome} ${cognome}\n` +
      `Expiry Date: ${formatDate(scadenza)}\n` +
      `Payment: ${coursePaid ? "PAID" : "UNPAID"}`;

    confirmCourse(
      isEdit ? "Update Student" : "Save Student",
      `Confirm ${isEdit ? "updating" : "saving"} this student?`,
      details,
      () => {

        if (isEdit) {
          const found = findStudent(studentId);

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

      },
      "courseModal",
      () => bootstrap.Modal
        .getOrCreateInstance($("courseModal"))
        .show()
    );
  }

  function deleteStudent(id) {
    if (!courseEditMode) return;

    const found = findStudent(id);

    if (!found) return;

    const name =
      `${found.student.nome} ${found.student.cognome}`;

    confirmCourse(
      "Delete Student",
      `Do you want to delete ${name}?`,
      "The student's record will be removed from this list.",
      () => {

        found.list.people = found.list.people.filter(
          student => student.id !== id
        );

        save();
      }
    );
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

        <p>
          <strong>Expiry Date:</strong>
          ${esc(formatDate(s.scadenza || s.expiryDate))}
        </p>

        <p>
          <strong>Expiry Status:</strong>
          ${esc(expiry.label)}
        </p>

        <p>
          <strong>Payment:</strong>
          ${s.coursePaid && expiry.type !== "expired"
            ? "PAID"
            : "UNPAID"}
        </p>

        <p>
          <strong>List:</strong>
          ${esc(found.list.name)}
        </p>

        <p>
          <strong>Payment Records:</strong>
          ${(s.paymentHistory || []).length}
        </p>
      `
    );
  }

  /* =======================================================
     PAYMENT
     Expiry automatically increases by one month.
     If already expired, renewal starts from payment date.
  ======================================================= */

  function paymentForm(id) {
    if (!courseEditMode) return;

    const found = findStudent(id);
    if (!found) return;

    const student = found.student;

    const oldExpiry =
      student.scadenza ||
      student.expiryDate ||
      "";

    const paymentDate = dateString();

    const oldDate = dateValue(oldExpiry);
    const payDate = dateValue(paymentDate);

    const renewalBase =
      oldDate && oldDate >= payDate
        ? oldExpiry
        : paymentDate;

    const nextExpiry = addOneMonth(renewalBase);

    showModal(
      "Payment Record",
      `
        <form id="coursePaymentForm"
              data-id="${esc(id)}">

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
                   value="${paymentDate}"
                   required>
          </div>

          <div class="mb-3">
            <label class="form-label">Current Expiry Date</label>

            <input class="form-control"
                   value="${esc(formatDate(oldExpiry))}"
                   readonly>
          </div>

          <div class="mb-3">
            <label class="form-label">
              New Expiry Date (after payment)
            </label>

            <input class="form-control"
                   id="coursePreviewExpiry"
                   value="${esc(formatDate(nextExpiry))}"
                   readonly>
          </div>

          <button type="submit"
                  class="btn btn-success w-100">

            <i class="bi bi-cash-coin"></i>
            Save Payment

          </button>

        </form>
      `
    );

    const form = $("coursePaymentForm");

    form.addEventListener("change", event => {
      if (event.target.name !== "paymentDate") return;

      const selectedDate = dateValue(event.target.value);

      if (!selectedDate) return;

      const currentExpiry = dateValue(oldExpiry);

      const base =
        currentExpiry && currentExpiry >= selectedDate
          ? oldExpiry
          : event.target.value;

      $("coursePreviewExpiry").value =
        formatDate(addOneMonth(base));
    });
  }

  function savePayment(event) {
    event.preventDefault();

    if (!courseEditMode) return;

    const form = event.target;

    if (form.id !== "coursePaymentForm") return;

    const found = findStudent(form.dataset.id);

    if (!found) return;

    const data = new FormData(form);

    const amount = Number(data.get("amount"));

    const paymentDate = String(
      data.get("paymentDate") || ""
    );

    const student = found.student;

    const oldExpiry =
      student.scadenza ||
      student.expiryDate ||
      "";

    const selectedDate = dateValue(paymentDate);
    const currentExpiry = dateValue(oldExpiry);

    if (!Number.isFinite(amount) || amount <= 0) {
      alert("Enter a valid payment amount.");
      return;
    }

    if (!selectedDate) {
      alert("Enter a valid payment date.");
      return;
    }

    const renewalBase =
      currentExpiry && currentExpiry >= selectedDate
        ? oldExpiry
        : paymentDate;

    const newExpiry = addOneMonth(renewalBase);

    if (!newExpiry) {
      alert("Unable to calculate new expiry date.");
      return;
    }

    confirmCourse(
      "Confirm Payment",
      "Do you want to save this payment?",
      `Student: ${student.nome} ${student.cognome}\n` +
      `Amount: €${amount.toFixed(2)}\n` +
      `Payment Date: ${formatDate(paymentDate)}\n` +
      `Old Expiry: ${formatDate(oldExpiry)}\n` +
      `New Expiry: ${formatDate(newExpiry)}`,

      () => {

        if (!Array.isArray(student.paymentHistory)) {
          student.paymentHistory = [];
        }

        student.paymentHistory.push({
          id: uid(),
          amount,
          paymentDate,
          oldExpiry,
          newExpiry,
          createdAt: new Date().toISOString()
        });

        student.scadenza = newExpiry;
        student.expiryDate = newExpiry;
        student.coursePaid = true;

        closeModal();

        save();

        alert("Payment saved successfully.");

      },

      "courseModal",

      () => {
        bootstrap.Modal
          .getOrCreateInstance($("courseModal"))
          .show();
      }
    );
  }

  /* =======================================================
     PAYMENT HISTORY
  ======================================================= */

  function showHistory(id) {
    const found = findStudent(id);

    if (!found) return;

    const student = found.student;

    const history = [
      ...(student.paymentHistory || [])
    ].reverse();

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

                        <td>
                          ${esc(formatDate(payment.paymentDate))}
                        </td>

                        <td>
                          €${Number(payment.amount || 0).toFixed(2)}
                        </td>

                        <td>
                          ${esc(formatDate(payment.oldExpiry))}
                        </td>

                        <td>
                          ${esc(formatDate(payment.newExpiry))}
                        </td>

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
     MONTHLY PAYMENT REPORT
     Shows every payment date and amount separately.
  ======================================================= */

  function renderMonthlyReport(month) {
    const list = findList(activeListId);

    if (!list) return;

    const selectedMonth =
      /^\d{4}-\d{2}$/.test(month)
        ? month
        : dateString().slice(0, 7);

    const rows = (list.people || []).map(student => {

      const records = (
        student.paymentHistory || []
      ).filter(payment =>
        monthKey(payment.paymentDate) === selectedMonth
      ).sort((a, b) =>
        String(a.paymentDate).localeCompare(
          String(b.paymentDate)
        )
      );

      const total = records.reduce(
        (sum, payment) =>
          sum + (Number(payment.amount) || 0),
        0
      );

      return {
        student,
        records,
        total,
        paid: records.length > 0
      };
    });

    const paidRows = rows.filter(r => r.paid);

    const unpaidRows = rows.filter(r => !r.paid);

    const totalAmount = paidRows.reduce(
      (sum, row) => sum + row.total,
      0
    );

    $("courseModalBody").innerHTML = `

      <div class="mb-3">

        <label class="form-label fw-semibold">
          Select Report Month
        </label>

        <input type="month"
               id="courseReportMonth"
               class="form-control"
               value="${esc(selectedMonth)}">

      </div>

      <div class="course-report-summary">

        <div class="course-report-stat">
          <small>Paid Students</small>
          <strong class="text-success">
            ${paidRows.length}
          </strong>
        </div>

        <div class="course-report-stat">
          <small>Unpaid Students</small>
          <strong class="text-danger">
            ${unpaidRows.length}
          </strong>
        </div>

        <div class="course-report-stat">
          <small>Total Collected</small>
          <strong>
            €${totalAmount.toFixed(2)}
          </strong>
        </div>

      </div>

      <div class="table-responsive">

        <table class="table table-bordered table-sm
                      align-middle course-report-table">

          <thead class="table-light">

            <tr>
              <th>#</th>
              <th>Student</th>
              <th>Status</th>
              <th>Payment Details</th>
              <th>Total</th>
            </tr>

          </thead>

          <tbody>

            ${
              rows.length
                ? rows.map((row, index) => `

                    <tr>

                      <td>${index + 1}</td>

                      <td>
                        ${esc(row.student.nome)}
                        ${esc(row.student.cognome)}
                      </td>

                      <td>
                        <span class="badge ${
                          row.paid
                            ? "text-bg-success"
                            : "text-bg-danger"
                        }">
                          ${row.paid ? "PAID" : "UNPAID"}
                        </span>
                      </td>

                      <td>
                        ${
                          row.records.length
                            ? row.records.map(payment => `
                                <div class="mb-1">
                                  <strong>
                                    ${esc(formatDate(payment.paymentDate))}
                                  </strong>
                                  — €${Number(payment.amount || 0).toFixed(2)}
                                </div>
                              `).join("")
                            : "—"
                        }
                      </td>

                      <td>
                        ${
                          row.paid
                            ? "€" + row.total.toFixed(2)
                            : "—"
                        }
                      </td>

                    </tr>

                  `).join("")
                : `
                    <tr>
                      <td colspan="5"
                          class="text-center text-secondary">
                        No students in this list.
                      </td>
                    </tr>
                  `
            }

          </tbody>

          <tfoot>

            <tr>
              <th colspan="4" class="text-end">
                Monthly Total
              </th>

              <th>
                €${totalAmount.toFixed(2)}
              </th>
            </tr>

          </tfoot>

        </table>

      </div>

      <p class="small text-secondary mb-0">
        A student is marked PAID only if a payment record
        exists in the selected month. Previous or later
        months do not affect this report.
      </p>

    `;
  }

  function openMonthlyReport() {
    showModal("Monthly Payment Report", "");

    renderMonthlyReport(
      dateString().slice(0, 7)
    );
  }

  /* =======================================================
     MONTHLY FEE
  ======================================================= */

  function saveFee() {
    const fee = Number(
      $("courseMonthlyFee").value
    );

    if (!Number.isFinite(fee) || fee < 0) {
      alert("Enter a valid monthly fee.");
      return;
    }

    confirmCourse(
      "Save Monthly Fee",
      "Do you want to update the monthly fee?",
      `New Monthly Fee: €${fee.toFixed(2)}`,
      () => {

        course().monthlyFee = fee;

        save();
      }
    );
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

    for (const list of course()?.lists || []) {

      if (
        String(list.name || "")
          .toLowerCase()
          .includes(query)
      ) {
        results.push({
          type: "list",
          id: list.id,
          title: list.name,
          subtitle: `${(list.people || []).length} students`
        });
      }

      for (const student of list.people || []) {

        const name =
          `${student.nome || ""} ${student.cognome || ""}`
            .toLowerCase();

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
                  class="global-result text-start w-100"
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
     EVENT HANDLERS
  ======================================================= */

  function setupEvents() {
    const screen = $("courseScreen");

    if (!screen || screen.dataset.ready === "true") {
      return;
    }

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

    screen.addEventListener("change", event => {

      if (event.target.id === "courseReportMonth") {
        renderMonthlyReport(event.target.value);
      }

    });

    screen.addEventListener("click", event => {

      const filterButton =
        event.target.closest("[data-filter]");

      if (filterButton) {

        activeFilter = filterButton.dataset.filter;

        $("courseStudentFilter").value = activeFilter;

        document.querySelectorAll(
          "#courseScreen [data-filter]"
        ).forEach(button => {

          button.classList.toggle(
            "active",
            button.dataset.filter === activeFilter
          );

        });

        renderStudents();

        return;
      }

      const button =
        event.target.closest("[data-action]");

      if (!button) return;

      const action = button.dataset.action;
      const id = button.dataset.id;

      if (action === "home") {

        if (typeof window.goHome === "function") {
          window.goHome();
        }

        return;
      }

      if (action === "back-lists") {
        backToLists();
        return;
      }

      if (action === "open-list") {
        openList(id);
        return;
      }

      if (action === "delete-list") {
        deleteList(id);
        return;
      }

      if (action === "rename-current-list") {
        if (!activeListId) return;

        renameCurrentList();

        return;
      }

      if (action === "toggle-edit") {

        if (!activeListId || courseEditMode) return;

        confirmCourse(
          "Enable Edit Mode",
          "Do you want to enable Edit Mode?",
          "You will be able to add, edit, delete students and record payments.",
          () => {

            courseEditMode = true;

            renderStudents();
          }
        );

        return;
      }

      if (action === "switch-view") {

        if (!courseEditMode) return;

        confirmCourse(
          "Return to View Mode",
          "Finish editing and return to View Mode?",
          "You will no longer be able to change student records.",
          () => {

            courseEditMode = false;

            renderStudents();
          }
        );

        return;
      }

      if (
        !courseEditMode &&
        [
          "add-student",
          "edit-student",
          "delete-student",
          "payment"
        ].includes(action)
      ) {
        return;
      }

      if (action === "add-student") {
        studentForm();
        return;
      }

      if (action === "edit-student") {

        const found = findStudent(id);

        if (found) {
          studentForm(found.student);
        }

        return;
      }

      if (action === "delete-student") {
        deleteStudent(id);
        return;
      }

      if (action === "view-student") {
        viewStudent(id);
        return;
      }

      if (action === "payment") {
        paymentForm(id);
        return;
      }

      if (action === "history") {
        showHistory(id);
        return;
      }

      if (action === "monthly-report") {
        openMonthlyReport();
        return;
      }

      if (action === "save-fee") {
        saveFee();
        return;
      }

      if (action === "open-search-student") {

        openList(button.dataset.listId);

        setTimeout(() => {
          viewStudent(id);
        }, 100);

        return;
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
    courseEditMode = false;

    $("courseHomeBar")?.classList.remove("d-none");
    $("courseDashboard")?.classList.remove("d-none");
    $("courseListPage")?.classList.add("d-none");

    render();

    window.scrollTo({
      top: 0,
      behavior: "smooth"
    });
  }

  const originalOpenDepartment = window.openDepartment;

  if (typeof originalOpenDepartment === "function") {

    window.openDepartment = function(type) {

      if (String(type).toLowerCase() === "course") {
        showCourse();
        return;
      }

      $("courseScreen")?.classList.add("d-none");

      return originalOpenDepartment.apply(
        this,
        arguments
      );
    };
  }

  const originalGoHome = window.goHome;

  if (typeof originalGoHome === "function") {

    window.goHome = function() {

      $("courseScreen")?.classList.add("d-none");

      return originalGoHome.apply(
        this,
        arguments
      );
    };
  }

  const originalReplaceDatabase =
    window.replaceAppDatabase;

  if (typeof originalReplaceDatabase === "function") {

    window.replaceAppDatabase = function(data) {

      originalReplaceDatabase.apply(
        this,
        arguments
      );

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
