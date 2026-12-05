
let students = JSON.parse(localStorage.getItem("students")) || [];
let attendance = JSON.parse(localStorage.getItem("attendance")) || {};

function persist() {
    localStorage.setItem("students", JSON.stringify(students));
    localStorage.setItem("attendance", JSON.stringify(attendance));
}

function login() {
    const user = document.getElementById("username").value;
    const pass = document.getElementById("password").value;

    if (user === "admin" && pass === "admin123") {
        document.getElementById("loginPage").classList.add("hidden");
        document.getElementById("app").classList.remove("hidden");
        initialize();
    } else {
        document.getElementById("loginError").textContent =
            "Invalid username or password!";
    }
}

function logout() {
    document.getElementById("app").classList.add("hidden");
    document.getElementById("loginPage").classList.remove("hidden");
    document.getElementById("password").value = "";
}

function showPage(page) {
    document.querySelectorAll(".page").forEach(p => p.classList.add("hidden"));
    document.getElementById(page).classList.remove("hidden");

    const titles = {
        dashboard: "Dashboard",
        students: "Student Management",
        attendance: "Attendance Management",
        reports: "Attendance Reports"
    };

    document.getElementById("pageTitle").textContent = titles[page];

    if (page === "dashboard") updateDashboard();
    if (page === "students") renderStudents();
    if (page === "reports") renderReports();
}

function initialize() {
    const dateInput = document.getElementById("attendanceDate");
    if (!dateInput.value) dateInput.value = new Date().toLocaleDateString("en-CA");
    updateDashboard();
    renderStudents();
}

document.getElementById("studentForm").addEventListener("submit", function(e) {
    e.preventDefault();

    const reg = document.getElementById("regNo").value.trim();
    const name = document.getElementById("studentName").value.trim();

    if (students.some(s => s.reg === reg)) {
        alert("Register number already exists!");
        return;
    }

    students.push({
        reg,
        name,
        department: document.getElementById("department").value.trim(),
        year: document.getElementById("year").value,
        section: document.getElementById("section").value.trim()
    });

    persist();
    this.reset();
    renderStudents();
    updateDashboard();
    alert("Student registered successfully!");
});

function renderStudents() {
    const search = document.getElementById("studentSearch").value.toLowerCase();

    document.getElementById("studentTable").innerHTML =
        students.filter(s =>
            (s.name + s.reg + s.department).toLowerCase().includes(search)
        ).map(s => `
            <tr>
                <td>${escapeHTML(s.reg)}</td>
                <td>${escapeHTML(s.name)}</td>
                <td>${escapeHTML(s.department)}</td>
                <td>${escapeHTML(s.year)}</td>
                <td>${escapeHTML(s.section)}</td>
                <td><button onclick="deleteStudent('${encodeURIComponent(s.reg)}')">Delete</button></td>
            </tr>
        `).join("");
}

function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}

function deleteStudent(reg) {
    reg = decodeURIComponent(reg);
    if (!confirm("Delete this student and their attendance history?")) return;

    students = students.filter(s => s.reg !== reg);

    Object.keys(attendance).forEach(date => {
        delete attendance[date][reg];
        if (Object.keys(attendance[date]).length === 0) delete attendance[date];
    });

    persist();
    renderStudents();
    updateDashboard();
}

function loadAttendance() {
    const date = document.getElementById("attendanceDate").value;
    if (!date) return alert("Please select a date!");

    document.getElementById("attendanceTable").innerHTML = students.map(s => {
        const status = attendance[date]?.[s.reg] || "Present";

        return `
            <tr>
                <td>${escapeHTML(s.reg)}</td>
                <td>${escapeHTML(s.name)}</td>
                <td>
                    <select id="status-${encodeURIComponent(s.reg)}">
                        <option value="Present" ${status === "Present" ? "selected" : ""}>Present</option>
                        <option value="Absent" ${status === "Absent" ? "selected" : ""}>Absent</option>
                    </select>
                </td>
            </tr>
        `;
    }).join("");
}

function saveAttendance() {
    const date = document.getElementById("attendanceDate").value;
    if (!date) return alert("Select a date first!");

    const records = {};

    students.forEach(s => {
        const input = document.getElementById("status-" + encodeURIComponent(s.reg));
        if (input) records[s.reg] = input.value;
    });

    if (Object.keys(records).length === 0) {
        return alert("No students available to mark!");
    }

    attendance[date] = records;
    persist();
    updateDashboard();
    alert("Attendance saved successfully!");
}

function updateDashboard() {
    const today = new Date().toLocaleDateString("en-CA");
    const records = attendance[today] || {};

    const present = Object.values(records).filter(v => v === "Present").length;
    const absent = Object.values(records).filter(v => v === "Absent").length;

    document.getElementById("totalStudents").textContent = students.length;
    document.getElementById("presentCount").textContent = present;
    document.getElementById("absentCount").textContent = absent;

    const marked = present + absent;
    document.getElementById("attendanceRate").textContent =
        marked ? Math.round(present / marked * 100) + "%" : "0%";
}

function calculateReport(reg) {
    let present = 0;
    let absent = 0;

    Object.values(attendance).forEach(day => {
        if (day[reg] === "Present") present++;
        if (day[reg] === "Absent") absent++;
    });

    const total = present + absent;

    return {
        present,
        absent,
        percentage: total ? (present / total * 100).toFixed(1) : "0.0"
    };
}

function renderReports() {
    document.getElementById("reportTable").innerHTML = students.map(s => {
        const r = calculateReport(s.reg);

        return `
            <tr>
                <td>${escapeHTML(s.reg)}</td>
                <td>${escapeHTML(s.name)}</td>
                <td class="status-present">${r.present}</td>
                <td class="status-absent">${r.absent}</td>
                <td>${r.percentage}%</td>
            </tr>
        `;
    }).join("");
}

function downloadReport() {
    const rows = [
        ["Register Number", "Name", "Department", "Present", "Absent", "Percentage"]
    ];

    students.forEach(s => {
        const r = calculateReport(s.reg);
        rows.push([
            s.reg, s.name, s.department,
            r.present, r.absent, r.percentage + "%"
        ]);
    });

    const csv = rows.map(row =>
        row.map(value => '"' + String(value).replace(/"/g, '""') + '"').join(",")
    ).join("\n");

    const blob = new Blob(["\uFEFF" + csv], {
        type: "text/csv;charset=utf-8;"
    });

    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "attendance-report.csv";
    a.click();
    URL.revokeObjectURL(url);
}
