import { join } from "node:path";
import assert from "node:assert/strict";

const build = process.cwd();
const next = join(build, ".next");
const origin = "http://127.0.0.1:64444";
const now = () => new Date().toISOString();

function makeContact(id, name) {
  return {
    id,
    name,
    hidden: false,
    created_at: now(),
    last_touchpoint: now(),
    custom_bio: null,
    custom_location: null,
    website_url: null,
    custom_profile_image_url: null,
    x_profile: null,
    linkedin_profile: null,
    touchpoints: [],
    calendar_events: [],
    websites: [],
    compliments: [],
    contact_info: [],
    notes: [
      {
        id: id * 100,
        note: id === 1 ? "First contact timeline" : "Second contact timeline",
        source_type: "rolodex",
        created_at: now(),
        calendar_event_id: null,
      },
    ],
  };
}
// Serve the built page and its chunks from disk. Every HTTP request and
// WebSocket is intercepted, including authentication, live data and analytics.
export async function fixture(browser, test) {
  const mobile = test === "mobile";
  const ctx = await browser.newContext({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 960 },
    isMobile: mobile,
    hasTouch: mobile,
    serviceWorkers: "block",
  });
  const db = {
    user: {
      id: "user-a",
      email: "zoe@example.test",
      fullName: "Zoe Demo",
      customAvatarUrl: null,
      avatarUrl: null,
      defaultListId: null,
    },
    contacts: [makeContact(1, "Jamie Moss"), makeContact(2, "Jules Moss")],
    lists: [],
    todos: [],
    compliments: [],
    errors: [],
    firstLoad: test === "retry",
  };
  if (test === "rollback")
    db.todos.push({
      id: 1,
      contactId: 1,
      contactName: "Jamie Moss",
      task: "Call Jamie",
      completed: false,
      dueDate: "",
      createdAt: now(),
    });
  const delayed = new Promise((resolve) => {
    db.releaseNote = resolve;
  });
  await ctx.routeWebSocket(/.*/, () => {});
  await ctx.route("**/*", async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      path = url.pathname;
    const ok = (json = { success: true }) => route.fulfill({ json });
    const fail = (error, status = 500) => route.fulfill({ status, json: { error } });
    try {
      if (url.origin !== origin) return await route.fulfill({ status: 204 });
      if (path.startsWith("/_next/static/"))
        return await route.fulfill({ path: join(next, path.slice("/_next/".length)) });
      if (path === "/app/rolodex" || path === "/app/settings") {
        const rsc = req.headers().rsc === "1" || url.searchParams.has("_rsc");
        return await route.fulfill({
          path: join(next, "server/app", path + (rsc ? ".rsc" : ".html")),
          contentType: rsc ? "text/x-component" : "text/html; charset=utf-8",
        });
      }
      if (path === "/_next/image" && url.searchParams.get("url") === "/brand/logo_square_new.png")
        return await route.fulfill({ path: join(build, "public/brand/logo_square_new.png") });
      if (path.startsWith("/brand/")) return await route.fulfill({ path: join(build, "public", path) });
      if (!path.startsWith("/api/")) return await route.fulfill({ status: 204 });
      const key = req.method() + " " + path;
      const data = req.postData() ? req.postDataJSON() : {};
      if (path.endsWith("/generate-summary")) return await ok({ skipped: true });
      switch (key) {
        case "GET /api/user/profile":
          return await ok({ user: db.user, profile: { linked_emails: [db.user.email] } });
        case "GET /api/rolodex/contacts":
          if (db.firstLoad) {
            db.firstLoad = false;
            return await fail("Transient contact outage", 503);
          }
          return await ok({ contacts: db.contacts });
        case "GET /api/rolodex/locations":
          return await ok({ locations: [] });
        case "GET /api/rolodex/todos":
          return await ok({ todos: db.todos });
        case "GET /api/rolodex/compliments":
          return await ok({ compliments: db.compliments });
        case "GET /api/rolodex/lists":
          return await ok({ lists: db.lists });
        case "GET /api/rolodex/imessages":
          return await ok({ messages: [] });
        case "GET /api/rolodex/notes/search":
          return await ok({ results: [] });
        case "POST /api/rolodex/notes": {
          const who = db.contacts.find((c) => c.id === data.people_id);
          assert.ok(who);
          const note = { id: 801, note: data.note, source_type: "rolodex", created_at: now(), calendar_event_id: null };
          if (test === "profile") await delayed;
          who.notes.unshift(note);
          return await ok({ note });
        }
        case "POST /api/rolodex/todos": {
          const who = db.contacts.find((c) => c.id === data.people_id);
          assert.ok(who);
          const todo = {
            id: 701,
            task: data.task,
            contactId: who.id,
            contactName: who.name,
            dueDate: data.due_date ?? "",
            createdAt: now(),
            completed: false,
          };
          db.todos.unshift(todo);
          return await ok({ todo });
        }
        case "PATCH /api/rolodex/todos": {
          if (test === "rollback") return await fail("Could not save task", 503);
          const todo = db.todos.find((t) => t.id === data.id);
          if ("due_date" in data) todo.dueDate = data.due_date ?? "";
          if ("completed" in data) todo.completed = data.completed;
          return await ok({ todo });
        }
        case "POST /api/rolodex/compliments": {
          const compliment = {
            id: 601,
            source_name: data.source_name,
            compliment: data.compliment,
            context: data.context ?? null,
            image_url: null,
            created_at: now(),
            received_at: null,
          };
          db.compliments.unshift(compliment);
          return await ok({ compliment });
        }
        case "POST /api/rolodex/lists": {
          const list = {
            id: 301,
            color: "#999",
            emoji: null,
            pinned: false,
            name: data.name,
            member_ids: data.people_ids ?? [],
            member_count: data.people_ids?.length ?? 0,
            stages: [],
            member_stages: {},
          };
          db.lists.push(list);
          return await ok({ list });
        }
        case "GET /api/x/top-interactions": {
          assert.equal(url.searchParams.get("username"), "demo");
          return await ok({
            username: "demo",
            tweetCount: 6,
            timeRange: { start: now(), end: now() },
            topInteractions: [
              {
                username: "pal",
                name: "Friend Demo",
                profileUrl: "https://x.com/pal",
                count: 3,
                types: { mentions: 3, replies: 0, quotes: 0, retweets: 0 },
              },
            ],
          });
        }
        case "POST /api/rolodex/contacts": {
          const contact = makeContact(db.contacts.length + 1, data.name || "Friend Demo");
          contact.notes = [];
          if (data.handle)
            contact.x_profile = {
              username: data.handle.replace(/^@/, ""),
              display_name: contact.name,
              profile_image_url: null,
            };
          db.contacts.push(contact);
          return await ok({ contact });
        }
        default:
          db.errors.push("Unhandled fixture request " + key);
          return await fail("Unmocked request");
      }
    } catch (e) {
      db.errors.push(path + " " + e.message);
      await route.abort().catch(() => {});
    }
  });
  const p = await ctx.newPage();
  p.setDefaultTimeout(10000);
  p.on("pageerror", (e) => db.errors.push(e.message));
  await p.goto(origin + "/app/rolodex");
  return { p, db };
}
