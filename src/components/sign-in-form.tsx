"use client";

import { type SubmitEvent, useState } from "react";

import { useInterfaceLanguage } from "@/components/interface-language";
import { waitSentence } from "@/components/signed-out-wait";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiFailure, callApi } from "@/lib/api-client";
import { problemSentence } from "@/lib/i18n/problem-sentence";
import { signInContract } from "@/lib/schemas/auth";

/** Sign-in form (WS-017). Uses the same public API as everyone else. */
export function SignInForm({ next }: Readonly<{ next: string }>) {
  const { t } = useInterfaceLanguage();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    setPending(true);

    try {
      await callApi(signInContract, { body: { email, password } });
      // A full load, not a client navigation: the server must render with the new cookie.
      // `next` was checked by `safeNextPath` on the server: a path inside the app.
      window.location.assign(next);
    } catch (failure) {
      if (failure instanceof ApiFailure && failure.status === 401) {
        setMessage(t("signedOut.signIn.invalid"));
      } else if (failure instanceof ApiFailure && failure.status === 429) {
        setMessage(waitSentence(t, failure.retryAfter));
      } else {
        // Every 401 above reads the same, so the sentence never says whether the email
        // exists; what reaches here does not depend on the email (WS-239).
        setMessage(problemSentence(failure, t, { fallback: "signedOut.failed" }));
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={(event) => void onSubmit(event)} className="grid gap-4" noValidate>
      <div className="grid gap-1.5">
        <label htmlFor="sign-in-email" className="text-sm font-medium">
          {t("signedOut.email")}
        </label>
        <Input
          id="sign-in-email"
          name="email"
          type="email"
          autoComplete="username"
          required
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
          }}
        />
      </div>
      <div className="grid gap-1.5">
        <label htmlFor="sign-in-password" className="text-sm font-medium">
          {t("signedOut.password")}
        </label>
        <Input
          id="sign-in-password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
          }}
        />
      </div>
      {message !== null && (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      )}
      <Button type="submit" disabled={pending}>
        {pending ? t("signedOut.signIn.pending") : t("signedOut.signIn.submit")}
      </Button>
      <p className="text-sm text-muted-foreground">{t("signedOut.signIn.forgot")}</p>
    </form>
  );
}
