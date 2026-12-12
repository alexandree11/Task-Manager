from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field, ConfigDict, field_validator
from datetime import datetime, timezone
from typing import Optional, Literal
import sqlite3

class TaskCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    title: str = Field(min_length=1, max_length=256)
    priority: Literal["low","medium","high"] = "medium"
    description: str = Field(max_length=256)
    deadline: Optional[str] = None
    @field_validator("deadline")
    @classmethod
    def check_deadline(cls, value):
        if value is None:
            return value
        datetime.fromisoformat(value)
        return value
    category: Optional[str] = Field(min_length=1, max_length=256)

class TaskEdit(TaskCreate):
    pass

app = FastAPI()

def get_db_connection():
    connect = sqlite3.connect("tasks.db")
    connect.row_factory = sqlite3.Row
    return connect

def init_db():
    with get_db_connection() as connect:
        connect.execute("""
            CREATE TABLE IF NOT EXISTS tasks(
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                priority TEXT DEFAULT 'medium',
                description TEXT DEFAULT '',
                is_completed BOOLEAN DEFAULT 0)""")
    connect.close()

def check_add_column(column_name, column_definition):
    connect = get_db_connection()
    column_rows = connect.execute('PRAGMA table_info(tasks)')
    existing_columns = []
    for column_row in column_rows:
        existing_columns.append(column_row["name"])
    if column_name not in existing_columns:
        connect.execute(f"ALTER TABLE tasks ADD COLUMN {column_name} {column_definition}")
    connect.commit()
    connect.close()

def upd_dates():
    timenow = datetime.now(timezone.utc).isoformat()
    connect = get_db_connection()
    connect.execute("""
        UPDATE tasks 
        SET date_created=? 
        WHERE date_created IS NULL
        """,(timenow,))
    connect.commit()
    connect.close()

def clean_category(category_name):
    return (category_name or "").lower().strip() or None

init_db()
check_add_column('is_pinned','BOOLEAN DEFAULT 0')
check_add_column('pinned_at','TEXT DEFAULT NULL')
check_add_column('date_created', 'TEXT DEFAULT NULL')
check_add_column('date_completed', 'TEXT DEFAULT NULL')
check_add_column('deadline', 'TEXT DEFAULT NULL')
check_add_column('category', 'TEXT DEFAULT NULL')
upd_dates()

@app.get("/api/tasks")
def get_tasks():
    connect = get_db_connection()
    tasks = connect.execute('SELECT * FROM tasks').fetchall()
    connect.close()
    return [dict(task) for task in tasks]

@app.post("/api/tasks")
def create_task(task: TaskCreate):
    timenow = datetime.now(timezone.utc).isoformat()
    connect = get_db_connection()
    try:
        connect.execute("""
            INSERT INTO tasks (title, priority, description, deadline, date_created, category) 
            VALUES (?, ?, ?, ?, ?, ?)
            """, (task.title, task.priority, task.description, task.deadline, timenow, clean_category(task.category)))
        connect.commit()
    finally:
        connect.close()
    return {"message": "Task created successfully."}

@app.delete("/api/tasks/{task_id}")
def delete_task(task_id: int):
    connect = get_db_connection()
    try:
        cursor = connect.cursor()
        cursor.execute("""
            DELETE FROM tasks 
            WHERE id=?
            """, (task_id,))
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Task not found")
        connect.commit()
    finally:
        connect.close()
    return {"message": "Task deleted successfully."}

@app.patch("/api/tasks/{task_id}/complete")
def toggle_task_complete(task_id: int):
    timenow = datetime.now(timezone.utc).isoformat()
    connect = get_db_connection()
    try:
        cursor = connect.cursor()
        cursor.execute("""
            UPDATE tasks 
            SET is_completed = NOT is_completed, 
                date_completed = CASE WHEN is_completed = 1 THEN NULL ELSE ? END 
            WHERE id=?
            """, (timenow, task_id))
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Task not found")
        connect.commit()
    finally:
        connect.close()
    return {"message": "Task status updated successfully"}

@app.patch("/api/tasks/{task_id}/pin")
def toggle_pin_task(task_id: int):
    timenow = datetime.now(timezone.utc).isoformat()
    connect = get_db_connection()
    try:
        cursor = connect.cursor()
        cursor.execute("""
            UPDATE tasks 
            SET is_pinned = NOT is_pinned, 
                pinned_at = CASE WHEN is_pinned = 1 THEN NULL ELSE ? END 
            WHERE id=?
            """,(timenow, task_id))
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Task not found")
        connect.commit()
    finally:
        connect.close()
    return {"message": "Task pin status updated successfully"}

@app.put("/api/tasks/{task_id}")
def edit_task(task: TaskEdit, task_id: int):
    connect = get_db_connection()
    try:
        cursor = connect.cursor()
        cursor.execute("""
        UPDATE tasks
        SET title = ?, 
            priority = ?, 
            description = ?, 
            deadline = ?,
            category = ?
        WHERE id=?
        """, (task.title, task.priority, task.description, task.deadline, clean_category(task.category), task_id))
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Task not found")
        connect.commit()
    finally:
        connect.close()
    return {"message": "Task updated successfully"}