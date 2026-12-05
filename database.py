
import os
import sqlite3
from werkzeug.security import generate_password_hash

DATABASE = os.environ.get("DATABASE_PATH", "attendance.db")


def get_db():
    connection = sqlite3.connect(DATABASE)
    connection.row_factory = sqlite3.Row
    return connection


def initialize_database():
    db = get_db()

    db.execute("""
        CREATE TABLE IF NOT EXISTS admins (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE NOT NULL,
            password TEXT NOT NULL
        )
    """)

    db.execute("""
        CREATE TABLE IF NOT EXISTS students (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            reg TEXT UNIQUE NOT NULL,
            name TEXT NOT NULL,
            department TEXT NOT NULL,
            year TEXT NOT NULL,
            section TEXT NOT NULL
        )
    """)

    db.execute("""
        CREATE TABLE IF NOT EXISTS attendance (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            reg TEXT NOT NULL,
            date TEXT NOT NULL,
            status TEXT NOT NULL CHECK(status IN ('Present', 'Absent')),
            UNIQUE(reg, date),
            FOREIGN KEY(reg) REFERENCES students(reg) ON DELETE CASCADE
        )
    """)

    username = os.environ.get("ADMIN_USERNAME", "admin")
    password = os.environ.get("ADMIN_PASSWORD")

    if not password:
        raise RuntimeError(
            "Set the ADMIN_PASSWORD environment variable before starting."
        )

    existing = db.execute(
        "SELECT id FROM admins WHERE username = ?",
        (username,)
    ).fetchone()

    if existing is None:
        db.execute(
            "INSERT INTO admins (username, password) VALUES (?, ?)",
            (username, generate_password_hash(password))
        )

    db.commit()
    db.close()
