/* 
    write the comments
*/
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

/* 
    write the comments
*/
const API = "/api/tasks";

/* 
    write the comments
*/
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

/* 
    write the comments
*/
function escapeHTML(value) {
    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

/* 
    write the comments
*/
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

function toggleTaskSelect(taskId){
    const id = Number(taskId);
    if(selectedIds.has(id)){
        selectedIds.delete(id);
    } else { selectedIds.add(id); }

    const checkbox = container.querySelector(`.select-task-checkbox[data-id="${id}"]`);
    checkbox?.closest(".task-item")?.classList.toggle("selected", selectedIds.has(id));

    updateActionBar();
}

function getSelectedTasks(){
    return allTasks.filter(t => selectedIds.has(t.id));
}

function updateActionBar(){
    actionBar.classList.toggle("hidden", selectedIds.size < 1);
    actionBarTaskCounter.textContent = `${selectedIds.size} selected`;

    const selectedTasks = getSelectedTasks();
    const hasActive = selectedTasks.some(t => !t.is_completed);
    const hasCompleted = selectedTasks.some(t => t.is_completed);

    completeTaskButton.classList.toggle("hidden", !hasActive);
    returnTaskButton.classList.toggle("hidden", !hasCompleted);
}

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

/* 
    write the comments
*/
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

/* 
    write the comments
*/
function openModal() {
    modalOverlay.classList.remove("hidden");
    taskTitleInput.focus();
}

/* 
    write the comments
*/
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

function showFormError(message) {
    formError.textContent = message;
    formError.classList.remove("hidden");
}

function clearFormError() {
    formError.textContent = "";
    formError.classList.add("hidden");
}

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

/* 
    write the comments
*/
openModalButton.addEventListener("click", () => {
    fillCategorySelect();
    openModal();
});
closeModalButton.addEventListener("click", closeModal);
    
categorySelect.addEventListener("change", () => {
    const isNewCategory = categorySelect.value === NEW_CATEGORY;
    newCategoryInput.classList.toggle("hidden", !isNewCategory);
    if (isNewCategory) {
        newCategoryInput.focus();
    }
});

categoryFilter.addEventListener("change", () => {
    currentCategory = categoryFilter.value;
    renderTasks();
});

/* 
    write the comments
*/
modalOverlay.addEventListener("click", (e) => {
    if (e.target === modalOverlay) closeModal();
});

/* 
    write the comments
*/
document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeModal();
});

/* 
    write the comments
*/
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

function clearSelectedTasks(){
    selectedIds.clear();
    renderTasks();
}

/* 
    write the comments
*/
async function toggleTaskPin(taskId) {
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
    loadTasks();
    }
}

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

/* 
    write the comments
*/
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

function getCategories() {
    const uniqueCategories = new Set(allTasks
        .map(t => t.category?.trim())
        .filter(Boolean));
    return [...uniqueCategories].sort((a,b) => a.localeCompare(b));
}

/* 
    write the comments
*/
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

/* 
    write the comments
*/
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

/* 
    write the comments
*/
filterButtonsContainer.addEventListener("click", (e) => {
    const button = e.target.closest(".filter-btn");
    if (!button) return;

    currentFilter = button.dataset.filter;
    filterButtonsContainer.querySelectorAll(".filter-btn").forEach(b =>
        b.classList.toggle("selected", b === button)
    );
    renderTasks();
});

priorityButtonsContainer.addEventListener("click", (e) => {
    if(e.target.classList.contains("priority-btn")) {
        setPriority(e.target.dataset.priority);
    }
});

sortingMenu.addEventListener("change", () => {
    currentSort = sortingMenu.value;
    renderTasks();
});

function setPriority(value) {
    currentPriority = value;
    document.querySelectorAll(".priority-btn").forEach(b => 
        b.classList.toggle("selected", b.dataset.priority === value)
    );
}

searchInput.addEventListener("input", (e) => {
    searchQuery = e.target.value;
    renderTasks();
});

function readCategory() {
    if(categorySelect.value !== NEW_CATEGORY) return categorySelect.value || null;
    const newCategory = newCategoryInput.value.trim();
    return (newCategory || null);
}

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

function dropGhostedSelection(items) {
    const visibleTasksIds = new Set(items.map(item => item.id));
    for(const taskId of selectedIds){
        if (!visibleTasksIds.has(taskId)){ selectedIds.delete(taskId); }
    }
}

/* 
    write the comments
*/
function pluralize(count, word) {
    return `${count} ${word}${count === 1 ? "" : "s"}`;
}

/* 
    write the comments
*/
function deadlineTimeLeft(deadline) {
    if (!deadline) { return ""; }
    const deadlineDate = new Date(deadline);
    if (Number.isNaN(deadlineDate.getTime())) { return ""; }
    const timeDiff = deadlineDate - Date.now();
    if (timeDiff <= 0) { return "Overdue"; }
    return "Due in " + timeCountTexted(timeDiff);
}

/* 
    write the comments
*/
function completionTime(dateCreated, dateCompleted) {
    if (!dateCreated || !dateCompleted) { return ""; }
    const timeDiff = new Date(dateCompleted) - new Date(dateCreated);
    if (Number.isNaN(timeDiff) || timeDiff < 0) { return ""; }
    return timeCountTexted(timeDiff);
}

/* 
    this function displays the time when the task was created
    takes dateCreated parameter which stores the information when the task was created
    if the task doesnt have such information we return an empty string so nothing will
        be returned and stop the execution of the function
    firstly we change the format of the information using Date function and store it in creationDate
        so we follow the ISO-format for the time
    timeDiff calculates the difference between current time and the time the task was created
    if time difference is less or equal than a minute(60000 milliseconds) we return a string
        that says "Created less than a minute ago" and stop the function
    otherwise we return "Created [formatted time converted to text using timeCountTexted] ago"
        for example: "Created 3 hours, 11 minutes ago"

*/
function createdTime(dateCreated) {
    if (!dateCreated) { return ""; }
    const creationDate = new Date(dateCreated);
    if (Number.isNaN(creationDate.getTime())) { return ""; }
    const timeDiff = Date.now() - creationDate;
    if (timeDiff <= 60000) { return "Created less than a minute ago"; }
    return "Created " + timeCountTexted(timeDiff) + " ago";
}


/* 
    a function that counts days, hours, minutes based on the time difference
    timeDiff is difference between the date task was created and current time
                                   the date task is due and current time
                                   the date task was created and completed (basically completion time)
    we use Math.floor function to get rid of floating point numbers and keep them integers
    Math.floor function can be changed to Math.ceil function which is better for counting
    time until deadline, but i dont think its a big deal

    in timeParts we create a list of pairs: 1st element is the count
                                            2nd element is the measurement

    in timeLeft we using: 
        .filter() we get rid of zeros like 0 days, 0 hours by checking if the 1st
                element is greater than zero
        .slice() creating a list of minimum size of 0 and maximum of 2 elements(pairs)
        .map() we pass each element to pluralize function(parameter1 = 1st element of the pair
                                                          parameter2 = 2nd element of the pair)
        .join() we concatenate them with a coma between them for better formatting
    
    returning as string (pair1[1st el] pair1[2nd el], pair2[1st el] pair2[2nd el])
        for example: "1 day 22 hours"
    or if after slicing we have 0 elements and the new list is empty
        for example: the value for each 1st elements of each pair was less than 0
        we return a string that says "less than a minute"
*/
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

/* 
    a function that counts already filtered tasks and shows how many are there out of total
    for example: how many tasks completed out of total
    for completed: N tasks out of Total

    we call the function that already filtered the list and gives us the amount of tasks 
    that are counted using tasks.length in getVisibleTasks function
*/
function updateTaskCounter(visibleTasksCount) {
    taskCounterText.textContent = `Showing ${visibleTasksCount} of ${pluralize(allTasks.length, "task")}`;
}

/* 
    live timer for when is the deadline and when was the task created
    the function scans the whole app for the attributes called "data-created" and "data-deadline"
    for each of such attributes we take the parameter from these attributes and map them as an element
    then checking with if the attribute is "data-created" then we change the text shown in the render
    tasks using its parameter
    same if the attribute is "data-deadline"
*/
function updateTimes(){
    document.querySelectorAll("[data-created], [data-deadline]").forEach(element => {
        if(element.dataset.created) { element.textContent = createdTime(element.dataset.created); }
        else if(element.dataset.deadline) { element.textContent = deadlineTimeLeft(element.dataset.deadline); }
    });
}

/* 
    write comments for open "edit task" modal window funtion
 */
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

/* 
    write the comments
*/
setInterval(updateTimes, 10000);
document.addEventListener("DOMContentLoaded", loadTasks);
