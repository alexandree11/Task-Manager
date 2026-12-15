# Task Manager

A local to-do application with deadlines, categories, pinning, bulk actions and a night mode.
Backend: FastAPI + SQLite. Frontend: vanilla JavaScript, HTML and CSS, with no frameworks and no build step.

![Light theme](docs/screenshot-light.png)
![Dark theme](docs/screenshot-dark.png)

## Features

- Create, edit, complete, return, pin and delete tasks
- Priorities (low / medium / high) and one category per task
- Deadlines with live countdowns, plus "created ... ago" and "completed in ..." labels
- Search, status filter (All / Active / Completed) and category filter
- Sorting by date created, name, priority or deadline, in both directions
  (pinned tasks always stay on top; tasks without a deadline always go last)
- Multi-select with bulk Complete / Return / Delete from a floating action bar
- Responsive layout and a night mode that follows your system theme and remembers your choice

## Tech stack

| Layer    | Tools                                                           |
|---       |---                                                              |
| API      | FastAPI, Pydantic v2, Uvicorn                                   |
| Storage  | SQLite (standard library `sqlite3`)                             |
| Frontend | Vanilla JavaScript (ES2022), HTML5, CSS3 with custom properties |

## Getting started

Requires Python 3.11 or newer.

```bash
git clone https://github.com/<your-login>/<repository>.git
cd <repository>/project-wip

python -m venv .venv
# Windows (PowerShell):  .venv\Scripts\Activate.ps1
# macOS / Linux:         source .venv/bin/activate

pip install -r requirements.txt
python -m uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```

Open <http://127.0.0.1:8000/> in your browser. Stop the server with `Ctrl+C`.

The SQLite database (`tasks.db`) is created next to `main.py` on the first run, missing
columns are added automatically on startup, and the file is excluded from Git.

## Using the app

- **New task** opens the form. Pick a category from the list or choose "New category" to type one.
- **Checkboxes** select tasks. An action bar appears with the actions that apply to the selection.
- **Edit** reopens the form filled with the task's data.
- **Esc** or a click on the dark backdrop closes the form.

## API

Interactive documentation is available at <http://127.0.0.1:8000/docs> while the server runs.

| Method | Path                       | Description                       |
|---     |---                         |---                                |
| GET    | `/api/tasks`               | List all tasks                    |
| POST   | `/api/tasks`               | Create a task                     |
| PUT    | `/api/tasks/{id}`          | Replace a task's editable fields  |
| DELETE | `/api/tasks/{id}`          | Delete a task                     |
| PATCH  | `/api/tasks/{id}/complete` | Toggle completed state            |
| PATCH  | `/api/tasks/{id}/pin`      | Toggle pinned state               |

Request body for `POST` and `PUT`:

| Field         | Rules                                                                      |
|---            |---                                                                         |
| `title`       | required, 1-256 characters                                                 |
| `description` | optional, up to 256 characters                                             |
| `priority`    | `low`, `medium` (default) or `high`                                        |
| `deadline`    | optional ISO 8601 date-time with a timezone; stored as UTC                 |
| `category`    | optional, up to 50 characters; stored lowercase, blank means "no category" |

Unknown fields are rejected with `422`; an unknown task id returns `404`.

## Security

This is a local, single-user app. Defence in depth is applied anyway:

- The server is meant to listen on `127.0.0.1` only and rejects unknown `Host` headers.
- Responses carry `Content-Security-Policy`, `X-Content-Type-Options` and `Referrer-Policy` headers.
- The page is served only from the `static/` folder, never from the project root.
- All SQL uses bound parameters; the only dynamic identifiers (column names in migrations) are validated.
- Every value rendered on the page is HTML-escaped, including values placed inside attributes,
  and data coming from the API is normalized before use.
- There is **no authentication**. Do not expose this app to a network or the internet.

## Project structure

```text
.
├── README.md
├── ROADMAP.md
├── .gitignore
└── project-wip/
    ├── main.py              API, validation, security headers, static file serving
    ├── requirements.txt
    └── static/
        ├── index.html
        ├── app.js           state, rendering, API calls
        ├── style.css        theme variables and layout
        ├── theme.js         night mode (loaded in <head> to avoid a flash)
        └── favicon.svg
```

## Troubleshooting

| Symptom                                  | Fix                                                                     |
|---                                       |---                                                                      |
| `uvicorn` is not recognized              | Activate the virtual environment, or always use `python -m uvicorn ...` |
| `Could not import module "main"`         | Run the command from the folder that contains `main.py`                 |
| Port 8000 is already in use              | Stop the previous server, or start with `--port 8010`                   |
| PowerShell refuses to run `Activate.ps1` | Run `Set-ExecutionPolicy -Scope Process RemoteSigned` in that window    |
| The page is empty after an update        | Hard refresh with `Ctrl+Shift+R` (the browser may cache `app.js`)       |
