// Keeps docs/operations.md in step with the image, the env files and the repository
// (WS-070 section 5). It does not run the guide's commands: the scripts of the image
// workflow run the same ones.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  dumpsToFixedName,
  guideBlocks,
  guideProblems,
  read,
  rehearsedNames,
  type Repository,
  ROOT,
  sectionHeadings,
  sectionText,
  thisRepository,
} from "./doc-checks";

const GUIDE = join(ROOT, "docs", "operations.md");

const SECTIONS = [
  "Before you start",
  "Install",
  "Reverse proxy and HTTPS",
  "Upgrade",
  "Backup and restore",
  "Recovering the last Admin",
  "Maintenance",
  "Health and outages",
  "Storage",
  "Logs",
];

describe("guideProblems (WS-070)", () => {
  const repository: Repository = {
    shippedCommands: new Set(["migrate"]),
    knownVariables: new Set(["APP_URL"]),
    exists: (path) => ["docs/operations.md", "compose.production.yaml"].includes(path),
  };

  it("finds nothing in a guide that matches the repository", () => {
    const guide = [
      "Run `node dist/migrate.mjs`, set `APP_URL`, read `compose.production.yaml`",
      "and [this guide](operations.md#install), or [Docker](https://docs.docker.com).",
      "",
      "```bash",
      "APP_URL=https://opanel.example.com docker compose up -d",
      "```",
    ].join("\n");

    expect(guideProblems(guide, repository)).toEqual([]);
  });

  it("names a command the image does not ship", () => {
    expect(guideProblems("`node dist/nope.mjs`", repository)).toEqual([
      "the image does not ship dist/nope.mjs",
    ]);
  });

  it("names an unknown variable, in prose or in a command", () => {
    const guide = ["Set `NOT_A_SETTING=1`.", "```bash", "OTHER_THING=2 docker compose up", "```"];

    expect(guideProblems(guide.join("\n"), repository)).toEqual([
      "unknown variable NOT_A_SETTING",
      "unknown variable OTHER_THING",
    ]);
  });

  it("names a missing file and a broken link", () => {
    const guide = "See `docker/nope/Caddyfile` and [the spec](work-specs/WS-999-nope.md).";

    expect(guideProblems(guide, repository)).toEqual([
      "missing file docker/nope/Caddyfile",
      "broken link work-specs/WS-999-nope.md",
    ]);
  });

  it("ignores words in capitals and URL paths", () => {
    expect(
      guideProblems("`TRUNCATE`, `GET /api/v1/health`, `.env.production`", repository),
    ).toEqual([]);
  });
});

describe("docs/operations.md (WS-070)", () => {
  it("exists", () => {
    expect(existsSync(GUIDE)).toBe(true);
  });

  it("has the sections of WS-070, in order", () => {
    expect(sectionHeadings(readFileSync(GUIDE, "utf8"))).toEqual(SECTIONS);
  });

  it("names only commands, variables and files that exist", () => {
    expect(guideProblems(readFileSync(GUIDE, "utf8"), thisRepository())).toEqual([]);
  });

  it("is linked from the README", () => {
    expect(read("README.md")).toContain("](docs/operations.md)");
  });
});

describe("reading the guide's blocks (WS-146)", () => {
  it("finds named and unnamed blocks, in lists too, without their indentation", () => {
    const guide = [
      "<!-- rehearsed: first -->",
      "```bash",
      "one",
      "```",
      "",
      "1. Step:",
      "",
      "   <!-- rehearsed: second -->",
      "",
      "   ```bash",
      "   (",
      "     two",
      "   )",
      "   ```",
      "",
      "```bash",
      "three",
      "```",
    ].join("\n");

    expect(guideBlocks(guide)).toEqual([
      { name: "first", body: "one\n" },
      { name: "second", body: "(\n  two\n)\n" },
      { name: undefined, body: "three\n" },
    ]);
  });

  it("knows a dump to a fixed name from one to a variable", () => {
    expect(dumpsToFixedName("exec -T db pg_dump -U opanel >opanel-backup.dump")).toBe(true);
    expect(dumpsToFixedName("exec -T db pg_dump -U opanel \\\n  > 'a.dump'")).toBe(true);
    expect(dumpsToFixedName('exec -T db pg_dump -U opanel >"$backup.part"')).toBe(false);
  });

  it("lists the blocks the rehearsal's script names", () => {
    expect(
      rehearsedNames(
        "run back-up\nif guide_block back-stop; then\nrun back-stop\ncompose run --rm",
      ),
    ).toEqual(["back-up", "back-stop"]);
  });
});

describe("installing a release (WS-195)", () => {
  const guide = read("docs/operations.md");

  it("installs from a published release first, and from a checkout second", () => {
    const install = sectionText(guide, "Install");
    const release = install.indexOf("From a release");
    const checkout = install.indexOf("From a checkout");
    expect(release).toBeGreaterThan(-1);
    expect(checkout).toBeGreaterThan(release);
    expect(install).toContain("OPANEL_IMAGE=ghcr.io/magalvo/symdeck:");
  });

  // A reference with a digest is never built by Compose; one without it would be built from
  // the checkout under the published name (WS-195, deviation 1).
  it("names the published image only by tag and digest", () => {
    for (const text of [guide, read(".env.production.example")]) {
      for (const match of text.matchAll(/ghcr\.io\/magalvo\/symdeck:[^\s`'"]*/g)) {
        expect(match[0]).toMatch(/:[\w.<>-]+@sha256:/);
      }
    }
  });

  it("takes the example install's image from OPANEL_IMAGE", () => {
    expect(read("docker/production/services.yaml")).toContain(
      "image: ${OPANEL_IMAGE:-opanel-app:local}",
    );
    expect(read(".env.production.example")).toMatch(/^# OPANEL_IMAGE=/m);
    expect(read(".env.example")).toMatch(/OPANEL_IMAGE/);
  });
});

describe("the upgrade in docs/operations.md (WS-146)", () => {
  const guide = read("docs/operations.md");

  it("pulls or builds, stops, backs up, names the image, migrates and starts, in that order", () => {
    const upgrade = sectionText(guide, "Upgrade").split("\n### ")[0] ?? "";
    const compose = "docker compose -f compose.production.yaml";
    const order = [
      "<!-- rehearsed: upgrade-pull -->",
      "<!-- rehearsed: upgrade-build -->",
      `${compose} stop app`,
      "](#backing-up)", // the backup's own block is in "Backing up"
      "<!-- rehearsed: upgrade-name -->",
      `${compose} run --rm migrate`,
      `${compose} up -d`,
    ].map((step) => upgrade.indexOf(step));

    expect(order).not.toContain(-1);
    expect(order).toEqual(order.toSorted((a, b) => a - b));
  });

  // Every `run --rm app` runs `migrate` first, from the image that has the name: the pause
  // must cover the whole time a new image has it (WS-146, deviation 1).
  it("pauses maintenance before the build, and resumes it after the check", () => {
    const upgrade = sectionText(guide, "Upgrade").split("\n### ")[0] ?? "";
    const order = [
      "Pause scheduled maintenance",
      "<!-- rehearsed: upgrade-runs -->",
      "<!-- rehearsed: upgrade-pull -->",
      "<!-- rehearsed: upgrade-check -->",
      "resume scheduled maintenance",
    ].map((step) => upgrade.indexOf(step));

    expect(order).not.toContain(-1);
    expect(order).toEqual(order.toSorted((a, b) => a - b));
  });

  it("pauses maintenance before going back", () => {
    const back = sectionText(guide, "Upgrade").split("\n### Going back\n")[1] ?? "";
    const order = [
      "Pause scheduled maintenance",
      "<!-- rehearsed: back-stop -->",
      "Start the old version, with",
      "resume scheduled maintenance",
    ].map((step) => back.lastIndexOf(step));

    expect(order).not.toContain(-1);
    expect(order).toEqual(order.toSorted((a, b) => a - b));
  });

  const block = (name: string) =>
    guideBlocks(guide)
      .find((found) => found.name === name)
      ?.body.trim()
      .split("\n");

  // Until the env file names the new image, everything runs the old one (WS-195).
  it("abandons an upgrade by giving back the checkout, then starting", () => {
    expect(block("upgrade-abandon")).toEqual([
      "git checkout <old revision>",
      "docker compose -f compose.production.yaml start app",
    ]);
  });

  it("gets the new image under its own name, renaming none (WS-195)", () => {
    expect(block("upgrade-pull")).toEqual([
      "git fetch --tags",
      "git checkout <version>",
      "docker pull <new image>",
    ]);
    expect(block("upgrade-build")).toEqual([
      "git fetch --tags",
      "git checkout <version>",
      'OPANEL_IMAGE="opanel-app:$(git rev-parse --short HEAD)" docker compose -f compose.production.yaml build',
    ]);
    expect(guide).not.toContain("docker tag");
  });

  it("names the new image in the env file after the backup, and the old one to go back", () => {
    const naming = (image: string) => [
      "sed -i '/^OPANEL_IMAGE=/d' .env.production",
      `echo 'OPANEL_IMAGE=${image}' >>.env.production`,
    ];
    expect(block("upgrade-name")).toEqual(naming("<new image>"));
    expect(block("old-version")).toEqual([
      "git checkout <old revision>",
      ...naming("<old image>"),
      "docker compose -f compose.production.yaml up -d",
    ]);
  });

  it("writes no dump straight to a fixed file name", () => {
    const fixed = guideBlocks(guide).filter((block) => dumpsToFixedName(block.body));

    expect(fixed).toEqual([]);
  });

  // Without --no-deps, Compose first runs `migrate`, from the image the env file names
  // (WS-244).
  it("starts the app alone for maintenance and recovery, in rehearsed blocks", () => {
    const runs = guideBlocks(guide).flatMap(
      (found) => found.body.match(/run --rm(?: [-\w]+)* app\b.*/g) ?? [],
    );

    expect(runs.length).toBeGreaterThanOrEqual(3);
    for (const command of runs) expect(command).toMatch(/run --rm (?:-T )?--no-deps /);
    expect(block("recover-admin")?.join("\n")).toContain(
      "run --rm --no-deps app node dist/recover-admin.mjs --email <admin email>",
    );
    expect(block("maintenance-run")?.join("\n")).toContain(
      "run --rm --no-deps app node dist/maintenance.mjs",
    );
    expect(block("maintenance-cron")?.join("\n")).toMatch(
      /^15 3 \* \* \* cd \/srv\/opanel && .* run --rm -T --no-deps app node dist\/maintenance\.mjs$/,
    );
  });

  it("tells an install with the old crontab line to change it, before the pause", () => {
    const upgrade = sectionText(guide, "Upgrade").split("\n### ")[0] ?? "";
    const change = upgrade.indexOf("run --rm -T app");

    expect(change).toBeGreaterThan(-1);
    expect(upgrade.indexOf("Pause scheduled maintenance")).toBeGreaterThan(change);
    expect(upgrade.slice(change, upgrade.indexOf("Pause scheduled maintenance"))).toContain(
      "[Maintenance](#maintenance)",
    );
  });

  it("goes back from a version that migrated and never started by the restore", () => {
    const back = sectionText(guide, "Upgrade").split("\n### Going back\n")[1] ?? "";
    const succeeded = back.indexOf("**If `migrate` succeeded**");

    expect(succeeded).toBeGreaterThan(-1);
    expect(back.slice(succeeded)).toMatch(/never started[^.]*restore/);
    expect(back.indexOf("<!-- rehearsed: back-restore -->")).toBeGreaterThan(succeeded);
  });

  it("has every block the rehearsal runs exactly once, and no other named block", () => {
    const script = existsSync(join(ROOT, "scripts/rehearse-upgrade.sh"))
      ? read("scripts/rehearse-upgrade.sh")
      : "";
    const inGuide = guideBlocks(guide).flatMap((block) => block.name ?? []);

    expect(rehearsedNames(script)).not.toEqual([]);
    expect(inGuide.toSorted()).toEqual(rehearsedNames(script).toSorted());
  });
});
