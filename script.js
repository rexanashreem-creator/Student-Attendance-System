
const API_BASE = "https://student-attendance-system-2-varl.onrender.com";

let students = [];
let token = localStorage.getItem("attendanceToken") || "";

// Connect to Flask backend
async function apiRequest(endpoint, options = {}) {
    const headers = {
        ...(options.headers || {})
    };

    if (token) {
        headers.Authorization = `Bearer ${token}`;
    }

    if (options.body) {
        headers["Content-Type"] = "application/json";
    }

    const response = await fetch(API_BASE + endpoint, {
        ...options,
        headers
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
        if (response.status === 401 && token) {
            token = "";
            localStorage.removeItem("attendanceToken");
        }

        throw new Error(data.error || "Something went wrong");
    }

    return data;
}

// ADMIN LOGIN
async function login() {
    const user = document.getElementById("username").value.trim();
    const pass = document.getElementById("password").value;

    const errorBox = document.getElementById("loginError");
    errorBox.textContent = "";

    try {
        const data = await apiRequest("/api/login", {
            method: "POST",
            body: JSON.stringify({
                username: user,
                password: pass
            })
        });

        token = data.token;
        localStorage.setItem("attendanceToken", token);

        document.getElementById("loginPage").classList.add("hidden");
        document.getElementById("app").classList.remove("hidden");

        await initialize();

    } catch (error) {
        errorBox.textContent = error.message;
    }
}

// LOGOUT
function logout() {
    token = "";
    localStorage.removeItem("attendanceToken");

    document.getElementById("app").classList.add("hidden");
    document.getElementById("loginPage").classList.remove("hidden");
    document.getElementById("password").value = "";
}

// INITIALIZE APPLICATION
async function initialize() {
    const dateInput = document.getElementById("attendanceDate");

    if (!dateInput.value) {
        dateInput.value = new Date().toLocaleDateString("en-CA");
    }

    await fetchStudents();
    renderStudents();
    await updateDashboard();
}

// FETCH STUDENTS
async function fetchStudents() {
    students = await apiRequest("/api/students");
}

// PAGE NAVIGATION
async function showPage(page) {
    document.querySelectorAll(".page").forEach(p => {
        p.classList.add("hidden");
    });

    document.getElementById(page).classList.remove("hidden");

    const titles = {
        dashboard: "Dashboard",
        students: "Student Management",
        attendance: "Attendance Management",
        reports: "Attendance Reports"
    };

    document.getElementById("pageTitle").textContent = titles[page];

    try {
        if (page === "dashboard") {
            await updateDashboard();
        }

        if (page === "students") {
            await fetchStudents();
            renderStudents();
        }

        if (page === "attendance") {
            await fetchStudents();
        }

        if (page === "reports") {
            await renderReports();
        }
    } catch (error) {
        alert(error.message);
    }
}

// ADD STUDENT
document.getElementById("studentForm").addEventListener("submit", async function(e) {
    e.preventDefault();

    const student = {
        reg: document.getElementById("regNo").value.trim(),
        name: document.getElementById("studentName").value.trim(),
        department: document.getElementById("department").value.trim(),
        year: document.getElementById("year").value,
        section: document.getElementById("section").value.trim()
    };

    try {
        const data = await apiRequest("/api/students", {
            method: "POST",
            body: JSON.stringify(student)
        });

        alert(data.message);

        this.reset();

        await fetchStudents();
        renderStudents();
        await updateDashboard();

    } catch (error) {
        alert(error.message);
    }
});

// DISPLAY STUDENTS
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
                <td>
                    <button onclick="deleteStudent('${encodeURIComponent(s.reg).replace(/'/g, "%27")}')">
                        Delete
                    </button>
                </td>
            </tr>
        `).join("");
}

// HTML SECURITY
function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}

// DELETE STUDENT
async function deleteStudent(reg) {
    reg = decodeURIComponent(reg);

    if (!confirm("Delete this student and their attendance history?")) {
        return;
    }

    try {
        const data = await apiRequest(
            "/api/students/" + encodeURIComponent(reg),
            { method: "DELETE" }
        );

        alert(data.message);

        await fetchStudents();
        renderStudents();
        await updateDashboard();

    } catch (error) {
        alert(error.message);
    }
}

// LOAD ATTENDANCE
async function loadAttendance() {
    const date = document.getElementById("attendanceDate").value;

    if (!date) {
        return alert("Please select a date!");
    }

    try {
        await fetchStudents();

        const records = await apiRequest(
            "/api/attendance?date=" + encodeURIComponent(date)
        );

        document.getElementById("attendanceTable").innerHTML =
            records.map(s => {
                const status = s.status || "Present";

                return `
                    <tr>
                        <td>${escapeHTML(s.reg)}</td>
                        <td>${escapeHTML(s.name)}</td>
                        <td>
                            <select id="status-${encodeURIComponent(s.reg)}">
                                <option value="Present" ${status === "Present" ? "selected" : ""}>
                                    Present
                                </option>
                                <option value="Absent" ${status === "Absent" ? "selected" : ""}>
                                    Absent
                                </option>
                            </select>
                        </td>
                    </tr>
                `;
            }).join("");

    } catch (error) {
        alert(error.message);
    }
}

// SAVE ATTENDANCE
async function saveAttendance() {
    const date = document.getElementById("attendanceDate").value;

    if (!date) {
        return alert("Select a date first!");
    }

    const records = [];

    students.forEach(s => {
        const input = document.getElementById(
            "status-" + encodeURIComponent(s.reg)
        );

        if (input) {
            records.push({
                reg: s.reg,
                status: input.value
            });
        }
    });

    if (records.length === 0) {
        return alert("Load students before saving attendance!");
    }

    try {
        const data = await apiRequest("/api/attendance", {
            method: "POST",
            body: JSON.stringify({
                date: date,
                records: records
            })
        });

        alert(data.message);

        await updateDashboard();

    } catch (error) {
        alert(error.message);
    }
}

// UPDATE DASHBOARD
async function updateDashboard() {
    const today = new Date().toLocaleDateString("en-CA");

    const records = await apiRequest(
        "/api/attendance?date=" + today
    );

    const present = records.filter(
        r => r.status === "Present"
    ).length;

    const absent = records.filter(
        r => r.status === "Absent"
    ).length;

    document.getElementById("totalStudents").textContent = students.length;
    document.getElementById("presentCount").textContent = present;
    document.getElementById("absentCount").textContent = absent;

    const marked = present + absent;

    document.getElementById("attendanceRate").textContent =
        marked ? Math.round(present / marked * 100) + "%" : "0%";
}

// ATTENDANCE REPORTS
async function renderReports() {
    const reports = await apiRequest("/api/reports");

    document.getElementById("reportTable").innerHTML =
        reports.map(s => `
            <tr>
                <td>${escapeHTML(s.reg)}</td>
                <td>${escapeHTML(s.name)}</td>
                <td class="status-present">${s.present || 0}</td>
                <td class="status-absent">${s.absent || 0}</td>
                <td>${s.percentage || 0}%</td>
            </tr>
        `).join("");
}

// DOWNLOAD CSV REPORT
async function downloadReport() {
    try {
        const reports = await apiRequest("/api/reports");

        const rows = [
            ["Register Number", "Name", "Department", "Present", "Absent", "Percentage"]
        ];

        reports.forEach(s => {
            rows.push([
                s.reg,
                s.name,
                s.department,
                s.present || 0,
                s.absent || 0,
                (s.percentage || 0) + "%"
            ]);
        });

        const csv = rows.map(row =>
            row.map(value =>
                '"' + String(value).replace(/"/g, '""') + '"'
            ).join(",")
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

    } catch (error) {
        alert(error.message);
    }
}

// RESTORE EXISTING LOGIN SESSION
if (token) {
    document.getElementById("loginPage").classList.add("hidden");
    document.getElementById("app").classList.remove("hidden");

    initialize().catch(error => {
        logout();
        document.getElementById("loginError").textContent =
            "Session expired. Please login again.";
    });
}
