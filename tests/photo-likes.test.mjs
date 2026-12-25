import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import React, { act, useState } from "react";

const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost" });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
Object.defineProperty(globalThis, "navigator", { value: dom.window.navigator, configurable: true });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const { createRoot } = await import("react-dom/client");
const { usePhotoLikes } = await import("../hooks/usePhotoLikes.ts");
const { default: LikeButton } = await import("../components/gallery/LikeButton.tsx");
const h = React.createElement;
const photos = [{ id: "a", like_count: 2 }, { id: "b", like_count: 0 }];

function Gallery() {
  const { getInfo, toggleLike } = usePhotoLikes("event", photos);
  const [open, setOpen] = useState(false);
  function button(photo, name) {
    const info = getInfo(photo);
    return h("div", { "data-testid": name }, h(LikeButton, {
      ...info, onToggle: () => void toggleLike(photo),
    }));
  }
  return h(React.Fragment, null,
    button(photos[0], "thumbnail"),
    button(photos[1], "other"),
    h("button", { "data-testid": "open", onClick: () => setOpen(!open) }, "viewer"),
    open && button(photos[0], "viewer"),
  );
}

function response(data, ok = true) {
  return { ok, json: async () => data };
}

function createDatabase() {
  photos[0].like_count = 2;
  photos[1].like_count = 0;
  const liked = new Set();
  const counts = new Map([["a", 2], ["b", 0]]);
  let hold;
  let failure;
  let posts = 0;
  globalThis.fetch = async (url, options) => {
    const query = new URL(url, "http://localhost").searchParams;
    if (options?.method === "POST") {
      posts++;
      if (hold) { const wait = hold; hold = undefined; await wait; }
      if (failure === "reject") { failure = undefined; return response({ success: false }, false); }
      const { photoId } = JSON.parse(options.body);
      const next = !liked.has(photoId);
      if (next) liked.add(photoId); else liked.delete(photoId);
      counts.set(photoId, counts.get(photoId) + (next ? 1 : -1));
      if (failure === "lost") { failure = undefined; throw new Error("Response lost"); }
      return response({ success: true, liked: next });
    }
    if (query.has("photoIds")) {
      return response({ success: true, likedIds: query.get("photoIds").split(",").filter(id => liked.has(id)) });
    }
    const id = query.get("photoId");
    return response({ success: true, liked: liked.has(id), count: counts.get(id) });
  };
  return {
    liked, counts,
    get posts() { return posts; },
    fail(mode) { failure = mode; },
    delay() { let release; hold = new Promise(resolve => { release = resolve; }); return release; },
  };
}

async function mount() {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(h(Gallery)));
  const button = name => container.querySelector(`[data-testid="${name}"] button`) ?? container.querySelector(`button[data-testid="${name}"]`);
  const click = async name => act(async () => { button(name).click(); });
  const check = (name, liked, count) => {
    assert.equal(button(name).getAttribute("aria-label"), liked ? "いいねを取り消す" : "いいねする");
    assert.equal(button(name).textContent, String(count));
  };
  return { button, click, check, close: async () => { await act(async () => root.unmount()); container.remove(); } };
}

test("thumbnail and viewer share likes and survive remount", async () => {
  const db = createDatabase();
  let ui = await mount();
  await ui.click("thumbnail");
  ui.check("thumbnail", true, 3);
  await ui.click("open");
  ui.check("viewer", true, 3);
  await ui.click("viewer");
  ui.check("thumbnail", false, 2);
  await ui.click("viewer");
  ui.check("thumbnail", true, 3);
  await ui.close();
  // A page reload receives fresh counts from the photo RPC.
  for (const photo of photos) photo.like_count = db.counts.get(photo.id);
  ui = await mount();
  ui.check("thumbnail", true, 3);
  assert.equal(db.liked.has("a"), true);
  await ui.close();
});

test("delayed requests lock both controls and serialize writes", async () => {
  const db = createDatabase();
  const ui = await mount();
  await ui.click("open");
  const release = db.delay();
  await ui.click("thumbnail");
  ui.check("viewer", true, 3);
  assert.equal(ui.button("viewer").disabled, true);
  await ui.click("viewer");
  await ui.click("other");
  assert.equal(db.posts, 1);
  await act(async () => release());
  assert.equal(db.posts, 2);
  assert.equal(ui.button("viewer").disabled, false);
  await ui.click("viewer");
  ui.check("thumbnail", false, 2);
  await ui.close();
});

test("failed writes roll back and lost responses reconcile with the database", async () => {
  const db = createDatabase();
  const ui = await mount();
  await ui.click("open");
  const originalError = console.error;
  console.error = () => {};
  try {
    db.fail("reject");
    await ui.click("viewer");
    ui.check("thumbnail", false, 2);
    db.fail("lost");
    await ui.click("thumbnail");
    ui.check("viewer", true, 3);
    assert.equal(db.liked.has("a"), true);
  } finally {
    console.error = originalError;
    await ui.close();
  }
});
