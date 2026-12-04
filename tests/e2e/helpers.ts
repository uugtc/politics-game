import {
  expect,
  type Browser,
  type BrowserContext,
  type Page,
  type APIRequestContext,
} from "@playwright/test";
export const testServer = "http://127.0.0.1:3211";
export async function advance(request: APIRequestContext, seconds: number) {
  const r = await request.post(testServer + "/__test/advance", {
    data: { seconds },
  });
  expect(r.ok()).toBe(true);
}
export async function status(request: APIRequestContext) {
  return (await request.get(testServer + "/__test/status")).json() as Promise<{
    rooms: {
      id: string;
      queue: number;
      connected: string[];
      phase: string;
      elapsed: number;
      epochs: Record<string, number>;
    }[];
  }>;
}
export async function waitQueue(request: APIRequestContext, id: string, n = 1) {
  await expect
    .poll(async () => {
      const s = await status(request);
      return s.rooms.find((r) => r.id === id)?.queue ?? 0;
    })
    .toBeGreaterThanOrEqual(n);
}
export async function guest(browser: Browser) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
  });
  await context.request.post(testServer + "/__test/guest");
  await context.addInitScript(() => {
    const received: string[] = [];
    (window as any).__received = received;
    const Native = window.WebSocket;
    window.WebSocket = class extends Native {
      constructor(url: string | URL, protocols?: string | string[]) {
        super(url, protocols);
        this.addEventListener("message", (e) => {
          if (typeof e.data === "string") received.push(e.data);
        });
      }
    };
    const open = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (...args: any[]) {
      this.addEventListener("loadend", () => {
        try {
          if (typeof this.responseText === "string")
            received.push(this.responseText);
        } catch {}
      });
      return (open as any).apply(this, args);
    };
  });
  return context;
}
export async function createPair(browser: Browser, privateRoom = true) {
  const a = await guest(browser),
    b = await guest(browser);
  const first = await a.newPage(),
    second = await b.newPage();
  await first.goto("/?mode=mayor");
  await first
    .getByRole("radio", { name: privateRoom ? "招待対戦" : "公開ルーム" })
    .check();
  await first
    .getByRole("button", {
      name: privateRoom ? "招待ルームを作成" : "公開ルームを作成",
    })
    .click();
  await expect(
    first.getByRole("heading", { name: /もう一つの陣営を/ }),
  ).toBeVisible();
  let matchId: string;
  if (privateRoom) {
    const invite = await first
      .getByLabel("招待リンク", { exact: true })
      .inputValue();
    matchId = new URL(invite).searchParams.get("match")!;
    await second.goto(invite);
  } else {
    await second.goto("/?mode=mayor");
    await second.getByRole("button", { name: "公開ルーム一覧を更新" }).click();
    const rooms = await status(a.request);
    matchId = rooms.rooms.at(-1)!.id;
    await second.getByRole("button", { name: "参加する" }).last().click();
  }
  await expect(
    first.getByRole("heading", { name: "3つの争点に立場を示す" }),
  ).toBeVisible();
  await expect(
    second.getByRole("heading", { name: "3つの争点に立場を示す" }),
  ).toBeVisible();
  await expect
    .poll(
      async () =>
        (await status(a.request)).rooms.find((r) => r.id === matchId)?.connected
          .length,
    )
    .toBe(2);
  return { a, b, first, second, matchId };
}
export async function begin(pair: Awaited<ReturnType<typeof createPair>>) {
  await pair.first
    .getByRole("button", { name: "公約を確定して準備完了" })
    .click();
  await pair.second
    .getByRole("button", { name: "公約を確定して準備完了" })
    .click();
  await waitQueue(pair.a.request, pair.matchId, 4);
  await advance(pair.a.request, 1);
  await expect(
    pair.first.getByRole("heading", { name: "陣営の行動" }),
  ).toBeVisible();
  await expect(
    pair.second.getByRole("heading", { name: "陣営の行動" }),
  ).toBeVisible();
}
export async function closePair(pair: {
  a: BrowserContext;
  b: BrowserContext;
}) {
  await pair.a.close();
  await pair.b.close();
}

export async function views(page: Page) {
  return page.evaluate(() =>
    ((window as any).__received as string[]).flatMap((raw) =>
      raw.split("\x1e").flatMap((packet) => {
        try {
          const data = JSON.parse(
            packet.startsWith("42") ? packet.slice(2) : "null",
          );
          return data?.[0] === "view" ? [data[1]] : [];
        } catch {
          return [];
        }
      }),
    ),
  );
}
export async function latestView(page: Page) {
  return (await views(page)).at(-1);
}

export async function editCrew(page: Page, label = "候補者本人") {
  if (await page.getByRole("dialog").isVisible())
    await page.keyboard.press("Escape");
  await page
    .getByRole("button", { name: `${label}の指示を編集`, exact: true })
    .click();
}
