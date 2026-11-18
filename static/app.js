const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const STORE = "euroai-native-v1";

const saved = JSON.parse(localStorage.getItem(STORE) || "{}");
const state = {
  messages: saved.messages || [],
  history: saved.history || [],
  chatId: saved.chatId || crypto.randomUUID(),
  model: saved.model || window.EUROAI_DEFAULT_MODEL,
  ollamaUrl: saved.ollamaUrl || "http://localhost:11434",
  documentFiles: [],
  sending: false,
};

function persist() {
  const compact = state.messages.map(({ context, ...message }) => message);
  localStorage.setItem(STORE, JSON.stringify({
    messages: compact,
    history: state.history.slice(0, 30),
    chatId: state.chatId,
    model: state.model,
    ollamaUrl: state.ollamaUrl,
  }));
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"]/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char]);
}

function clock() {
  return new Intl.DateTimeFormat([], { hour: "numeric", minute: "2-digit" }).format(new Date());
}

function toast(message) {
  const element = $("#toast");
  element.textContent = message;
  element.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => element.classList.remove("show"), 2600);
}

function setScreen(id) {
  $$(".screen").forEach(screen => screen.classList.toggle("active-screen", screen.id === id));
  $$("[data-screen-target]").forEach(link => link.classList.toggle("active", link.dataset.screenTarget === id));
  if (id === "history") { archiveCurrent(); renderHistory(); }
  if (id === "settings") syncSettings();
  window.location.hash = id;
}

function titleFor(messages) {
  const first = messages.find(message => message.role === "user");
  return (first?.content || "New conversation").replace(/\s+/g, " ").slice(0, 58);
}

function archiveCurrent() {
  if (!state.messages.length) return;
  const compact = state.messages.map(({ context, ...message }) => message);
  const record = { id: state.chatId, title: titleFor(compact), updated: Date.now(), messages: compact };
  const sameChat = state.history.findIndex(item => item.id === record.id);
  if (sameChat >= 0) state.history.splice(sameChat, 1);
  state.history.unshift(record);
  state.history = state.history.slice(0, 30);
  persist();
}

function newConversation() {
  archiveCurrent();
  state.messages = [];
  state.chatId = crypto.randomUUID();
  $("#messageList").replaceChildren();
  $("#welcomePanel").hidden = false;
  clearAttachments();
  persist();
  setScreen("chat");
  $("#messageInput").focus();
}

function renderMessage(message, streaming = false) {
  const item = document.createElement("article");
  item.className = `message ${message.role}`;
  const avatar = document.createElement("div");
  avatar.className = "message-avatar";
  avatar.textContent = message.role === "user" ? "P" : "E·";
  const content = document.createElement("div");
  const bubble = document.createElement("div");
  bubble.className = `bubble${streaming ? " typing" : ""}`;
  bubble.textContent = message.content || "";
  if (message.files?.length) {
    const files = document.createElement("div");
    files.className = "message-files";
    files.textContent = `⌕ ${message.files.join(", ")}`;
    content.append(files);
  }
  content.append(bubble);
  const meta = document.createElement("div");
  meta.className = "message-meta";
  meta.innerHTML = `<span>${message.time || clock()}</span>`;
  if (message.role === "assistant" && !streaming) {
    const copy = document.createElement("button");
    copy.className = "message-action";
    copy.textContent = "Copy";
    copy.onclick = async () => { await navigator.clipboard.writeText(message.content); toast("Response copied"); };
    const up = document.createElement("button");
    up.className = "message-action";
    up.textContent = "Helpful";
    up.onclick = () => { up.textContent = "Saved"; toast("Thanks for the feedback"); };
    meta.prepend(copy, up);
  }
  content.append(meta);
  item.append(avatar, content);
  $("#messageList").append(item);
  $("#messageList").scrollTop = $("#messageList").scrollHeight;
  return { item, bubble, meta };
}

function renderMessages() {
  const list = $("#messageList");
  list.replaceChildren();
  $("#welcomePanel").hidden = state.messages.length > 0;
  state.messages.forEach(message => renderMessage(message));
}

function renderHistory() {
  const list = $("#historyList");
  list.replaceChildren();
  if (!state.history.length) {
    list.innerHTML = '<div class="history-empty">No conversations saved yet. Your next completed chat will appear here.</div>';
    return;
  }
  state.history.forEach((chat, index) => {
    const row = document.createElement("div");
    row.className = "history-item";
    const date = new Intl.DateTimeFormat([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(chat.updated);
    row.innerHTML = `<span class="history-number">${String(index + 1).padStart(2, "0")}</span><div class="history-content"><strong>${escapeHtml(chat.title)}</strong><small>${chat.messages.length} messages · ${date}</small></div>`;
    const open = document.createElement("button");
    open.className = "secondary-button";
    open.textContent = "Open";
    open.onclick = () => { state.messages = chat.messages.map(message => ({ ...message })); state.chatId = chat.id; renderMessages(); setScreen("chat"); persist(); };
    const remove = document.createElement("button");
    remove.className = "delete-button";
    remove.textContent = "Delete";
    remove.onclick = () => { state.history = state.history.filter(item => item.id !== chat.id); persist(); renderHistory(); };
    row.append(open, remove);
    list.append(row);
  });
}

function renderAttachmentChips() {
  const holder = $("#attachmentChips");
  holder.replaceChildren();
  [...$("#chatFiles").files].forEach(file => {
    const chip = document.createElement("span");
    chip.className = "file-chip";
    chip.textContent = `⌕ ${file.name}`;
    holder.append(chip);
  });
}

function clearAttachments() {
  $("#chatFiles").value = "";
  renderAttachmentChips();
}

async function uploadDocuments(files) {
  const form = new FormData();
  [...files].forEach(file => form.append("files", file));
  const response = await fetch("/api/documents", { method: "POST", body: form });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Could not read the document.");
  return result;
}

function modelMessages() {
  return state.messages.map(message => ({
    role: message.role,
    content: message.context ? `Attached document(s): ${message.files.join(", ")}\n\n${message.context}\n\nUser request: ${message.content}` : message.content,
  }));
}

async function sendMessage(text, files = []) {
  if (state.sending) return;
  const message = text.trim() || (files.length ? "Please summarize the attached files." : "");
  if (!message) return;
  state.sending = true;
  $("#sendButton").disabled = true;
  let renderedAssistant = null;
  let assistantMessage = null;
  try {
    let documentData = null;
    if (files.length) {
      toast("Reading document…");
      documentData = await uploadDocuments(files);
    }
    const userMessage = { role: "user", content: message, time: clock(), ...(documentData && { files: documentData.files, context: documentData.context }) };
    state.messages.push(userMessage);
    $("#welcomePanel").hidden = true;
    renderMessage(userMessage);
    persist();
    clearAttachments();
    $("#messageInput").value = "";
    autoGrow();

    assistantMessage = { role: "assistant", content: "", time: clock() };
    renderedAssistant = renderMessage(assistantMessage, true);
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: modelMessages(), model: state.model, ollama_url: state.ollamaUrl }),
    });
    if (!response.ok) {
      const result = await response.json();
      throw new Error(result.error || "The chat request failed.");
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const rows = buffer.split("\n");
      buffer = rows.pop();
      for (const row of rows) {
        if (!row.trim()) continue;
        const event = JSON.parse(row);
        if (event.error) throw new Error(event.error);
        assistantMessage.content += event.message?.content || "";
        renderedAssistant.bubble.textContent = assistantMessage.content;
        $("#messageList").scrollTop = $("#messageList").scrollHeight;
      }
    }
    if (!assistantMessage.content.trim()) throw new Error("Ollama returned an empty response.");
    renderedAssistant.bubble.classList.remove("typing");
    renderedAssistant.meta.innerHTML = `<button class="message-action">Helpful</button><button class="message-action">Copy</button><span>${assistantMessage.time}</span>`;
    const [helpful, copy] = renderedAssistant.meta.querySelectorAll("button");
    helpful.onclick = () => { helpful.textContent = "Saved"; toast("Thanks for the feedback"); };
    copy.onclick = async () => { await navigator.clipboard.writeText(assistantMessage.content); toast("Response copied"); };
    state.messages.push(assistantMessage);
    persist();
  } catch (error) {
    const message = error instanceof Error ? error.message : "Something went wrong.";
    if (renderedAssistant && assistantMessage) {
      assistantMessage.content = `I could not complete that request.\n\n${message}`;
      renderedAssistant.bubble.textContent = assistantMessage.content;
      renderedAssistant.bubble.classList.remove("typing");
      renderedAssistant.meta.innerHTML = `<span>${assistantMessage.time}</span>`;
      state.messages.push(assistantMessage);
      persist();
    }
    toast("Could not reach the local model");
  } finally {
    state.sending = false;
    $("#sendButton").disabled = false;
    $("#messageInput").focus();
  }
}

function autoGrow() {
  const input = $("#messageInput");
  input.style.height = "auto";
  input.style.height = `${Math.min(input.scrollHeight, 122)}px`;
}

function renderDocumentFiles() {
  const list = $("#documentFilesList");
  list.replaceChildren();
  state.documentFiles.forEach((file, index) => {
    const row = document.createElement("div");
    row.className = "file-row";
    row.innerHTML = `<span>${escapeHtml(file.name)}</span><button title="Remove file">×</button>`;
    row.querySelector("button").onclick = () => { state.documentFiles.splice(index, 1); renderDocumentFiles(); };
    list.append(row);
  });
}

function syncSettings() {
  $("#ollamaUrl").value = state.ollamaUrl;
  $("#sideModel").textContent = state.model;
  const select = $("#modelSelect");
  if (![...select.options].some(option => option.value === state.model)) select.add(new Option(state.model, state.model));
  select.value = state.model;
}

async function loadModels(showToast = false) {
  state.ollamaUrl = $("#ollamaUrl").value.trim() || "http://localhost:11434";
  const response = await fetch("/api/models", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ollama_url: state.ollamaUrl }) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Could not reach Ollama.");
  const select = $("#modelSelect");
  const models = result.models.length ? result.models : [state.model];
  select.replaceChildren(...models.map(model => new Option(model, model, false, model === state.model)));
  if (!models.includes(state.model)) state.model = models[0];
  select.value = state.model;
  $("#connectionLabel").textContent = `Ollama ready · ${result.models.length} model${result.models.length === 1 ? "" : "s"}`;
  $(".pulse").classList.add("online");
  $("#settingsStatus").textContent = "Connection is ready.";
  $("#settingsStatus").className = "settings-status success";
  syncSettings();
  persist();
  if (showToast) toast("Local models refreshed");
}

function setConnectionError(error) {
  $("#connectionLabel").textContent = "Ollama is offline";
  $(".pulse").classList.remove("online");
  $("#settingsStatus").textContent = error.message || "Could not connect to Ollama.";
  $("#settingsStatus").className = "settings-status error";
}

$("#chatForm").addEventListener("submit", event => { event.preventDefault(); sendMessage($("#messageInput").value, [...$("#chatFiles").files]); });
$("#messageInput").addEventListener("input", autoGrow);
$("#messageInput").addEventListener("keydown", event => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); $("#chatForm").requestSubmit(); } });
$("#chatFiles").addEventListener("change", renderAttachmentChips);
$("#newChat").addEventListener("click", newConversation);
$$('[data-screen-target]').forEach(link => link.addEventListener("click", event => { event.preventDefault(); setScreen(link.dataset.screenTarget); }));
$$(".prompt-card").forEach(card => card.addEventListener("click", () => { $("#messageInput").value = card.dataset.prompt; sendMessage(card.dataset.prompt); }));

$("#documentFiles").addEventListener("change", event => { state.documentFiles = [...event.target.files]; renderDocumentFiles(); });
$("#dropZone").addEventListener("dragover", event => { event.preventDefault(); $("#dropZone").classList.add("dragging"); });
$("#dropZone").addEventListener("dragleave", () => $("#dropZone").classList.remove("dragging"));
$("#dropZone").addEventListener("drop", event => { event.preventDefault(); $("#dropZone").classList.remove("dragging"); state.documentFiles = [...event.dataTransfer.files]; renderDocumentFiles(); });
$("#documentSend").addEventListener("click", async () => {
  if (!state.documentFiles.length) return toast("Choose at least one document");
  const question = $("#documentQuestion").value.trim() || "Please summarize the attached files.";
  setScreen("chat");
  await sendMessage(question, state.documentFiles);
  state.documentFiles = [];
  $("#documentFiles").value = "";
  $("#documentQuestion").value = "";
});

$("#ollamaUrl").addEventListener("change", () => { state.ollamaUrl = $("#ollamaUrl").value.trim(); persist(); });
$("#modelSelect").addEventListener("change", () => { state.model = $("#modelSelect").value; syncSettings(); persist(); });
$("#refreshModels").addEventListener("click", () => loadModels(true).catch(setConnectionError));
$("#testConnection").addEventListener("click", () => loadModels(true).catch(setConnectionError));
$("#themeToggle").addEventListener("click", () => { document.body.classList.toggle("dark"); localStorage.setItem("euroai-theme", document.body.classList.contains("dark") ? "dark" : "light"); });

if (localStorage.getItem("euroai-theme") === "dark") document.body.classList.add("dark");
syncSettings(); renderMessages();
if (location.hash && $(location.hash)) setScreen(location.hash.slice(1));
loadModels().catch(setConnectionError);
window.addEventListener("beforeunload", archiveCurrent);
