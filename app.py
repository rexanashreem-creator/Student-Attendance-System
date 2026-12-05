
import os
import re
import sqlite3
from datetime import date, datetime, timedelta, timezone
from functools import wraps

import jwt
from flask import Flask, request, jsonify
from flask_cors import CORS
from werkzeug.security import check_password_hash

from database import get_db, initialize_database

app = Flask(__name__)

app.config["SECRET_KEY"] = os.environ.get("JWT_SECRET")

if not app.config["SECRET_KEY"]:
    raise RuntimeError("Set the JWT_SECRET environment variable.")

allowed_origins = os.environ.get("CORS_ORIGINS", "*").split(",")

CORS(
    app,
    resources={r"/api/*": {"origins": allowed_origins}},
    allow_headers=["Content-Type", "Authorization"],
    methods=["GET", "POST", "DELETE", "OPTIONS"]
)

initialize_database()


def error(message, status=400):
    return jsonify({"error": message}), status


def token_required(function):
    @wraps(function)
    def wrapper(*args, **kwargs):
        authorization = request.headers.get("Authorization", "")

        if not authorization.startswith("Bearer "):
            return error("Authentication required", 401)

        token = authorization.split(" ", 1)[1]

        try:
            payload = jwt.decode(
                token,
                app.config["SECRET_KEY"],
                algorithms=["HS256"]
            )
            request.admin_username = payload["username"]

        except jwt.ExpiredSignatureError:
            return error("Session expired. Please login again.", 401)

        except jwt.InvalidTokenError:
            return error("Invalid authentication token", 401)

        return function(*args, **kwargs)

    return wrapper


def valid_date(value):
    try:
        datetime.strptime(value, "%Y-%m-%d")
        return True
    except (ValueError, TypeError):
        return False


@app.route("/api/health", methods=["GET"])
def health():
    return jsonify({
        "message": "Student Attendance Backend is running",
        "status": "success"
    })


@app.route("/api/login", methods=["POST"])
def login():
    data = request.get_json(silent=True) or {}

    username = data.get("username", "")
    password = data.get("password", "")

    if not isinstance(username, str) or not isinstance(password, str):
        return error("Invalid login details")

    db = get_db()
    admin = db.execute(
        "SELECT * FROM admins WHERE username = ?",
        (username,)
    ).fetchone()
    db.close()

    if not admin or not check_password_hash(admin["password"], password):
        return error("Invalid username or password", 401)

    token = jwt.encode(
        {
            "username": username,
            "exp": datetime.now(timezone.utc) + timedelta(hours=8)
        },
        app.config["SECRET_KEY"],
        algorithm="HS256"
    )

    return jsonify({
        "message": "Login successful",
        "token": token,
        "username": username
    })


@app.route("/api/students", methods=["GET"])
@token_required
def get_students():
    db = get_db()
    students = db.execute(
        "SELECT * FROM students ORDER BY name"
    ).fetchall()
    db.close()

    return jsonify([dict(student) for student in students])


@app.route("/api/students", methods=["POST"])
@token_required
def add_student():
    data = request.get_json(silent=True) or {}

    fields = ["reg", "name", "department", "year", "section"]

    if any(
        not isinstance(data.get(field), str)
        or not data[field].strip()
        for field in fields
    ):
        return error("All student fields are required")

    student = {field: data[field].strip() for field in fields}

    if len(student["reg"]) > 50 or len(student["name"]) > 100:
        return error("Student information is too long")

    db = get_db()

    try:
        db.execute("""
            INSERT INTO students
            (reg, name, department, year, section)
            VALUES (?, ?, ?, ?, ?)
        """, tuple(student[field] for field in fields))

        db.commit()

    except sqlite3.IntegrityError:
        db.close()
        return error("Register number already exists", 409)

    db.close()

    return jsonify({
        "message": "Student registered successfully",
        "student": student
    }), 201


@app.route("/api/students/<reg>", methods=["DELETE"])
@token_required
def delete_student(reg):
    db = get_db()

    db.execute("PRAGMA foreign_keys = ON")

    cursor = db.execute(
        "DELETE FROM students WHERE reg = ?",
        (reg,)
    )

    db.commit()
    deleted = cursor.rowcount
    db.close()

    if not deleted:
        return error("Student not found", 404)

    return jsonify({"message": "Student deleted successfully"})


@app.route("/api/attendance", methods=["GET"])
@token_required
def get_attendance():
    selected_date = request.args.get("date", "")

    if not valid_date(selected_date):
        return error("Enter date in YYYY-MM-DD format")

    db = get_db()

    records = db.execute("""
        SELECT s.reg, s.name, a.status
        FROM students s
        LEFT JOIN attendance a
        ON s.reg = a.reg AND a.date = ?
        ORDER BY s.name
    """, (selected_date,)).fetchall()

    db.close()

    return jsonify([dict(record) for record in records])


@app.route("/api/attendance", methods=["POST"])
@token_required
def save_attendance():
    data = request.get_json(silent=True) or {}

    selected_date = data.get("date")
    records = data.get("records")

    if not valid_date(selected_date):
        return error("Invalid attendance date")

    if not isinstance(records, list) or not records:
        return error("Attendance records are required")

    db = get_db()

    try:
        for record in records:
            if not isinstance(record, dict):
                db.rollback()
                return error("Invalid attendance record")

            reg = record.get("reg")
            status = record.get("status")

            if not isinstance(reg, str) or status not in ("Present", "Absent"):
                db.rollback()
                return error("Invalid student or attendance status")

            student = db.execute(
                "SELECT reg FROM students WHERE reg = ?",
                (reg,)
            ).fetchone()

            if not student:
                db.rollback()
                return error("Student not found: " + reg)

            db.execute("""
                INSERT INTO attendance (reg, date, status)
                VALUES (?, ?, ?)
                ON CONFLICT(reg, date)
                DO UPDATE SET status = excluded.status
            """, (reg, selected_date, status))

        db.commit()

    except sqlite3.Error:
        db.rollback()
        db.close()
        return error("Unable to save attendance", 500)

    db.close()

    return jsonify({"message": "Attendance saved successfully"})


@app.route("/api/reports", methods=["GET"])
@token_required
def reports():
    db = get_db()

    records = db.execute("""
        SELECT
            s.reg,
            s.name,
            s.department,
            COUNT(a.id) AS total,
            SUM(CASE WHEN a.status = 'Present' THEN 1 ELSE 0 END) AS present,
            SUM(CASE WHEN a.status = 'Absent' THEN 1 ELSE 0 END) AS absent
        FROM students s
        LEFT JOIN attendance a ON s.reg = a.reg
        GROUP BY s.reg, s.name, s.department
        ORDER BY s.name
    """).fetchall()

    db.close()

    result = []

    for record in records:
        item = dict(record)
        total = item["total"] or 0
        present = item["present"] or 0

        item["percentage"] = round(
            (present / total * 100) if total else 0, 1
        )

        result.append(item)

    return jsonify(result)


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", 5000)))
