"use client";

import { useRouter } from "next/navigation";
import { type SubmitEvent, useEffect, useState, useSyncExternalStore } from "react";

import { FieldHelp } from "@/components/field-help/field-help";
import { useInterfaceLanguage } from "@/components/interface-language";
import { waitSentence } from "@/components/signed-out-wait";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiFailure, callApi } from "@/lib/api-client";
import { problemSentence } from "@/lib/i18n/problem-sentence";
import { acceptLinkContract } from "@/lib/schemas/auth";

type Field = "password" | "confirmation";

/**
 * The token in the address fragment, read once and remembered. The fragment is cleared from
 * the address bar right after, so a later read would find nothing. A store of its own per form
 * (rather than module state) keeps one visit from seeing another's token.
 */
function createFragmentStore() {
  let token: string | null | undefined;
  return {
    subscribe: () => () => undefined,
    getSnapshot: (): string | null => {
      if (token === undefined) {
        const fragment = window.location.hash.replace(/^#/, "");
        token = fragment === "" ? null : fragment;
      }
      return token;
    },
    // The fragment does not exist on the server: render nothing until the page is mounted.
    getServerSnapshot: (): undefined => undefined,
  };
}

/**
 * Sets the password for a one-time link (WS-019). The token is read from the address
 * fragment, which a browser never sends to a server, and is removed from the address bar at
 * once. It is sent once, in the body of the request, when the password is chosen.
 */
export function AcceptForm() {
  const router = useRouter();
  const { t } = useInterfaceLanguage();
  const [store] = useState(createFragmentStore);
  const token = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (token !== null && token !== undefined) {
      window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
    }
  }, [token]);

  if (token === undefined) {
    return null;
  }
  if (token === null) {
    return <p role="alert">{t("signedOut.accept.invalidLink")}</p>;
  }
  // `token` is known here, but not inside `onSubmit`, a closure TypeScript does not narrow.
  const linkToken = token;

  async function onSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    // Checked here and never sent: the confirmation is a typing aid, not data.
    if (password !== confirmation) {
      setErrors({ confirmation: t("signedOut.mismatch") });
      return;
    }
    setErrors({});
    setPending(true);

    try {
      const accepted = await callApi(acceptLinkContract, { body: { token: linkToken, password } });
      // The password is set either way; without a session, the person signs in (WS-057).
      if (!accepted.signedIn) {
        router.push("/sign-in?notice=password-set");
        return;
      }
      router.push("/");
      router.refresh();
    } catch (failure) {
      if (!(failure instanceof ApiFailure)) {
        // A lost response may come after the password was saved (WS-057).
        setFormError(t("signedOut.accept.unconfirmed"));
      } else if (failure.status === 404) {
        setFormError(t("signedOut.accept.noLongerValid"));
      } else if (failure.status === 429) {
        setFormError(waitSentence(t, failure.retryAfter));
      } else if (failure.status === 400) {
        // The page's sentence for the field, never the wire's `message` (WT-22 decision 7).
        if (failure.errors.some((error) => error.path === "password")) {
          setErrors({ password: t("signedOut.passwordInvalid") });
        } else {
          setFormError(t("signedOut.check"));
        }
      } else if (failure.status >= 500) {
        setFormError(t("signedOut.accept.unconfirmed"));
      } else {
        setFormError(problemSentence(failure, t, { fallback: "signedOut.failed" }));
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={(event) => void onSubmit(event)} className="grid gap-4" noValidate>
      <div className="grid gap-1.5">
        <div className="flex items-center gap-1">
          <label htmlFor="accept-password" className="text-sm font-medium">
            {t("signedOut.password")}
          </label>
          <FieldHelp field="password" />
        </div>
        <Input
          id="accept-password"
          name="password"
          type="password"
          autoComplete="new-password"
          required
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
          }}
          aria-invalid={errors.password === undefined ? undefined : true}
          aria-describedby={errors.password === undefined ? undefined : "accept-password-error"}
        />
        {errors.password !== undefined && (
          <p id="accept-password-error" className="text-sm text-destructive">
            {errors.password}
          </p>
        )}
      </div>
      <div className="grid gap-1.5">
        <label htmlFor="accept-confirmation" className="text-sm font-medium">
          {t("signedOut.confirmPassword")}
        </label>
        <Input
          id="accept-confirmation"
          name="confirmation"
          type="password"
          autoComplete="new-password"
          required
          value={confirmation}
          onChange={(event) => {
            setConfirmation(event.target.value);
          }}
          aria-invalid={errors.confirmation === undefined ? undefined : true}
          aria-describedby={
            errors.confirmation === undefined ? undefined : "accept-confirmation-error"
          }
        />
        {errors.confirmation !== undefined && (
          <p id="accept-confirmation-error" className="text-sm text-destructive">
            {errors.confirmation}
          </p>
        )}
      </div>
      {formError !== null && (
        <p role="alert" className="text-sm text-destructive">
          {formError}
        </p>
      )}
      <Button type="submit" disabled={pending}>
        {pending ? t("signedOut.accept.pending") : t("signedOut.accept.submit")}
      </Button>
      <p className="text-sm text-muted-foreground">{t("signedOut.accept.signedOutElsewhere")}</p>
    </form>
  );
}
