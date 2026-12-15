import re
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Literal, Optional

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field, field_validator

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / "tasks.db"
STATIC_DIR = BASE_DIR / "static"


class TaskCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    title: str = Field(min_length=1, max_length=256)
    priority: Literal["low", "medium", "high"] = "medium"
    description: str = Field(default="", max_length=256)
    deadline: Optional[str] = Field(default=None, max_length=64)
    category: Optional[str] = Field(default=None, max_length=50)

    @field_validator("deadline")
    @classmethod
    def check_deadline(cls, value):
        if value is None or value == "":
            return None
        try:
            parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError:
            raise ValueError("deadline must be an ISO 8601 date-time")
        if parsed.tzinfo is None:
            raise ValueError("deadline must include a timezone")
        return parsed.astimezone(timezone.utc).isoformat()


class TaskEdit(TaskCreate):
    pass


app = FastAPI()

app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost"])


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    if not request.url.path.startswith(("/docs", "/redoc", "/openapi.json")):
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; base-uri 'none'; "
            "form-action 'self'; frame-ancestors 'none'"
        )
    return response


def get_db_connection():
    connect = sqlite3.connect(DB_PATH)
    connect.row_factory = sqlite3.Row
    return connect


@contextmanager
def db():
    connect = get_db_connection()
    try:
        yield connect
        connect.commit()
    except Exception:
        connect.rollback()
        raise
    finally:
        connect.close()


def now_iso():
    return datetime.now(timezone.utc).isoformat()


def clean_category(category_name):
    return (category_name or "").lower().strip() or None


def init_db():
    with db() as connect:
        connect.execute("""
            CREATE TABLE IF NOT EXISTS tasks(
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                priority TEXT DEFAULT 'medium',
                description TEXT DEFAULT '',
                is_completed BOOLEAN DEFAULT 0)""")


IDENTIFIER = re.compile(r"^[a-z_]+$")
DEFINITION = re.compile(r"^(TEXT|INTEGER|BOOLEAN)( DEFAULT (NULL|0|1|''))?$")


def check_add_column(column_name, column_definition):
    if not IDENTIFIER.match(column_name) or not DEFINITION.match(column_definition):
        raise ValueError("Unsafe column definition")
    with db() as connect:
        existing = [row["name"] for row in connect.execute("PRAGMA table_info(tasks)")]
        if column_name not in existing:
            connect.execute(f"ALTER TABLE tasks ADD COLUMN {column_name} {column_definition}")


def upd_dates():
    with db() as connect:
        connect.execute(
            "UPDATE tasks SET date_created=? WHERE date_created IS NULL", (now_iso(),)
        )


init_db()
check_add_column("is_pinned", "BOOLEAN DEFAULT 0")
check_add_column("pinned_at", "TEXT DEFAULT NULL")
check_add_column("date_created", "TEXT DEFAULT NULL")
check_add_column("date_completed", "TEXT DEFAULT NULL")
check_add_column("deadline", "TEXT DEFAULT NULL")
check_add_column("category", "TEXT DEFAULT NULL")
upd_dates()


def ensure_found(cursor):
    if cursor.rowcount == 0:
        raise HTTPException(status_code=404, detail="Task not found")


@app.get("/api/tasks")
def get_tasks():
    with db() as connect:
        rows = connect.execute("SELECT * FROM tasks").fetchall()
    return [dict(row) for row in rows]


@app.post("/api/tasks")
def create_task(task: TaskCreate):
    with db() as connect:
        connect.execute(
            """INSERT INTO tasks (title, priority, description, deadline, date_created, category)
               VALUES (?, ?, ?, ?, ?, ?)""",
            (task.title, task.priority, task.description, task.deadline,
             now_iso(), clean_category(task.category)),
        )
    return {"message": "Task created successfully."}


@app.delete("/api/tasks/{task_id}")
def delete_task(task_id: int):
    with db() as connect:
        cursor = connect.execute("DELETE FROM tasks WHERE id=?", (task_id,))
        ensure_found(cursor)
    return {"message": "Task deleted successfully."}


@app.patch("/api/tasks/{task_id}/complete")
def toggle_task_complete(task_id: int):
    with db() as connect:
        cursor = connect.execute(
            """UPDATE tasks
               SET is_completed = NOT is_completed,
                   date_completed = CASE WHEN is_completed = 1 THEN NULL ELSE ? END
               WHERE id=?""",
            (now_iso(), task_id),
        )
        ensure_found(cursor)
    return {"message": "Task status updated successfully"}


@app.patch("/api/tasks/{task_id}/pin")
def toggle_pin_task(task_id: int):
    with db() as connect:
        cursor = connect.execute(
            """UPDATE tasks
               SET is_pinned = NOT is_pinned,
                   pinned_at = CASE WHEN is_pinned = 1 THEN NULL ELSE ? END
               WHERE id=?""",
            (now_iso(), task_id),
        )
        ensure_found(cursor)
    return {"message": "Task pin status updated successfully"}


@app.put("/api/tasks/{task_id}")
def edit_task(task_id: int, task: TaskEdit):
    with db() as connect:
        cursor = connect.execute(
            """UPDATE tasks
               SET title = ?, priority = ?, description = ?, deadline = ?, category = ?
               WHERE id=?""",
            (task.title, task.priority, task.description, task.deadline,
             clean_category(task.category), task_id),
        )
        ensure_found(cursor)
    return {"message": "Task updated successfully"}




# The page is served ONLY from the static folder (never from the project root).
# This block must stay at the very end of the file, after all /api routes.
if STATIC_DIR.is_dir():
    app.mount("/", StaticFiles(directory=STATIC_DIR, html=True), name="static")