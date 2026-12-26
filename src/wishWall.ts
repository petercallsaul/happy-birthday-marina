const STORAGE_KEY = "marina_birthday_wishes_v1";
const MAX_NAME = 48;
const MAX_MESSAGE = 240;

export interface WishNote {
  id: string;
  name: string;
  message: string;
  isSample?: boolean;
  createdAt: string;
}

const SAMPLE_WISHES: ReadonlyArray<WishNote> = [
  {
    id: "sample-1",
    name: "Colleague",
    message: "Wishing you calm mornings, good coffee, and a year filled with moments worth remembering.",
    isSample: true,
    createdAt: "2026-12-26T00:00:00.000Z",
  },
  {
    id: "sample-2",
    name: "Former student",
    message: "Thank you for every lesson explained with patience and warmth. Happy birthday, Miss Marina.",
    isSample: true,
    createdAt: "2026-12-26T00:01:00.000Z",
  },
  {
    id: "sample-3",
    name: "Class note",
    message: "May this new year bring you health, laughter, and the same kindness you give to every room.",
    isSample: true,
    createdAt: "2026-12-26T00:02:00.000Z",
  },
];

function sanitizeLoadedWish(raw: unknown): WishNote | null {
  if (!raw || typeof raw !== "object") return null;
  const candidate = raw as Partial<WishNote>;
  if (typeof candidate.id !== "string" || typeof candidate.name !== "string" || typeof candidate.message !== "string") {
    return null;
  }
  const name = candidate.name.trim().slice(0, MAX_NAME);
  const message = candidate.message.trim().slice(0, MAX_MESSAGE);
  if (!name || !message) return null;

  return {
    id: candidate.id.slice(0, 64),
    name,
    message,
    isSample: candidate.isSample === true,
    createdAt: typeof candidate.createdAt === "string" ? candidate.createdAt : new Date().toISOString(),
  };
}

function loadWishes(): WishNote[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [...SAMPLE_WISHES];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...SAMPLE_WISHES];
    const clean = parsed.map(sanitizeLoadedWish).filter((item): item is WishNote => item !== null);
    return clean;
  } catch {
    return [...SAMPLE_WISHES];
  }
}

function saveWishes(wishes: WishNote[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(wishes));
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

export interface WishWallController {
  dispose: () => void;
}

export function initWishWall(announce: (msg: string) => void): WishWallController {
  const form = document.getElementById("wish-form") as HTMLFormElement | null;
  const nameInput = document.getElementById("wish-name") as HTMLInputElement | null;
  const messageInput = document.getElementById("wish-message") as HTMLTextAreaElement | null;
  const nameError = document.getElementById("wish-name-error");
  const messageError = document.getElementById("wish-message-error");
  const charCount = document.getElementById("wish-char-count");
  const listEl = document.getElementById("wish-list");
  const countEl = document.getElementById("wish-count");
  const toastEl = document.getElementById("toast");
  const toastTextEl = document.getElementById("toast-text");
  const toastUndoBtn = document.getElementById("toast-undo") as HTMLButtonElement | null;

  if (!form || !nameInput || !messageInput || !listEl || !countEl) {
    return { dispose: () => {} };
  }

  let wishes: WishNote[] = loadWishes();
  let nameTouched = false;
  let messageTouched = false;
  let toastTimer: ReturnType<typeof setTimeout> | null = null;
  let deletedSnapshot: { item: WishNote; index: number } | null = null;

  function showToast(text: string, allowUndo = false): void {
    if (!toastEl || !toastTextEl || !toastUndoBtn) return;
    if (toastTimer !== null) clearTimeout(toastTimer);

    toastTextEl.textContent = text;
    toastUndoBtn.hidden = !allowUndo;
    toastEl.hidden = false;

    toastTimer = setTimeout(() => {
      toastEl.hidden = true;
      deletedSnapshot = null;
      toastTimer = null;
    }, 4200);
  }

  function validateName(): boolean {
    const val = nameInput!.value.trim();
    const valid = val.length >= 1 && val.length <= MAX_NAME;
    if (nameTouched && !valid) {
      nameInput!.setAttribute("aria-invalid", "true");
      if (nameError) nameError.textContent = "Enter your name to sign the note.";
    } else {
      nameInput!.removeAttribute("aria-invalid");
      if (nameError) nameError.textContent = "";
    }
    return valid;
  }

  function validateMessage(): boolean {
    const val = messageInput!.value.trim();
    const valid = val.length >= 3 && val.length <= MAX_MESSAGE;
    if (messageTouched && !valid) {
      messageInput!.setAttribute("aria-invalid", "true");
      if (messageError) {
        messageError.textContent = val.length < 3 ? "Write at least 3 characters." : "Keep the note under 240 characters.";
      }
    } else {
      messageInput!.removeAttribute("aria-invalid");
      if (messageError) messageError.textContent = "";
    }
    return valid;
  }

  function updateCharCounter(): void {
    if (charCount && messageInput) {
      charCount.textContent = `${messageInput.value.length} / ${MAX_MESSAGE}`;
    }
  }

  function renderWishes(): void {
    listEl!.replaceChildren();
    countEl!.textContent = String(wishes.length);

    if (wishes.length === 0) {
      const empty = document.createElement("li");
      empty.className = "wish-entry";
      const text = document.createElement("p");
      text.className = "mono-caption";
      text.textContent = "No notes saved yet. Add the first birthday message.";
      empty.appendChild(text);
      listEl!.appendChild(empty);
      return;
    }

    const frag = document.createDocumentFragment();
    for (const item of wishes) {
      const li = document.createElement("li");
      li.className = "wish-entry";

      const body = document.createElement("p");
      body.className = "wish-entry-body";
      body.textContent = item.message;

      const meta = document.createElement("div");
      meta.className = "wish-entry-meta";

      const authorWrap = document.createElement("span");
      authorWrap.className = "wish-entry-author";
      authorWrap.textContent = item.name;

      if (item.isSample && item.name.toLowerCase() !== "sample note") {
        const tag = document.createElement("span");
        tag.className = "wish-entry-tag";
        tag.textContent = "Sample";
        authorWrap.appendChild(tag);
      }

      const removeBtn = document.createElement("button");
      removeBtn.type = "button";
      removeBtn.className = "wish-delete-btn";
      removeBtn.textContent = "Remove";
      removeBtn.setAttribute("aria-label", `Remove note from ${item.name}`);
      removeBtn.addEventListener("click", () => {
        const index = wishes.findIndex((w) => w.id === item.id);
        if (index === -1) return;
        const [removed] = wishes.splice(index, 1);
        deletedSnapshot = { item: removed, index };
        saveWishes(wishes);
        renderWishes();
        showToast("Note removed.", true);
        announce("Note removed. Undo is available.");
      });

      meta.appendChild(authorWrap);
      meta.appendChild(removeBtn);
      li.appendChild(body);
      li.appendChild(meta);
      frag.appendChild(li);
    }

    listEl!.appendChild(frag);
  }

  const handleNameBlur = (): void => {
    nameTouched = true;
    validateName();
  };

  const handleNameInput = (): void => {
    if (nameTouched) validateName();
  };

  const handleMessageBlur = (): void => {
    messageTouched = true;
    validateMessage();
  };

  const handleMessageInput = (): void => {
    updateCharCounter();
    if (messageTouched) validateMessage();
  };

  const handleSubmit = (e: SubmitEvent): void => {
    e.preventDefault();
    nameTouched = true;
    messageTouched = true;
    const okName = validateName();
    const okMsg = validateMessage();
    if (!okName || !okMsg) {
      if (!okName) nameInput!.focus();
      else messageInput!.focus();
      return;
    }

    const newNote: WishNote = {
      id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: nameInput!.value.trim().slice(0, MAX_NAME),
      message: messageInput!.value.trim().slice(0, MAX_MESSAGE),
      isSample: false,
      createdAt: new Date().toISOString(),
    };

    wishes.unshift(newNote);
    saveWishes(wishes);
    renderWishes();

    form!.reset();
    nameTouched = false;
    messageTouched = false;
    validateName();
    validateMessage();
    updateCharCounter();

    showToast("Note saved in this browser.");
    announce(`Birthday note from ${newNote.name} saved.`);
  };

  const handleUndo = (): void => {
    if (!deletedSnapshot) return;
    const { item, index } = deletedSnapshot;
    const safeIdx = Math.min(index, wishes.length);
    wishes.splice(safeIdx, 0, item);
    deletedSnapshot = null;
    saveWishes(wishes);
    renderWishes();
    if (toastTimer !== null) clearTimeout(toastTimer);
    if (toastEl) toastEl.hidden = true;
    announce("Note restored.");
  };

  nameInput.addEventListener("blur", handleNameBlur);
  nameInput.addEventListener("input", handleNameInput);
  messageInput.addEventListener("blur", handleMessageBlur);
  messageInput.addEventListener("input", handleMessageInput);
  form.addEventListener("submit", handleSubmit);
  toastUndoBtn?.addEventListener("click", handleUndo);

  updateCharCounter();
  renderWishes();

  return {
    dispose() {
      if (toastTimer !== null) clearTimeout(toastTimer);
      nameInput.removeEventListener("blur", handleNameBlur);
      nameInput.removeEventListener("input", handleNameInput);
      messageInput.removeEventListener("blur", handleMessageBlur);
      messageInput.removeEventListener("input", handleMessageInput);
      form.removeEventListener("submit", handleSubmit);
      toastUndoBtn?.removeEventListener("click", handleUndo);
    },
  };
}
