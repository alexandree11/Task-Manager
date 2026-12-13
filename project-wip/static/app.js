// DOM references. Each element is queried once and reused everywhere
const container = document.querySelector("#user-container");
const saveTaskButton = document.querySelector("#save-task-btn");
const taskTitleInput = document.querySelector("#task-title");
const descInput = document.querySelector("#task-desc");
const searchInput = document.querySelector("#search-input");
const filterButtonsContainer = document.querySelector("#filter-buttons");
const priorityButtonsContainer = document.querySelector("#priority-buttons");
const openModalButton = document.querySelector("#open-modal-btn");
const closeModalButton = document.querySelector("#close-modal-btn");
const modalOverlay = document.querySelector("#modal-overlay");
const modalTitle = document.querySelector("#modal-title");
const deadlineInput = document.querySelector("#task-deadline");
const taskCounterText = document.querySelector("#task-counter");
const actionBar = document.querySelector("#action-bar");
const completeTaskButton = document.querySelector("#complete-task-btn");
const returnTaskButton = document.querySelector("#return-task-btn");
const deleteTaskButton = document.querySelector("#delete-task-btn");
const clearSelectedTasksButton = document.querySelector("#clear-selected");
const actionBarTaskCounter = document.querySelector("#action-bar-count");
const categorySelect = document.querySelector("#task-category");
const newCategoryInput = document.querySelector("#add-new-category");
const categoryFilter = document.querySelector("#category-filter");
const sortingMenu = document.querySelector("#sort-by-menu");
const formError = document.querySelector("#form-error");

// Relative URL of the tasks API (the page and the API share one server)
const API = "/api/tasks";

// Application state. allTasks mirrors the server; the other values describe
// what the user currently sees (filters, sorting, selection, modal mode)
let allTasks = [];
let currentFilter = "all";
let currentPriority = "medium";
let currentCategory = "";
let searchQuery = "";
let editingTaskId = null;
let isBusy = false;
let currentSort = sortingMenu.value;
const selectedIds = new Set();
const NEW_CATEGORY = "__new__";
const NO_CATEGORY = "__no_cat__";
const PRIORITY_RANK = {low:1, medium:2, high:3};
const COMPARATORS = {
    created: (a,b) => (a.date_created || "").localeCompare(b.date_created || ""),
    title: (a,b) => a.title.localeCompare(b.title),
    priority: (a,b) => (PRIORITY_RANK[a.priority] || 0) - (PRIORITY_RANK[b.priority] || 0),
    deadline: (a,b) => new Date(a.deadline) - new Date(b.deadline)
};

// Escapes the five HTML-special characters. Safe for text and for attribute values
function escapeHTML(value) {
    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}


// Event delegation: one click handler for the whole list. closest("[data-id]")
// finds the clicked control even when the click lands on a nested <span>
container.addEventListener("click", (e) => {
    const target = e.target.closest("[data-id]");
    if (!target) return;
    const taskId = target.dataset.id;

    if (target.classList.contains("select-task-checkbox")) {
        toggleTaskSelect(taskId);
    } else if ((target.classList.contains("pin-task-btn"))
        || (target.classList.contains("unpin-task-btn"))) {
        toggleTaskPin(taskId);
    } else if((target.classList.contains("edit-task-btn"))) {
        editTaskModal(taskId);
    } 
});

// Adds or removes a task from the selection and refreshes the action bar.
// Only the card highlight is updated, so the list is not re-rendered
function toggleTaskSelect(taskId){
    const id = Number(taskId);
    if(selectedIds.has(id)){
        selectedIds.delete(id);
    } else { selectedIds.add(id); }

    const checkbox = container.querySelector(`.select-task-checkbox[data-id="${id}"]`);
    checkbox?.closest(".task-item")?.classList.toggle("selected", selectedIds.has(id));

    updateActionBar();
}

// Returns the full task objects for the currently selected ids
function getSelectedTasks(){
    return allTasks.filter(t => selectedIds.has(t.id));
}

// Shows or hides the action bar and updates its counter. Complete and Return
// appear only when the selection contains tasks they apply to
function updateActionBar(){
    actionBar.classList.toggle("hidden", selectedIds.size < 1);
    actionBarTaskCounter.textContent = `${selectedIds.size} selected`;

    const selectedTasks = getSelectedTasks();
    const hasActive = selectedTasks.some(t => !t.is_completed);
    const hasCompleted = selectedTasks.some(t => t.is_completed);

    completeTaskButton.classList.toggle("hidden", !hasActive);
    returnTaskButton.classList.toggle("hidden", !hasCompleted);
}

// Sends one PATCH request per task, one after another, to toggle its completed
// state. Does not reload the list: the caller does that once at the end
async function toggleCompleteForTasks(items) {
    for (const item of items) {
        try {
            const response = await fetch(`${API}/${item.id}/complete`, 
                { method: "PATCH" });
            if (!response.ok) {
                console.log("Server response:", await response.text());
                continue;
            }
        } catch (error) {
            console.log("Error:", error);
        }
    }
}

// Sends one DELETE request per task, one after another. Does not reload the list
async function deleteTasks(items) {
    for (const item of items) {
        try {
            const response = await fetch(`${API}/${item.id}`, 
                { method: "DELETE" });
            if (!response.ok) {
                console.log("Server response:", await response.text());
                continue;
            }
        } catch (error) {
            console.log("Error:", error);
        }
    }
}

// Toggles the completed state of the selected tasks that are active
// (fromActive = true) or already completed (fromActive = false). Only the
// processed tasks leave the selection. isBusy blocks double clicks
async function toggleAsCompleted(fromActive){
    if(isBusy) return;
    const selected = getSelectedTasks().filter(t => 
        Boolean(!t.is_completed) === fromActive
    );
    isBusy = true;
    try {
        await toggleCompleteForTasks(selected);
        for (const task of selected) { selectedIds.delete(task.id); }
    } finally {
        await loadTasks();
        isBusy = false;
    }
}

// Deletes all selected tasks after a single confirmation. Cancelling keeps
// the selection untouched
deleteTaskButton.addEventListener("click", async () => {
    if(isBusy) return;
    const selectedTasks = getSelectedTasks();
    if (selectedTasks.length < 1) return;
    const confirmDelete = confirm(`Do you want to delete ${pluralize(selectedTasks.length,"task")}?`);
    if(!confirmDelete) return;
    isBusy = true;
    try {
        await deleteTasks(selectedTasks);
    } finally {
        await loadTasks();
        isBusy = false;
    }
});

// Shows the modal and focuses the first field
function openModal() {
    modalOverlay.classList.remove("hidden");
    taskTitleInput.focus();
}

// Hides the modal and resets it to "create" mode: default texts, empty fields,
// medium priority and no error message
function closeModal() {
    modalOverlay.classList.add("hidden");

    saveTaskButton.textContent = "Add";
    modalTitle.textContent = "New task";

    editingTaskId = null;

    taskTitleInput.value = "";
    descInput.value = "";
    setPriority("medium");
    deadlineInput.value = "";

    clearFormError();
}

// Shows a message under the form fields
function showFormError(message) {
    formError.textContent = message;
    formError.classList.remove("hidden");
}

// Hides and clears the form error message
function clearFormError() {
    formError.textContent = "";
    formError.classList.add("hidden");
}

// Extracts a short readable message from a failed response (FastAPI returns
// validation errors as a list in "detail")
async function readServerError(response) {
    try {
        const data = await response.json();
        if (Array.isArray(data.detail) && data.detail.length > 0) {
            const first = data.detail[0];
            const field = Array.isArray(first.loc) ? first.loc[first.loc.length - 1] : "";
            return `${field}: ${first.msg}`;
        }
        if (typeof data.detail === "string") {
            return data.detail;
        }
    } catch (error) {
        console.log("Error:", error);
    }
    return `Server error (${response.status})`;
}

// Opening for a new task: build the category list first, then show the modal
openModalButton.addEventListener("click", () => {
    fillCategorySelect();
    openModal();
});

closeModalButton.addEventListener("click", closeModal);

// Shows the "new category" text field only while that option is selected
categorySelect.addEventListener("change", () => {
    const isNewCategory = categorySelect.value === NEW_CATEGORY;
    newCategoryInput.classList.toggle("hidden", !isNewCategory);
    if (isNewCategory) {
        newCategoryInput.focus();
    }
});

// Category filter above the list. Only re-renders, the data is already loaded
categoryFilter.addEventListener("change", () => {
    currentCategory = categoryFilter.value;
    renderTasks();
});

// Clicking the dark backdrop (but not the modal itself) closes the modal
modalOverlay.addEventListener("click", (e) => {
    if (e.target === modalOverlay) closeModal();
});

// Escape closes the modal
document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeModal();
});

// Creates a task (POST) or saves the edited one (PUT). Reads and validates
// every field first, then sends JSON. Server validation errors are shown
// inside the modal instead of being silently logged
saveTaskButton.addEventListener("click", async () => {
    if (isBusy) return;
    clearFormError();
    const title = taskTitleInput.value.trim();
    const description = descInput.value.trim();
    const priority = currentPriority;
    const deadline = deadlineInput.value
        ? new Date(deadlineInput.value).toISOString()
        : null;
    const category = readCategory();
    const newCategory = newCategoryInput.value.trim();

    if (!title) {
        showFormError("Task name is required");
        taskTitleInput.focus();
        return;
    }
    if (categorySelect.value === NEW_CATEGORY && !newCategory) {
        newCategoryInput.focus();
        return;
    }
    isBusy = true;

    let method = "POST";
    let url = API;

    if (editingTaskId !== null) {
        method = "PUT";
        url = `${API}/${editingTaskId}`;
    }

    try {
        const response = await fetch(url, {
            method: method,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ title, description, priority, deadline, category })
        });

        if (!response.ok) {
            showFormError(await readServerError(response));
            return;
        }

        closeModal();
        await loadTasks();
    } catch (error) {
        console.log("Error:", error);
        showFormError("Could not reach the server");
    } finally {
        isBusy = false;
    }
});

completeTaskButton.addEventListener("click", () => toggleAsCompleted(true));
returnTaskButton.addEventListener("click", () => toggleAsCompleted(false));
clearSelectedTasksButton.addEventListener("click", () => clearSelectedTasks());

// Clears the whole selection and refreshes the list
function clearSelectedTasks(){
    selectedIds.clear();
    renderTasks();
}

// Toggles the pinned state of one task on the server, then reloads the list
async function toggleTaskPin(taskId) {
    if (isBusy) return;
    isBusy = true;
    try {
        const response = await fetch(`${API}/${taskId}/pin`, {
            method: "PATCH"
        });
        if (!response.ok) {
            console.log("Server response:", await response.text());
            return;
        }
    } catch (error) {
        console.log("Error:", error);
    } finally {
        isBusy = false;
        await loadTasks();
    }
}

// Defence in depth: data from the server is never trusted blindly. These helpers
// force every field into a safe type before it reaches the page
function safePriority(value) {
    return Object.hasOwn(PRIORITY_RANK, value) ? value : "medium";
}

function safeDate(value) {
    if (!value) return null;
    const text = String(value);
    return Number.isNaN(Date.parse(text)) ? null : text;
}

function normalizeTask(raw) {
    const category = raw.category ? (String(raw.category).trim() || null) : null;
    return {
        id: Number(raw.id),
        title: String(raw.title ?? ""),
        description: String(raw.description ?? ""),
        priority: safePriority(raw.priority),
        is_completed: Number(raw.is_completed) === 1 ? 1 : 0,
        is_pinned: Number(raw.is_pinned) === 1 ? 1 : 0,
        category: category,
        deadline: safeDate(raw.deadline),
        date_created: safeDate(raw.date_created),
        date_completed: safeDate(raw.date_completed),
        pinned_at: safeDate(raw.pinned_at),
    };
}

// Loads all tasks from the server, cleans them, rebuilds the category filter
// (before rendering, so a vanished category is reset) and renders the list
async function loadTasks() {
    try {
        const response = await fetch(API);
        if (!response.ok) {
            throw new Error(`Server returned ${response.status}`);
        }
        const data = await response.json();
        allTasks = (Array.isArray(data) ? data : [])
            .map(normalizeTask)
            .filter(task => Number.isInteger(task.id));
        fillCategoryFilter();
        renderTasks();
    } catch (error) {
        console.log("Error:", error);
    }
}

// Returns the sorted list of unique, non-empty categories used by the tasks
function getCategories() {
    const uniqueCategories = new Set(allTasks
        .map(t => t.category?.trim())
        .filter(Boolean));
    return [...uniqueCategories].sort((a,b) => a.localeCompare(b));
}

// Applies the status filter, search text and category filter, then sorts.
// Pinned tasks always come first (most recently pinned on top). When sorting by
// deadline, tasks without a deadline always go last, in both directions
function getVisibleTasks() {
    const q = searchQuery.trim().toLowerCase();
    const [key, direction] = currentSort.split("-");
    const sign = direction === "asc" ? 1 : -1;
    const compare = COMPARATORS[key];

    return allTasks
        .filter(task => {
            const matchesStatus =
                currentFilter === "all"
                || (currentFilter === "active" && !task.is_completed)
                || (currentFilter === "completed" && task.is_completed);

            const matchesSearch =
                !q 
                || (task.title.toLowerCase().includes(q) )
                || (task.description || "").toLowerCase().includes(q);

            const matchesCategory = 
                currentCategory === "" 
                || (currentCategory === NO_CATEGORY && task.category === null)
                || (task.category === currentCategory);

            return matchesStatus && matchesSearch && matchesCategory;
        })

        .sort((a, b) => {
            if (a.is_pinned !== b.is_pinned) {
                return b.is_pinned - a.is_pinned;
            }
            if (a.is_pinned) {
                return ((b.pinned_at || "").localeCompare((a.pinned_at || "")));
            }
            if (key === "deadline") {
                if (!a.deadline && !b.deadline) {
                    return 0;
                }
                if (!a.deadline) {
                    return 1;
                }
                if (!b.deadline) {
                    return -1;
                }
            }
            if (!compare) return 0;
            return compare(a,b)*sign;
        });
}

// Renders the visible tasks into the list. Selection, counter and action bar are
// refreshed first so they never show stale values (also for an empty list)
function renderTasks() {
    const tasks = getVisibleTasks();
    
    dropGhostedSelection(tasks);
    updateTaskCounter(tasks.length);
    updateActionBar();

    if (tasks.length === 0) {
        container.innerHTML = `<p class="empty">No tasks found</p>`;
        return;
    }

    container.innerHTML = tasks.map(task => `
        <div class="task-item ${task.is_completed ? "completed" : ""} ${task.is_pinned ? "pinned" : ""} ${selectedIds.has(task.id) ? "selected" : ""}">
            <input type="checkbox" class="select-task-checkbox" data-id="${task.id}"
                aria-label="Select task"
                ${selectedIds.has(task.id) ? "checked" : ""}>
            <div class="task-info">
                <h3 class="task-title">${escapeHTML(task.title)}</h3>
                ${task.description
                    ? `<p class="task-desc">${escapeHTML(task.description)}</p>`
                    : ""}
                ${task.date_created
                    ? `<p class="task-created-time" data-created="${escapeHTML(task.date_created)}">${createdTime(task.date_created)}</p>`
                    : ""}
                ${task.deadline && !task.is_completed
                    ? `<p class="task-deadline-time" data-deadline="${escapeHTML(task.deadline)}">${deadlineTimeLeft(task.deadline)}</p>`
                    : ""}
                ${task.is_completed && task.date_completed
                    ? `<p class="task-completed-time">Completed in ${completionTime(task.date_created, task.date_completed)}</p>`
                    : ""}
            </div>
            <div class="task-meta">
                ${task.category
                    ? `<span class="pill category">${escapeHTML(task.category)}</span>`
                    : ""}
                <span class="pill priority-${task.priority}">${escapeHTML(task.priority)}</span>
            </div>
            <div class="task-actions">
                ${!task.is_completed
                    ? `<button class="edit-task-btn" data-id="${task.id}"><span>Edit</span></button>`
                    : ""}
                ${task.is_pinned
                    ? `<button class="unpin-task-btn" data-id="${task.id}"><span>Unpin</span></button>`
                    : `<button class="pin-task-btn" data-id="${task.id}"><span>Pin</span></button>`}
            </div>
        </div>
    `).join("");
}

// Status filter buttons: remember the choice, move the highlight, re-render
filterButtonsContainer.addEventListener("click", (e) => {
    const button = e.target.closest(".filter-btn");
    if (!button) return;

    currentFilter = button.dataset.filter;
    filterButtonsContainer.querySelectorAll(".filter-btn").forEach(b =>
        b.classList.toggle("selected", b === button)
    );
    renderTasks();
});

// Priority buttons in the modal: the click is handled by setPriority
priorityButtonsContainer.addEventListener("click", (e) => {
    if(e.target.classList.contains("priority-btn")) {
        setPriority(e.target.dataset.priority);
    }
});

// Sort menu: the value looks like "key-direction", for example "title-desc"
sortingMenu.addEventListener("change", () => {
    currentSort = sortingMenu.value;
    renderTasks();
});

// Stores the chosen priority and highlights the matching button. State and
// highlight must always change together
function setPriority(value) {
    currentPriority = value;
    document.querySelectorAll(".priority-btn").forEach(b => 
        b.classList.toggle("selected", b.dataset.priority === value)
    );
}

// Live search: filters the list on every keystroke
searchInput.addEventListener("input", (e) => {
    searchQuery = e.target.value;
    renderTasks();
});

// Returns the category to send: null for "No category", the selected name, or
// the trimmed text typed into the "new category" field
function readCategory() {
    if(categorySelect.value !== NEW_CATEGORY) return categorySelect.value || null;
    const newCategory = newCategoryInput.value.trim();
    return (newCategory || null);
}

// Rebuilds the category <select> of the modal from the existing categories and
// selects `chosen`. Options are created through the DOM, so no escaping is needed
function fillCategorySelect(chosen = "") {
    categorySelect.innerHTML = "";
    categorySelect.add(new Option("No category", ""));
    for (const cat of getCategories()) {
        categorySelect.add(new Option(cat, cat));
    }
    categorySelect.add(new Option("New category", NEW_CATEGORY));
    categorySelect.value = chosen;
    newCategoryInput.classList.add("hidden");
    newCategoryInput.value = "";
}

// Rebuilds the category filter above the list. If the selected category no
// longer exists, the filter resets to "All categories"
function fillCategoryFilter() {
    categoryFilter.innerHTML = "";
    categoryFilter.add(new Option("All categories", ""));
    categoryFilter.add(new Option("No category", NO_CATEGORY));
    for (const cat of getCategories()) {
        categoryFilter.add(new Option(cat, cat));
    }
    categoryFilter.value = currentCategory;
    if(categoryFilter.selectedIndex === -1) {
        currentCategory = "";
        categoryFilter.value = "";
    }
}

// Removes from the selection every task that is no longer visible, so actions
// never touch tasks the user cannot see
function dropGhostedSelection(items) {
    const visibleTasksIds = new Set(items.map(item => item.id));
    for(const taskId of selectedIds){
        if (!visibleTasksIds.has(taskId)){ selectedIds.delete(taskId); }
    }
}

// Returns "N word" with an "s" added unless N is exactly 1
function pluralize(count, word) {
    return `${count} ${word}${count === 1 ? "" : "s"}`;
}


// Text for the deadline label: "Due in 2 days, 3 hours" or "Overdue"
function deadlineTimeLeft(deadline) {
    if (!deadline) { return ""; }
    const deadlineDate = new Date(deadline);
    if (Number.isNaN(deadlineDate.getTime())) { return ""; }
    const timeDiff = deadlineDate - Date.now();
    if (timeDiff <= 0) { return "Overdue"; }
    return "Due in " + timeCountTexted(timeDiff);
}

// Text for the "completed in" label: time between creation and completion
function completionTime(dateCreated, dateCompleted) {
    if (!dateCreated || !dateCompleted) { return ""; }
    const timeDiff = new Date(dateCompleted) - new Date(dateCreated);
    if (Number.isNaN(timeDiff) || timeDiff < 0) { return ""; }
    return timeCountTexted(timeDiff);
}

// Text for the "created ... ago" label. Anything under a minute reads as
// "less than a minute"
function createdTime(dateCreated) {
    if (!dateCreated) { return ""; }
    const creationDate = new Date(dateCreated);
    if (Number.isNaN(creationDate.getTime())) { return ""; }
    const timeDiff = Date.now() - creationDate;
    if (timeDiff <= 60000) { return "Created less than a minute ago"; }
    return "Created " + timeCountTexted(timeDiff) + " ago";
}

// Converts a duration in milliseconds into text with at most two units
// (days, hours, minutes), for example "1 day, 22 hours". Zero units are
// skipped; under a minute it returns "less than a minute"
function timeCountTexted(timeDiff) {
    const days = Math.floor(timeDiff / 86400000);
    const restDays = timeDiff % 86400000;
    const hours = Math.floor(restDays / 3600000);
    const restHours = restDays % 3600000;
    const minutes = Math.floor(restHours / 60000);

    const timeParts = [[days, 'day'], [hours, 'hour'], [minutes, 'minute']];

    const timeLeft = timeParts
        .filter(p => p[0] > 0)
        .slice(0, 2)
        .map(p => `${pluralize(p[0], p[1])}`)
        .join(", ");

    return (timeLeft || "less than a minute");
}

// Shows "Showing N of M tasks": visible tasks out of all tasks
function updateTaskCounter(visibleTasksCount) {
    taskCounterText.textContent = `Showing ${visibleTasksCount} of ${pluralize(allTasks.length, "task")}`;
}

// Refreshes the live time labels. They carry their source date in data-created
// or data-deadline, so only the text is updated and the list is not re-rendered
function updateTimes(){
    document.querySelectorAll("[data-created], [data-deadline]").forEach(element => {
        if(element.dataset.created) { element.textContent = createdTime(element.dataset.created); }
        else if(element.dataset.deadline) { element.textContent = deadlineTimeLeft(element.dataset.deadline); }
    });
}

// Opens the modal in "edit" mode: switches the texts to Save, fills every field
// from the task and remembers its id, so saving sends PUT instead of POST
function editTaskModal(taskId){
    const task = allTasks.find(t => t.id === Number(taskId));
    if (!task) return;
    saveTaskButton.textContent = "Save";
    modalTitle.textContent = "Edit task";
    editingTaskId = task.id;
    
    fillCategorySelect(task.category || "");

    taskTitleInput.value = task.title;
    descInput.value = task.description;
    setPriority(task.priority);
    deadlineInput.value = isoToLocalFormat(task.deadline);
    
    openModal();
}

// Converts an ISO date into the "YYYY-MM-DDTHH:MM" local format that the
// datetime-local input understands
function isoToLocalFormat(deadline) {
    if (!deadline) { return ""; }
    const deadlineDate = new Date(deadline);
    const deadlineYear = deadlineDate.getFullYear();
    const deadlineMonth = String((deadlineDate.getMonth() + 1)).padStart(2,"0");
    const deadlineDay = String(deadlineDate.getDate()).padStart(2,"0");
    const deadlineHours = String(deadlineDate.getHours()).padStart(2,"0");
    const deadlineMinutes = String(deadlineDate.getMinutes()).padStart(2,"0");
    
    const formattedDate = deadlineYear + "-" + deadlineMonth + "-" + deadlineDay + "T" + deadlineHours + ":" + deadlineMinutes;

    return formattedDate;
}

// Refresh the time labels every 10 seconds and load the tasks once the page is ready
setInterval(updateTimes, 10000);
document.addEventListener("DOMContentLoaded", loadTasks);
