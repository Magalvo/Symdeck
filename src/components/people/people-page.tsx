"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { useInterfaceLanguage } from "@/components/interface-language";
import { Page } from "@/components/page";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { usePagedList } from "@/hooks/use-paged-list";
import { ApiFailure, callApi } from "@/lib/api-client";
import type { MessageKey, T } from "@/lib/i18n";
import { problemSentence } from "@/lib/i18n/problem-sentence";
import {
  type AccountPage,
  listAccountsContract,
  type ManagedAccount,
  resetLinkContract,
  revokeInvitationContract,
  updateAccountContract,
} from "@/lib/schemas/accounts";

import { type Invited, InviteDialog } from "./invite-dialog";
import { LinkDialog, type ShownLink } from "./link-dialog";
import { PeopleTable } from "./people-table";
import { ROLE_KEY } from "./roles";

const PAGE_SIZE = 50;

function listAccounts(cursor?: string): Promise<AccountPage> {
  return callApi(listAccountsContract, { query: { limit: PAGE_SIZE, cursor } });
}

type Phase = "loading" | "error" | "ready";

type Confirmation =
  | { kind: "deactivate"; person: ManagedAccount }
  | { kind: "revoke"; person: ManagedAccount }
  | { kind: "role"; person: ManagedAccount; role: ManagedAccount["role"] };

/** What the confirmation dialog says for each change that is asked about first. */
function confirmationText(
  t: T,
  asking: Confirmation,
  isSelf: boolean,
): { title: string; description: string; action: string } {
  const { person } = asking;
  switch (asking.kind) {
    case "revoke":
      return {
        title: t("people.confirm.revoke.title", { name: person.name }),
        description: t("people.confirm.revoke.description", { email: person.email }),
        action: t("people.confirm.revoke.action"),
      };
    case "role":
      return {
        title: t("people.confirm.role.title"),
        description: t("people.confirm.role.description"),
        action: t("people.confirm.role.action"),
      };
    case "deactivate":
      return isSelf
        ? {
            title: t("people.confirm.deactivateSelf.title"),
            description: t("people.confirm.deactivateSelf.description"),
            action: t("people.confirm.deactivate.action"),
          }
        : {
            title: t("people.confirm.deactivate.title", { name: person.name }),
            description: t("people.confirm.deactivate.description"),
            action: t("people.confirm.deactivate.action"),
          };
  }
}

/** The Admin "People" page (WS-020): a client of the account management API. */
export function PeoplePage({ currentAccountId }: Readonly<{ currentAccountId: string }>) {
  const router = useRouter();
  const { t } = useInterfaceLanguage();
  const list = usePagedList<ManagedAccount>();
  const { items: people, nextCursor, loadingMore } = list;
  const [phase, setPhase] = useState<Phase>("loading");
  const [message, setMessage] = useState("");
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [shownLink, setShownLink] = useState<ShownLink | null>(null);

  const { show } = list;
  function showFirstPage(page: AccountPage) {
    show(page);
    setPhase("ready");
  }

  useEffect(() => {
    let cancelled = false;
    listAccounts().then(
      (page) => {
        if (cancelled) return;
        show(page);
        setPhase("ready");
      },
      () => {
        if (!cancelled) setPhase("error");
      },
    );
    return () => {
      cancelled = true;
    };
  }, [show]);

  function retry() {
    setPhase("loading");
    listAccounts().then(showFirstPage, () => {
      setPhase("error");
    });
  }

  async function loadMore() {
    try {
      await list.loadMore((cursor) => listAccounts(cursor));
    } catch {
      setMessage(t("people.loadMoreFailed"));
    }
  }

  function replace(updated: ManagedAccount) {
    list.update((current) =>
      current.map((person) => (person.id === updated.id ? updated : person)),
    );
  }

  /** The Admin's own session has ended if they changed their own role or deactivated themselves. */
  function leaveIfSelf(person: ManagedAccount) {
    if (person.id === currentAccountId) {
      router.replace("/sign-in");
      router.refresh();
    }
  }

  function failure(error: unknown, fallback: MessageKey) {
    setMessage(problemSentence(error, t, { fallback }));
  }

  async function changeRole(person: ManagedAccount, role: ManagedAccount["role"]) {
    try {
      const updated = await callApi(updateAccountContract, {
        params: { accountId: person.id },
        body: { role },
      });
      replace(updated);
      setMessage(t("people.roleChanged", { name: person.name, role: t(ROLE_KEY[role]) }));
      leaveIfSelf(person);
    } catch (error) {
      failure(error, "people.roleChangeFailed");
    }
  }

  async function setActive(person: ManagedAccount, active: boolean) {
    try {
      replace(
        await callApi(updateAccountContract, {
          params: { accountId: person.id },
          body: { active },
        }),
      );
      setMessage(
        active
          ? t("people.reactivated", { name: person.name })
          : t("people.deactivated", { name: person.name }),
      );
      if (!active) leaveIfSelf(person);
    } catch (error) {
      failure(error, active ? "people.reactivateFailed" : "people.deactivateFailed");
    }
  }

  async function newLink(person: ManagedAccount) {
    try {
      const { link } = await callApi(resetLinkContract, { params: { accountId: person.id } });
      setShownLink({
        kind: person.status === "invited" ? "invitation" : "reset",
        link,
      });
      setMessage(t("people.linkCreated", { name: person.name }));
    } catch {
      setMessage(t("people.linkFailed"));
    }
  }

  async function revoke(person: ManagedAccount) {
    try {
      await callApi(revokeInvitationContract, { params: { accountId: person.id } });
      list.update((current) => current.filter((other) => other.id !== person.id));
      setMessage(t("people.revoked", { name: person.name }));
    } catch (error) {
      if (error instanceof ApiFailure && error.status === 409) {
        // They accepted in the meantime: show the list as it is now.
        setMessage(t("people.alreadyAccepted", { name: person.name }));
        listAccounts().then(showFirstPage, () => undefined);
      } else {
        setMessage(t("people.revokeFailed"));
      }
    }
  }

  function invited({ account, link }: Invited) {
    // Read from the list as it is now: the dialog calls the handler of the render in which
    // it was submitted (WS-080).
    if (list.isFullyLoaded()) {
      list.add(account);
      setMessage(t("people.invited", { name: account.name }));
    } else {
      setMessage(t("people.invitedLater", { name: account.name }));
    }
    setShownLink({ kind: "invitation", link });
  }

  function confirmed() {
    const current = confirmation;
    setConfirmation(null);
    if (current?.kind === "deactivate") void setActive(current.person, false);
    if (current?.kind === "revoke") void revoke(current.person);
    if (current?.kind === "role") void changeRole(current.person, current.role);
  }

  const self = (person: ManagedAccount) => person.id === currentAccountId;
  const asking = confirmation;
  const text = asking === null ? null : confirmationText(t, asking, self(asking.person));

  return (
    <Page kind="list" className="gap-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">{t("people.title")}</h1>
        <InviteDialog onInvited={invited} />
      </div>

      <div role="status" className="min-h-5 text-sm text-muted-foreground">
        {message}
      </div>

      {phase === "loading" && (
        <div className="grid gap-2">
          <p className="text-sm text-muted-foreground">{t("people.loading")}</p>
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
        </div>
      )}

      {phase === "error" && (
        <div className="flex items-center gap-2">
          <p role="alert" className="text-sm text-destructive">
            {t("people.loadFailed")}
          </p>
          <Button variant="outline" size="sm" onClick={retry}>
            {t("people.retry")}
          </Button>
        </div>
      )}

      {phase === "ready" && (
        <>
          <PeopleTable
            people={people}
            onRoleChange={(person, role) => {
              if (self(person)) setConfirmation({ kind: "role", person, role });
              else void changeRole(person, role);
            }}
            onDeactivate={(person) => {
              setConfirmation({ kind: "deactivate", person });
            }}
            onReactivate={(person) => void setActive(person, true)}
            onCreateLink={(person) => void newLink(person)}
            onRevoke={(person) => {
              setConfirmation({ kind: "revoke", person });
            }}
          />
          {nextCursor !== null && (
            <div>
              <Button variant="outline" disabled={loadingMore} onClick={() => void loadMore()}>
                {t("people.loadMore")}
              </Button>
            </div>
          )}
        </>
      )}

      <AlertDialog
        open={asking !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmation(null);
        }}
      >
        {text !== null && (
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{text.title}</AlertDialogTitle>
              <AlertDialogDescription>{text.description}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t("people.confirm.cancel")}</AlertDialogCancel>
              <AlertDialogAction
                variant={confirmation?.kind === "role" ? "default" : "destructive"}
                onClick={confirmed}
              >
                {text.action}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        )}
      </AlertDialog>

      <LinkDialog
        shown={shownLink}
        onClose={() => {
          setShownLink(null);
        }}
      />
    </Page>
  );
}
