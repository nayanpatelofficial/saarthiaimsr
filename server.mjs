import http from "node:http";
import { readFile, writeFile, mkdir, rename } from "node:fs/promises";
import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT || 4173);
const sharedDataDir = path.join(root, "data");
const sharedStudentsFile = path.join(sharedDataDir, "students.json");
const accountsFile = path.join(sharedDataDir, "accounts.json");
const initialAccounts = [
  { loginId: "admin", role: "admin", name: "Admin", department: "All departments", password: "admin@cs" },
  { loginId: "principalaimsr@acropolis.in", role: "principal", name: "Principal AIMSR", department: "All departments", password: "acro@123" },
  { loginId: "hodhumanities@acropolis.in", role: "hod", name: "HOD · Humanities", department: "Humanities", password: "acro@123" },
  { loginId: "pragyagoyal@acropolis.edu.in", role: "hod", name: "HOD · Biosciences", department: "Biosciences", password: "acro@123" },
  { loginId: "smritijain@acropolis.in", role: "hod", name: "HOD · Computer Science", department: "Computer Science", password: "acro@123" },
  { loginId: "vaishalisharma@acropolis.in", role: "hod", name: "HOD · Commerce", department: "Commerce", password: "acro@123" },
  { loginId: "faculty@demo", role: "faculty", name: "Faculty Demo", department: "", password: "acro@123" }
];
const publicFiles = new Set(["/index.html", "/hod-spec-enhancements.js"]);
const sessions = new Map();
let authStorePromise;
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon"
};

const normalizeLoginId = value => String(value || "").trim().toLowerCase().replace(/\s+/g, "");
const hashRecoveryKey = value => createHash("sha256").update(String(value || "").trim().toUpperCase()).digest("hex");
function newRecoveryKey() { return `SAARTHI-${randomBytes(18).toString("hex").toUpperCase()}`; }
function newPasswordRecord(password) {
  const salt = randomBytes(16).toString("hex");
  return { passwordSalt: salt, passwordHash: scryptSync(String(password), salt, 64).toString("hex") };
}
function passwordMatches(user, password) {
  const candidate = Buffer.from(scryptSync(String(password || ""), user.passwordSalt, 64).toString("hex"), "hex");
  const expected = Buffer.from(user.passwordHash, "hex");
  return candidate.length === expected.length && timingSafeEqual(candidate, expected);
}
async function persistAuthStore(store) {
  await mkdir(sharedDataDir, { recursive: true });
  const temp = `${accountsFile}.tmp`;
  await writeFile(temp, JSON.stringify(store), "utf8");
  await rename(temp, accountsFile);
}
async function getAuthStore() {
  if (!authStorePromise) authStorePromise = (async () => {
    try { return JSON.parse(await readFile(accountsFile, "utf8")); }
    catch (error) {
      if (error.code !== "ENOENT") throw error;
      const store = { users: initialAccounts.map(({ password, ...profile }) => ({ ...profile, ...newPasswordRecord(password), recoveryKeyHash: hashRecoveryKey(newRecoveryKey()) })) };
      await persistAuthStore(store);
      return store;
    }
  })();
  return authStorePromise;
}
function sessionFor(request) {
  const match = String(request.headers.authorization || "").match(/^Bearer\s+(.+)$/i);
  const session = match && sessions.get(match[1]);
  if (!session || session.expiresAt < Date.now()) { if (match) sessions.delete(match[1]); return null; }
  return session;
}
async function readJsonBody(request, limit = 20_000_000) {
  let raw = "";
  for await (const chunk of request) {
    raw += chunk;
    if (raw.length > limit) { const error = new Error("Request body is too large."); error.status = 413; throw error; }
  }
  return JSON.parse(raw || "{}");
}
function studentLoginId(student) {
  const direct = String(student["Scholar Number"] || student["Scholar No."] || "").trim().replace(/\s+/g, "");
  if (direct) return normalizeLoginId(direct);
  const roll = String(student["Roll / Enrolment No."] || "").trim();
  const numeric = roll.match(/^(\d{7,10})(?:\.0)?$/);
  if (numeric) return numeric[1];
  return normalizeLoginId(student["Demo Login ID"] || `DEMO-${student["Student ID"] || ""}`);
}
function syncStaffAccounts(store, profiles) {
  if (!Array.isArray(profiles) || profiles.length > 10_000) throw new Error("Invalid staff account list.");
  for (const profile of profiles) {
    const loginId = normalizeLoginId(profile?.loginId), role = String(profile?.role || "");
    if (!loginId || !["principal", "hod", "faculty"].includes(role)) continue;
    if (store.users.some(user => user.role === "student" && normalizeLoginId(user.loginId) === loginId)) throw new Error("A staff login ID conflicts with a student login.");
    const existing = store.users.find(user => normalizeLoginId(user.loginId) === loginId);
    if (existing && existing.role !== role && existing.role !== "faculty") throw new Error("An account already uses this login ID for another role.");
    if (existing) Object.assign(existing, { role, name: String(profile.name || loginId), department: String(profile.department || "") });
    else store.users.push({ loginId, role, name: String(profile.name || loginId), department: String(profile.department || ""), ...newPasswordRecord("acro@123"), recoveryKeyHash: hashRecoveryKey(newRecoveryKey()) });
  }
}
async function syncStudentAccounts(store, students) {
  const old = new Map(store.users.filter(user => user.role === "student").map(user => [String(user.studentId), user]));
  const newUsers = [];
  const ids = new Set();
  for (const student of students) {
    const loginId = studentLoginId(student), studentId = String(student["Student ID"] || "");
    if (!studentId || !loginId || ids.has(loginId)) throw new Error("Student IDs and login numbers must be present and unique.");
    ids.add(loginId);
    const previous = old.get(studentId);
    const sameStudent = previous && normalizeLoginId(previous.name) === normalizeLoginId(student["Student Name"] || loginId);
    newUsers.push(sameStudent
      ? { ...previous, loginId, name: String(student["Student Name"] || loginId), department: String(student.Department || "") }
      : { loginId, studentId, role: "student", name: String(student["Student Name"] || loginId), department: String(student.Department || ""), ...newPasswordRecord("acro@123"), recoveryKeyHash: hashRecoveryKey(newRecoveryKey()) });
  }
  const staff = store.users.filter(user => user.role !== "student");
  const allIds = new Set(staff.map(user => user.loginId));
  if (newUsers.some(user => allIds.has(user.loginId))) throw new Error("A student login number conflicts with a staff login ID.");
  store.users = [...staff, ...newUsers];
}

http.createServer(async (request, response) => {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url || "/", "http://localhost").pathname);
  } catch {
    response.writeHead(400).end("Bad request");
    return;
  }
  if (pathname === "/") pathname = "/index.html";

  const json = (status, value) => {
    response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
    response.end(JSON.stringify(value));
  };
  const csv = (value, filename) => {
    const escape = cell => { const text = String(cell ?? ""), safe = /^[=+\-@]/.test(text) ? `'${text}` : text; return `"${safe.replace(/"/g, '""')}"`; };
    response.writeHead(200, { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${filename}"`, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
    response.end("\uFEFF" + value.map(row => row.map(escape).join(",")).join("\r\n"));
  };

  if (pathname === "/api/auth/login" && request.method === "POST") {
    try {
      const body = await readJsonBody(request, 20_000);
      const store = await getAuthStore(), loginId = normalizeLoginId(body.loginId);
      const user = store.users.find(item => normalizeLoginId(item.loginId) === loginId);
      if (!user || !passwordMatches(user, body.password)) return json(401, { error: "Login ID or password is incorrect." });
      if (user.role === "student") return json(403, { error: "Student login is not available in this staff dashboard." });
      const token = randomBytes(32).toString("hex");
      sessions.set(token, { userId: user.loginId, role: user.role, expiresAt: Date.now() + 12 * 60 * 60 * 1000 });
      return json(200, { token, user: { loginId: user.loginId, role: user.role, name: user.name, department: user.department || "" } });
    } catch { return json(400, { error: "Could not sign in. Check the entered details." }); }
  }

  if (pathname === "/api/auth/recover" && request.method === "POST") {
    try {
      const body = await readJsonBody(request, 20_000), loginId = normalizeLoginId(body.loginId), store = await getAuthStore();
      const user = store.users.find(item => normalizeLoginId(item.loginId) === loginId);
      if (!user || !body.recoveryKey || hashRecoveryKey(body.recoveryKey) !== user.recoveryKeyHash) return json(401, { error: "Login ID or recovery key is incorrect." });
      if (typeof body.newPassword !== "string" || body.newPassword.length < 8) return json(400, { error: "New password must contain at least 8 characters." });
      Object.assign(user, newPasswordRecord(body.newPassword));
      const replacementKey = newRecoveryKey(); user.recoveryKeyHash = hashRecoveryKey(replacementKey);
      await persistAuthStore(store);
      return json(200, { message: "Password updated. Save your replacement recovery key now.", replacementKey });
    } catch { return json(400, { error: "Could not reset the password. Please try again." }); }
  }

  if (pathname === "/api/auth/logout" && request.method === "POST") {
    const match = String(request.headers.authorization || "").match(/^Bearer\s+(.+)$/i);
    if (match) sessions.delete(match[1]);
    return json(200, { ok: true });
  }

  if (pathname === "/api/admin/recovery-keys" && request.method === "POST") {
    const session = sessionFor(request);
    if (!session || session.role !== "admin") return json(401, { error: "Sign in as Admin to generate recovery keys." });
    try {
      const body = await readJsonBody(request, 1_000_000), store = await getAuthStore();
      const scope = body.scope === "students" ? "students" : "all";
      if (scope === "all") syncStaffAccounts(store, body.staff || []);
      const selectedUsers = store.users.filter(item => scope === "students" ? item.role === "student" : true);
      if (scope === "students" && !selectedUsers.length) return json(400, { error: "Upload the student Excel workbook first; no student accounts exist yet." });
      const rows = [["Login ID", "Role", "Name", "Department", "Recovery key"]];
      for (const user of selectedUsers) {
        const key = newRecoveryKey(); user.recoveryKeyHash = hashRecoveryKey(key);
        rows.push([user.loginId, user.role, user.name, user.department || "", key]);
      }
      await persistAuthStore(store);
      return csv(rows, "SAARTHI_Recovery_Keys.csv");
    } catch { return json(500, { error: "Could not generate recovery keys." }); }
  }

  if (pathname === "/api/students") {
    if (request.method === "GET" || request.method === "HEAD") {
      try {
        const value = JSON.parse(await readFile(sharedStudentsFile, "utf8"));
        return json(200, value);
      } catch (error) {
        if (error.code !== "ENOENT") return json(500, { error: "Could not read shared student data." });
        return json(200, { students: [], updatedAt: null });
      }
    }
    if (request.method === "PUT") {
      const session = sessionFor(request);
      if (!session || session.role !== "admin") return json(401, { error: "Admin login is required to upload student data." });
      try {
        const body = await readJsonBody(request);
        if (!Array.isArray(body.students) || body.students.length > 100_000 || body.students.some(row => !row || typeof row !== "object" || Array.isArray(row))) {
          return json(400, { error: "Upload must contain a student rows array." });
        }
        const store = await getAuthStore();
        await syncStudentAccounts(store, body.students);
        await persistAuthStore(store);
        const value = { students: body.students, updatedAt: new Date().toISOString() };
        await mkdir(sharedDataDir, { recursive: true });
        const tempFile = `${sharedStudentsFile}.tmp`;
        await writeFile(tempFile, JSON.stringify(value), "utf8");
        await rename(tempFile, sharedStudentsFile);
        return json(200, { count: value.students.length, updatedAt: value.updatedAt });
      } catch {
        return json(400, { error: "Could not save the student workbook. Check the file and try again." });
      }
    }
  }

  if (!['GET', 'HEAD'].includes(request.method || '')) {
    response.writeHead(405, { Allow: "GET, HEAD, POST, PUT" }).end("Method not allowed");
    return;
  }

  // Keep the server's private shared-data file available only through the API.
  if (pathname === "/data" || pathname.startsWith("/data/")) {
    response.writeHead(404).end("Not found");
    return;
  }

  if (!publicFiles.has(pathname)) {
    response.writeHead(404).end("Not found");
    return;
  }

  const target = path.resolve(root, `.${pathname}`);
  if (target !== root && !target.startsWith(root + path.sep)) {
    response.writeHead(403).end("Forbidden");
    return;
  }

  try {
    const body = await readFile(target);
    response.writeHead(200, {
      "Content-Type": types[path.extname(target).toLowerCase()] || "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store"
    });
    response.end(request.method === "HEAD" ? undefined : body);
  } catch {
    response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("Not found");
  }
}).listen(port, "127.0.0.1", () => {
  console.log(`SAARTHI local site: http://127.0.0.1:${port}`);
  console.log("SAARTHI server ready. Student uploads are shared through this server.");
});
