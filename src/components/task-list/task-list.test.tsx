import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { LABELS, opa, page, uiLabel } from "@/components/board/test-data";
import { calls, hold, installFetch, on, problem } from "@/components/fake-api";
import { InterfaceLanguageProvider } from "@/components/interface-language";

import { done, item, listUrl, ops, PROJECTS, todo } from "./test-data";

// The list view (WS-130 section 4, tests 7 and 8).

const navigation = { replace: vi.fn(), search: new URLSearchParams(), pathname: "/tasks" };

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: navigation.replace, refresh: vi.fn(), push: vi.fn() }),
  usePathname: () => navigation.pathname,
  useSearchParams: () => navigation.search,
}));

const { TaskList } = await import("./task-list");

function rowKeys(): string[] {
  const table = screen.getByRole("table", { name: "Tasks" });
  return within(table)
    .getAllByRole("row")
    .slice(1)
    .map((row) => within(row).getAllByRole("cell").at(0)?.textContent ?? "");
}

function listReads(): string[] {
  return calls("GET")
    .map(([url]) => url)
    .filter((url) => url.startsWith("/api/v1/tasks"));
}

beforeEach(() => {
  installFetch();
  navigation.replace.mockReset();
  navigation.search = new URLSearchParams();
  navigation.pathname = "/tasks";
  on(PROJECTS, page([opa, ops]));
});

// WS-201: the list inside one project, at /projects/KEY/list.
describe("TaskList for one project (WS-201 test 2)", () => {
  beforeEach(() => {
    navigation.pathname = "/projects/OPA/list";
  });

  it("sends the project on every read: the first, a new order, Load more and Refresh", async () => {
    on(listUrl("-updated", "projectId=OPA"), page([item(1, todo)], "next"));
    on(listUrl("-updated", "projectId=OPA", "next"), page([item(2, todo)]));
    on(listUrl("key", "projectId=OPA"), page([item(1, todo)]));
    const user = userEvent.setup();
    render(<TaskList projectKey="OPA" />);
    await waitFor(() => {
      expect(rowKeys()).toEqual(["OPA-1"]);
    });

    await user.click(screen.getByRole("button", { name: "Load more" }));
    await waitFor(() => {
      expect(rowKeys()).toEqual(["OPA-1", "OPA-2"]);
    });
    await user.click(screen.getByRole("button", { name: "Sort by Key" }));
    await user.click(screen.getByRole("button", { name: "Refresh" }));

    await waitFor(() => {
      expect(listReads()).toHaveLength(4);
    });
    expect(listReads()).toEqual([
      listUrl("-updated", "projectId=OPA").slice(4),
      listUrl("-updated", "projectId=OPA", "next").slice(4),
      listUrl("key", "projectId=OPA").slice(4),
      listUrl("key", "projectId=OPA").slice(4),
    ]);
    expect(navigation.replace).toHaveBeenLastCalledWith("/projects/OPA/list?sort=key", {
      scroll: false,
    });
  });

  it("ignores another project named in the URL, and says so", async () => {
    navigation.search = new URLSearchParams(`projectId=${ops.id}&type=bug`);
    on(listUrl("-updated", "projectId=OPA&type=bug"), page([item(1, todo)]));
    render(<TaskList projectKey="OPA" />);

    await waitFor(() => {
      expect(rowKeys()).toEqual(["OPA-1"]);
    });
    expect(listReads()).toEqual([listUrl("-updated", "projectId=OPA&type=bug").slice(4)]);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Some filters in this link were not understood and are ignored.",
    );
  });
});

describe("TaskList for one project: its filters (WS-201 test 3)", () => {
  beforeEach(() => {
    navigation.pathname = "/projects/OPA/list";
  });

  it("has no Project menu or project chip, and the other filters read this project's list", async () => {
    on(listUrl("-updated", "projectId=OPA"), page([item(1, todo), item(2, done)]));
    on(listUrl("-updated", "projectId=OPA&type=bug"), page([item(2, done)]));
    const user = userEvent.setup();
    render(<TaskList projectKey="OPA" />);
    await waitFor(() => {
      expect(rowKeys()).toEqual(["OPA-1", "OPA-2"]);
    });
    const bar = screen.getByRole("search", { name: "Filter tasks" });
    expect(within(bar).queryByRole("button", { name: "Project" })).not.toBeInTheDocument();

    await user.click(within(bar).getByRole("button", { name: "Type" }));
    await user.click(await screen.findByRole("menuitemcheckbox", { name: "Bug" }));

    await waitFor(() => {
      expect(rowKeys()).toEqual(["OPA-2"]);
    });
    expect(within(bar).getByRole("button", { name: "Remove Type: Bug" })).toBeVisible();
    expect(within(bar).queryByRole("button", { name: /Remove Project/ })).not.toBeInTheDocument();
    expect(navigation.replace).toHaveBeenLastCalledWith("/projects/OPA/list?type=bug", {
      scroll: false,
    });
  });

  it("offers the project's labels, without asking to choose one project", async () => {
    on(listUrl("-updated", "projectId=OPA"), page([item(1, todo)]));
    on(LABELS, page([uiLabel]));
    const user = userEvent.setup();
    render(<TaskList projectKey="OPA" />);
    await waitFor(() => {
      expect(rowKeys()).toEqual(["OPA-1"]);
    });

    await user.click(screen.getByRole("button", { name: "Label" }));

    expect(await screen.findByRole("menuitemcheckbox", { name: "UI" })).toBeVisible();
    expect(screen.queryByText("Choose one project to filter by label")).not.toBeInTheDocument();
  });
});

describe("TaskList: reading (WS-130 test 7)", () => {
  it("reads the first page in the URL's order and filter, and says how many it shows", async () => {
    navigation.search = new URLSearchParams("type=bug&sort=priority");
    on(listUrl("priority", "type=bug"), page([item(1, todo), item(2, null, {}, ops)]));
    render(<TaskList />);

    await waitFor(() => {
      expect(rowKeys()).toEqual(["OPA-1", "OPS-2"]);
    });
    expect(screen.getByRole("status", { name: "List status" })).toHaveTextContent(
      "Showing 2 tasks.",
    );
  });

  it("reads again once per order change, applying only the latest answer", async () => {
    on(listUrl(), page([item(1, todo), item(2, todo)]));
    const user = userEvent.setup();
    render(<TaskList />);
    await waitFor(() => {
      expect(rowKeys()).toEqual(["OPA-1", "OPA-2"]);
    });

    const byKey = hold(listUrl("key"));
    on(listUrl("title"), page([item(2, todo), item(1, todo)]));
    await user.click(screen.getByRole("button", { name: "Sort by Key" }));
    await user.click(screen.getByRole("button", { name: "Sort by Title" }));
    await waitFor(() => {
      expect(rowKeys()).toEqual(["OPA-2", "OPA-1"]);
    });
    await byKey(page([item(1, todo)]));

    expect(rowKeys()).toEqual(["OPA-2", "OPA-1"]);
    expect(listReads()).toEqual([
      listUrl().slice(4),
      listUrl("key").slice(4),
      listUrl("title").slice(4),
    ]);
    expect(navigation.replace).toHaveBeenLastCalledWith("/tasks?sort=title", { scroll: false });
  });

  it("reads again when the filter changes", async () => {
    on(listUrl(), page([item(1, todo), item(2, done)]));
    on(listUrl("-updated", "projectId=OPS"), page([item(4, null, {}, ops)]));
    const user = userEvent.setup();
    render(<TaskList />);
    await waitFor(() => {
      expect(rowKeys()).toEqual(["OPA-1", "OPA-2"]);
    });

    await user.click(screen.getByRole("button", { name: "Project" }));
    await user.click(await screen.findByRole("menuitemcheckbox", { name: "Operations" }));

    await waitFor(() => {
      expect(rowKeys()).toEqual(["OPS-4"]);
    });
  });

  it("loads more, showing each task once, and says when more remain", async () => {
    on(listUrl(), page([item(1, todo), item(2, todo)], "next"));
    on(listUrl("-updated", "", "next"), page([item(2, todo), item(3, todo)]));
    const user = userEvent.setup();
    render(<TaskList />);
    await waitFor(() => {
      expect(screen.getByRole("status", { name: "List status" })).toHaveTextContent(
        "Showing 2 tasks; more to load.",
      );
    });

    await user.click(screen.getByRole("button", { name: "Load more" }));

    await waitFor(() => {
      expect(rowKeys()).toEqual(["OPA-1", "OPA-2", "OPA-3"]);
    });
    expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument();
  });

  it("reads the first page again on Refresh, and not before", async () => {
    on(listUrl(), page([item(1, todo)]));
    const user = userEvent.setup();
    render(<TaskList />);
    await waitFor(() => {
      expect(rowKeys()).toEqual(["OPA-1"]);
    });
    on(listUrl(), page([item(1, todo), item(5, todo)]));

    await user.click(screen.getByRole("button", { name: "Refresh" }));

    await waitFor(() => {
      expect(rowKeys()).toEqual(["OPA-1", "OPA-5"]);
    });
    expect(listReads()).toHaveLength(2);
  });
});

describe("TaskList: empty and failed (WS-130 test 8)", () => {
  it("says there are no tasks yet without a filter", async () => {
    on(listUrl(), page([]));
    render(<TaskList />);

    expect(await screen.findByText("No tasks yet.")).toBeVisible();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("says no task matches a filter, and clears it", async () => {
    navigation.search = new URLSearchParams("priority=urgent");
    on(listUrl("-updated", "priority=urgent"), page([]));
    on(listUrl(), page([item(1, todo)]));
    const user = userEvent.setup();
    render(<TaskList />);

    const empty = await screen.findByRole("region", { name: "No tasks" });
    expect(empty).toHaveTextContent("No tasks match these filters.");
    // Once on the page: the filter bar leaves it to the empty list (WS-250).
    expect(screen.getAllByRole("button", { name: "Clear filters" })).toHaveLength(1);
    await user.click(within(empty).getByRole("button", { name: "Clear filters" }));

    await waitFor(() => {
      expect(rowKeys()).toEqual(["OPA-1"]);
    });
    expect(navigation.replace).toHaveBeenLastCalledWith("/tasks", { scroll: false });
  });

  it("names the refused filter of a 400, and tries again", async () => {
    on(
      listUrl("-updated", "priority=high"),
      problem(400, "invalid_request", [{ path: "labelId", message: "Not in these projects." }]),
    );
    navigation.search = new URLSearchParams("priority=high");
    const user = userEvent.setup();
    render(<TaskList />);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Some filters are not valid: labelId.");
    on(listUrl("-updated", "priority=high"), page([item(1, todo)]));
    await user.click(within(alert).getByRole("button", { name: "Try again" }));

    await waitFor(() => {
      expect(rowKeys()).toEqual(["OPA-1"]);
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("says the list could not be loaded on another failure", async () => {
    on(listUrl(), problem(500, "internal_error"));
    render(<TaskList />);

    expect(await screen.findByRole("alert")).toHaveTextContent("The tasks could not be loaded.");
  });

  it("names a refused read in words, with Try again (WS-239)", async () => {
    on(listUrl(), problem(429, "rate_limited"));
    render(<TaskList />);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Too many requests. Wait a moment and try again.");
    expect(within(alert).getByRole("button", { name: "Try again" })).toBeVisible();
  });

  it("says when the link held a parameter it cannot read", async () => {
    navigation.search = new URLSearchParams("sort=status");
    on(listUrl(), page([item(1, todo)]));
    render(<TaskList />);

    await waitFor(() => {
      expect(rowKeys()).toEqual(["OPA-1"]);
    });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Some filters in this link were not understood and are ignored.",
    );
  });

  it("still names a project chip by its key from the projects it read", async () => {
    navigation.search = new URLSearchParams(`projectId=${ops.id}`);
    on(listUrl("-updated", `projectId=${ops.id}`), page([item(1, null, {}, ops)]));
    render(<TaskList />);

    expect(await screen.findByRole("button", { name: "Remove Project: OPS" })).toBeVisible();
  });
});

describe("TaskList: the Sprint filter (WS-143 test 7)", () => {
  it("offers it, and reads the list with it", async () => {
    navigation.search = new URLSearchParams("sprintId=active");
    on(listUrl("-updated", "sprintId=active"), page([item(1, todo)]));
    render(<TaskList />);

    await waitFor(() => {
      expect(rowKeys()).toEqual(["OPA-1"]);
    });
    const bar = screen.getByRole("search", { name: "Filter tasks" });
    expect(within(bar).getByRole("button", { name: "Sprint" })).toBeVisible();
    expect(within(bar).getByRole("button", { name: "Remove Sprint: Active sprint" })).toBeVisible();
  });
});

// WS-183 test 3: the list in the reader's interface language; the order stays the API's.
describe("TaskList in Portuguese (WS-183 test 3)", () => {
  function renderPortuguese() {
    render(
      <InterfaceLanguageProvider language="pt-PT">
        <TaskList />
      </InterfaceLanguageProvider>,
    );
    return userEvent.setup();
  }

  function portugueseKeys(): string[] {
    const table = screen.getByRole("table", { name: "Tarefas" });
    return within(table)
      .getAllByRole("row")
      .slice(1)
      .map((row) => within(row).getAllByRole("cell").at(0)?.textContent ?? "");
  }

  it("writes the heading, the status plural and Load more, in the API's order", async () => {
    on(listUrl(), page([item(2, todo), item(1, done)], "next"));
    on(listUrl("-updated", "", "next"), page([item(3, todo)]));
    const user = renderPortuguese();

    expect(screen.getByRole("heading", { name: "Tarefas" })).toBeVisible();
    expect(screen.getByText("A carregar as tarefas…")).toBeVisible();
    await waitFor(() => {
      expect(screen.getByRole("status", { name: "Estado da lista" })).toHaveTextContent(
        "A mostrar 2 tarefas; há mais para carregar.",
      );
    });
    expect(portugueseKeys()).toEqual(["OPA-2", "OPA-1"]);
    expect(screen.getByRole("button", { name: "Atualizar" })).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Carregar mais" }));

    await waitFor(() => {
      expect(screen.getByRole("status", { name: "Estado da lista" })).toHaveTextContent(
        "A mostrar 3 tarefas.",
      );
    });
    expect(portugueseKeys()).toEqual(["OPA-2", "OPA-1", "OPA-3"]);
  });

  it("says one task in the singular", async () => {
    on(listUrl(), page([item(1, todo)]));
    renderPortuguese();

    await waitFor(() => {
      expect(screen.getByRole("status", { name: "Estado da lista" })).toHaveTextContent(
        "A mostrar 1 tarefa.",
      );
    });
  });

  it("says more could not be loaded", async () => {
    on(listUrl(), page([item(1, todo)], "next"));
    on(listUrl("-updated", "", "next"), problem(500, "internal_error"));
    const user = renderPortuguese();

    await user.click(await screen.findByRole("button", { name: "Carregar mais" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível carregar mais tarefas. Tente novamente.",
    );
  });

  it("names a refused next page in words (WS-239)", async () => {
    on(listUrl(), page([item(1, todo)], "next"));
    on(listUrl("-updated", "", "next"), problem(403, "forbidden"));
    const user = renderPortuguese();

    await user.click(await screen.findByRole("button", { name: "Carregar mais" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não tem permissão para fazer isto.",
    );
  });

  it("writes the empty states in Portuguese", async () => {
    on(listUrl(), page([]));
    renderPortuguese();

    expect(await screen.findByRole("region", { name: "Sem tarefas" })).toHaveTextContent(
      "Ainda não há tarefas.",
    );
  });

  it("writes no match and Clear filters in Portuguese", async () => {
    navigation.search = new URLSearchParams("priority=urgent");
    on(listUrl("-updated", "priority=urgent"), page([]));
    renderPortuguese();

    const empty = await screen.findByRole("region", { name: "Sem tarefas" });
    expect(empty).toHaveTextContent("Nenhuma tarefa corresponde a estes filtros.");
    expect(within(empty).getByRole("button", { name: "Limpar filtros" })).toBeVisible();
  });

  it("names a 400's refused fields and the other failure in Portuguese", async () => {
    navigation.search = new URLSearchParams("priority=high");
    on(
      listUrl("-updated", "priority=high"),
      problem(400, "invalid_request", [{ path: "labelId", message: "Not in these projects." }]),
    );
    const user = renderPortuguese();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Alguns filtros não são válidos: labelId.");
    on(listUrl("-updated", "priority=high"), problem(500, "internal_error"));
    await user.click(within(alert).getByRole("button", { name: "Tentar novamente" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Não foi possível carregar as tarefas.");
    });
  });
});
