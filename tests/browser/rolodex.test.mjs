import { chromium } from "playwright-core";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { fixture } from "./fixture.mjs";

let browser;
before(async () => {
  const chrome = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: "chrome" };
  browser = await chromium.launch({
    ...chrome,
    headless: true,
    args: ["--disable-background-networking", "--disable-component-update", "--host-resolver-rules=MAP * ~NOTFOUND"],
  });
});
after(async () => {
  await browser?.close();
});

const role = (p, r, name) => p.getByRole(r, { name, exact: true });
const btn = (p, name) => role(p, "button", name);
const click = (p, name) => btn(p, name).click();
const row = (p, id) => p.locator('[data-contact-id="' + id + '"]');
const openContact = (p, id) => row(p, id).locator("button").first().click();
const visible = (l) => l.waitFor({ state: "visible" });
const hidden = (l) => l.waitFor({ state: "hidden" });
const editor = (p) => p.getByLabel("Write a note", { exact: true });
const waitForWrite = (p, path) =>
  p.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/api/rolodex/" + path);
const savedNote = "Green tea in Lisbon";
const cases = {
  async retry(p, db) {
    await click(p, "Try again");
    await visible(row(p, 1));
    assert.equal(db.firstLoad, false);
  },
  async profile(p, db) {
    await openContact(p, 1);
    await visible(p.getByText("First contact timeline", { exact: true }));
    await editor(p).fill(savedNote);
    const saved = waitForWrite(p, "notes"),
      started = p.waitForRequest((r) => r.url().endsWith("/api/rolodex/notes") && r.method() === "POST");
    await click(p, "Save");
    await started;
    await openContact(p, 2);
    await visible(p.getByText("Second contact timeline", { exact: true }));
    assert.equal(await editor(p).inputValue(), "");
    await editor(p).fill("Unsaved for Jules");
    db.releaseNote();
    await saved;
    assert.equal(db.contacts[0].notes[0].note, savedNote);
    assert.equal(db.contacts[1].notes.length, 1);
    assert.equal(await editor(p).inputValue(), "Unsaved for Jules");
    assert.equal(await p.getByText(savedNote, { exact: true }).count(), 0);
    await openContact(p, 1);
    await visible(p.getByText(savedNote, { exact: true }));
    assert.equal(await editor(p).inputValue(), "");

    await click(p, "Close panel");
    await hidden(editor(p));
  },
  async todo(p, db) {
    await row(p, 1).locator("button").first().click({ button: "right" });
    await role(p, "menuitem", "Add To Do").click();
    const field = p.getByPlaceholder("What needs to be done?");
    await field.fill("Send research brief");
    const saved = waitForWrite(p, "todos");
    await click(p, "Add To Do");
    await saved;
    await hidden(field);
    assert.equal(db.todos[0].contactId, 1);
    const task = p.getByText("Send research brief", { exact: true });
    if (!(await task.isVisible())) await click(p, "To dos");
    await visible(task);
  },
  async boost(p, db) {
    await click(p, "Confidence boost");
    await click(p, "Add compliment");
    const field = p.getByPlaceholder(/Quote text/);
    await field.fill("Excellent work");
    await p.getByPlaceholder("From (optional)").fill("Jamie");
    const saved = waitForWrite(p, "compliments");
    await btn(p, "Add").last().click();
    await saved;
    await hidden(field);
    assert.equal(db.compliments[0].compliment, "Excellent work");
    await visible(p.getByText(/Excellent work/).first());
  },
  async search(p, db) {
    await click(p, "Search people");
    await role(p, "textbox", "Search contacts").fill("Moss");
    await p.getByText("Save 2 as list", { exact: true }).click();
    await p.getByPlaceholder("List name").fill("Our peers");
    await click(p, "Create");
    await visible(btn(p, "Our peers"));
    assert.deepEqual([...db.lists[0].member_ids].sort(), [1, 2]);
    await visible(row(p, 1));
    await visible(row(p, 2));
  },
  async add(p, db) {
    await click(p, "All");
    await click(p, "Add");
    await click(p, "Add by Name");
    await p.getByPlaceholder("John Doe").fill("Rio Demo");
    await click(p, "Add Contact");
    await visible(row(p, 3));
    assert.equal(db.contacts[2].name, "Rio Demo");
  },
  async discover(p, db) {
    await click(p, "Lists");
    await click(p, "Discover people on X");
    const field = p.getByLabel("X username");
    await field.fill("@demo");
    await field.press("Enter");
    await click(p, "Add @pal to People");
    await hidden(btn(p, "Add @pal to People"));
    assert.equal(db.contacts[2].x_profile.username, "pal");
    await click(p, "Close Discover");
    await hidden(field);
  },
  async rollback(p) {
    await click(p, "To dos");
    const response = p.waitForResponse((r) => r.request().method() === "PATCH");
    await click(p, "Complete Call Jamie");
    assert.equal((await response).status(), 503);
    await visible(btn(p, "Complete Call Jamie"));
  },
  async draft(p) {
    await openContact(p, 1);
    await editor(p).fill("Keep my draft");
    await editor(p).press("Control+k");
    await visible(role(p, "textbox", "Search contacts"));
    await p.keyboard.press("Escape");
    await hidden(role(p, "textbox", "Search contacts"));
    // The sheet closes on a delayed transition. Verify the draft after that
    // transition using the browser's own animation state.
    await p.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))));
    assert.equal(await editor(p).inputValue(), "Keep my draft");
    await editor(p).press("Escape");
    await hidden(editor(p));
  },
  async mobile(p) {
    const fits = async (label) => {
      const size = await p.evaluate(() => [document.documentElement.clientWidth, document.documentElement.scrollWidth]);
      assert.ok(size[1] <= 391 && size[0] === 390, label + " " + size);
    };
    await visible(row(p, 1));
    await fits("list");
    await openContact(p, 1);
    await visible(editor(p));
    await fits("profile");
    await click(p, "Close panel");
    await hidden(editor(p));
    await click(p, "Search people");
    await visible(role(p, "textbox", "Search contacts"));
    await fits("search");
  },
};

for (const [name, run] of Object.entries(cases)) {
  test("Rolodex / " + name, { timeout: 30000 }, async () => {
    const { p, db } = await fixture(browser, name);
    try {
      if (name !== "retry") await visible(row(p, 1));
      await run(p, db);
      assert.deepEqual(db.errors, []);
    } finally {
      db.releaseNote();
      await p.context().close();
    }
  });
}
