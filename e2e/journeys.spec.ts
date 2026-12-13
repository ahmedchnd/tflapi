import { expect, test } from "@playwright/test";

test("dashboard shows a network summary and the empty journeys state", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Demo mode: showing saved sample data")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Network now" })).toBeVisible();
  await expect(page.getByText(/Good service on \d+ of \d+ lines/)).toBeVisible();
  await expect(page.getByText("Save the journeys you make most")).toBeVisible();
  await expect(page.getByText(/Updated \d{2}:\d{2}/).first()).toBeVisible();
});

test("add, open, edit, pin and delete a saved journey", async ({ page }) => {
  await page.goto("/journeys/new");

  // Keyboard-driven autocomplete for the origin.
  const from = page.getByRole("combobox", { name: "From" });
  await from.fill("Blackfriars");
  await expect(page.getByRole("option").first()).toBeVisible();
  await from.press("Enter");
  await expect(page.getByText("Blackfriars", { exact: true }).first()).toBeVisible();

  await page.getByRole("combobox", { name: "To" }).fill("Euston");
  await page.getByRole("option", { name: /^Euston/ }).first().click();

  // Route preview from the (demo) Journey Planner, with disruption matching.
  await expect(page.getByRole("radio").first()).toBeChecked();
  await expect(page.getByText("Your usual route").first()).toBeVisible();
  await page.getByRole("textbox", { name: /^Name/ }).fill("Work trip");
  await page.getByRole("button", { name: "Save journey" }).click();

  // Journey details
  await expect(page).toHaveURL(/\/journeys\/[\w-]+$/);
  await expect(page.getByRole("heading", { name: "Work trip" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Current journey options" })).toBeVisible();
  await expect(page.getByText(/Severe Delays on the District line/).first()).toBeVisible();
  await expect(page.getByText("Reported for the whole line").first()).toBeVisible();

  // Dashboard + journeys list show it, with an explanation.
  await page.goto("/");
  const card = page.getByRole("article", { name: "Work trip" });
  await expect(card).toBeVisible();
  await expect(card.getByText("Major disruption")).toBeVisible();
  await expect(card.getByRole("link", { name: "Find alternatives" })).toBeVisible();

  // Alternatives
  await card.getByRole("link", { name: "Find alternatives" }).click();
  await expect(page.getByRole("heading", { name: "Alternative routes" })).toBeVisible();
  await expect(page.getByText(/Your usual route is affected on/)).toBeVisible();

  // Edit name
  await page.goto("/journeys");
  await page.getByRole("link", { name: "Edit Work trip" }).click();
  await page.getByRole("textbox", { name: /^Name/ }).fill("Office");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("heading", { name: "Office" })).toBeVisible();

  // Pin, then delete with confirmation
  await page.goto("/journeys");
  await page.getByRole("button", { name: "Pin Office" }).click();
  await expect(page.getByRole("button", { name: "Unpin Office" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Delete Office" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByText("No saved journeys yet")).toBeVisible();
});

test("an affected journey raises one in-app alert, not repeated", async ({ page }) => {
  await page.goto("/journeys/new");
  await page.getByRole("combobox", { name: "From" }).fill("Blackfriars");
  await page.getByRole("option").first().click();
  await page.getByRole("combobox", { name: "To" }).fill("Euston");
  await page.getByRole("option", { name: /^Euston/ }).first().click();
  await expect(page.getByRole("radio").first()).toBeChecked();
  await page.getByRole("button", { name: "Save journey" }).click();
  await expect(page).toHaveURL(/\/journeys\/[\w-]+$/);
  await page.goto("/");
  await expect(page.getByRole("article").first().getByText("Major disruption")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("article").first().getByText("Major disruption")).toBeVisible();
  await page.goto("/alerts");
  await expect(page.getByText(/major disruption/i).first()).toBeVisible();
  await expect(page.getByRole("listitem")).toHaveCount(1);
});

test("network status filters by mode", async ({ page }) => {
  await page.goto("/network");
  await expect(page.getByText(/lines with reported issues|No disruption reported/)).toBeVisible();
  await page.getByRole("button", { name: "DLR" }).click();
  await expect(page.getByText("DLR", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Buses" }).click();
  await expect(page.getByLabel("Find a bus route")).toBeVisible();
});

test("live arrivals for a stop and favourites", async ({ page }) => {
  await page.goto("/explore");
  await page.getByRole("combobox", { name: "Station or stop" }).fill("Waterloo");
  await page.getByRole("option", { name: /^Waterloo/ }).first().click();
  await expect(page).toHaveURL(/\/explore\/HUBWAT/);
  await expect(page.getByText("Demo predictions")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Waterloo Underground Station" })).toBeVisible();
  await page.getByRole("button", { name: "Save stop" }).click();
  await page.goto("/explore");
  await expect(page.getByRole("link", { name: /Waterloo/ })).toBeVisible();
});

test("a journey with a usual time is 'up next' with departures and planned works", async ({ page }) => {
  // Usual time = 15 minutes from now (London), every day, so it is always "up next".
  const soon = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hour12: false }).format(
    new Date(Date.now() + 15 * 60_000),
  );
  await page.goto("/journeys/new");
  await page.getByRole("combobox", { name: "From" }).fill("Waterloo");
  await page.getByRole("option", { name: /^Waterloo/ }).first().click();
  await page.getByRole("combobox", { name: "To" }).fill("Euston");
  await page.getByRole("option", { name: /^Euston/ }).first().click();
  await expect(page.getByRole("radio").first()).toBeChecked();
  await page.getByRole("textbox", { name: /^Name/ }).fill("Commute");
  await page.getByLabel("I make this journey at a regular time").check();
  const days = page.getByRole("group", { name: "Days" });
  for (const d of ["Sat", "Sun"]) {
    const b = days.getByRole("button", { name: d });
    if ((await b.getAttribute("aria-pressed")) !== "true") await b.click();
  }
  await page.getByLabel("Usual departure time").fill(soon);
  await page.getByRole("button", { name: "Save journey" }).click();
  await expect(page).toHaveURL(/\/journeys\/[\w-]+$/);
  await expect(page.getByText(`Usually: Every day · ${soon}`)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Leaving now?" })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Coming up in the next 7 days/ })).toBeVisible();

  await page.goto("/");
  const card = page.getByRole("article", { name: "Commute" });
  await expect(card.getByText(`Up next · ${soon}`)).toBeVisible();
  await expect(card.getByText(/Next Northern line departures/)).toBeVisible();
  await expect(card.getByRole("button", { name: "Hide departures" })).toBeVisible();
});

test("network status shows planned works for the next 7 days", async ({ page }) => {
  await page.goto("/network");
  await page.getByRole("button", { name: /Planned · next 7 days/ }).click();
  await expect(page.getByText(/Planned changes on \d+ lines? in the next 7 days/)).toBeVisible();
  await page.getByRole("button", { name: "Now", exact: true }).click();
  await expect(page.getByText(/lines with reported issues|No disruption reported/)).toBeVisible();
});

test("choose your lines for Network now; every line is still under All lines", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Choose lines" }).click();
  await expect(page.getByRole("heading", { name: "Choose your lines" })).toBeVisible();
  const tube = page.getByRole("group", { name: "Underground" });
  await tube.getByRole("button", { name: /District/ }).click();
  await tube.getByRole("button", { name: /Victoria/ }).click();
  await expect(tube.getByRole("button", { name: /District/ })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("link", { name: "Done" }).click();

  const mine = page.getByRole("list", { name: "Your lines" });
  await expect(mine.getByRole("listitem")).toHaveCount(2);
  await expect(mine.getByText("District", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Edit lines" })).toBeVisible();
  await page.getByRole("link", { name: /All lines/ }).click();
  await expect(page.getByRole("heading", { name: "Network status" })).toBeVisible();

  // Removing all lines restores the whole-network summary.
  await page.goto("/network/my-lines");
  await page.getByRole("button", { name: "Clear all" }).click();
  await page.goto("/");
  await expect(page.getByText(/Good service on \d+ of \d+ lines/)).toBeVisible();
});

test("a stop page links to its location in Google Maps", async ({ page }) => {
  await page.goto("/explore/HUBWAT");
  const maps = page.getByRole("link", { name: /in Google Maps/ });
  await expect(maps).toHaveAttribute("href", /^https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=51\.\d+,-0\.\d+$/);
  await expect(maps).toHaveAttribute("target", "_blank");
});

test("current issues are marked live and long notices expand", async ({ page }) => {
  await page.goto("/");
  const card = page.locator("section[aria-labelledby=network-heading]");
  await expect(card.getByTitle("Happening now, according to TfL").first()).toBeVisible();
  const more = card.getByRole("button", { name: "See more" }).first();
  await expect(more).toHaveAttribute("aria-expanded", "false");
  await more.click();
  await expect(card.getByRole("button", { name: "See less" })).toHaveAttribute("aria-expanded", "true");
});
