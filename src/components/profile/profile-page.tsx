"use client";

import { useRouter } from "next/navigation";
import { type SubmitEvent, useId, useState } from "react";

import { useInterfaceLanguage } from "@/components/interface-language";
import { Page } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiFailure, callApi } from "@/lib/api-client";
import {
  INTERFACE_LANGUAGE_NAMES,
  INTERFACE_LANGUAGES,
  type InterfaceLanguage,
  type MessageKey,
  type T,
} from "@/lib/i18n";
import { problemSentence, problemSentenceKey } from "@/lib/i18n/problem-sentence";
import { changePasswordContract, updateMeContract } from "@/lib/schemas/auth";

function waitMessage(t: T, retryAfter: string | null): string {
  const seconds = Number(retryAfter);
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return t("profile.waitLater");
  }
  return t("profile.waitMinutes", { count: Math.max(1, Math.ceil(seconds / 60)) });
}

/**
 * The paths of a `400` problem's field errors. The page writes its own sentence for each
 * (WT-22 decision 7): the wire's `message` is English and is not shown.
 */
function failedFields(failure: ApiFailure): ReadonlySet<string> {
  return new Set(failure.errors.map((error) => error.path));
}

function Field({
  label,
  error,
  ...input
}: Readonly<{
  label: string;
  error: string | undefined;
  name: string;
  type: "text" | "password";
  autoComplete: string;
  value: string;
  onChange: (value: string) => void;
}>) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <Input
        id={id}
        name={input.name}
        type={input.type}
        autoComplete={input.autoComplete}
        required
        value={input.value}
        onChange={(event) => {
          input.onChange(event.target.value);
        }}
        aria-invalid={error === undefined ? undefined : true}
        aria-describedby={error === undefined ? undefined : errorId}
      />
      {error !== undefined && (
        <p id={errorId} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

function Section({
  title,
  headingId,
  children,
}: Readonly<{ title: string; headingId?: string; children: React.ReactNode }>) {
  return (
    <section className="grid gap-4 rounded-lg border p-4">
      <h2 id={headingId} className="text-lg font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

function NameForm({ name: initialName, email }: Readonly<{ name: string; email: string }>) {
  const router = useRouter();
  const { t } = useInterfaceLanguage();
  const [name, setName] = useState(initialName);
  const [error, setError] = useState<string | undefined>();
  const [status, setStatus] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(undefined);
    setStatus(null);
    setPending(true);
    try {
      await callApi(updateMeContract, { body: { name } });
      setStatus(t("profile.name.saved"));
      // The shell reads the account on the server: re-render it with the new name.
      router.refresh();
    } catch (failure) {
      if (failure instanceof ApiFailure && failure.status === 400) {
        if (failedFields(failure).has("name")) {
          setError(t("profile.name.invalid"));
        } else {
          setStatus(t("profile.name.check"));
        }
      } else {
        setStatus(problemSentence(failure, t, { fallback: "profile.failed" }));
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={(event) => void onSubmit(event)} className="grid gap-4" noValidate>
      <Field
        label={t("profile.name.label")}
        name="name"
        type="text"
        autoComplete="name"
        value={name}
        onChange={setName}
        error={error}
      />
      <div className="grid gap-0.5 text-sm">
        <span className="font-medium">{t("profile.email.label")}</span>
        <span>{email}</span>
        <span className="text-muted-foreground">{t("profile.email.fixed")}</span>
      </div>
      {status !== null && (
        <p role="status" className="text-sm">
          {status}
        </p>
      )}
      <Button type="submit" disabled={pending} className="justify-self-start">
        {t("profile.name.save")}
      </Button>
    </form>
  );
}

type PasswordField = "currentPassword" | "newPassword" | "confirmation";

function PasswordForm() {
  const { t } = useInterfaceLanguage();
  const [values, setValues] = useState<Record<PasswordField, string>>({
    currentPassword: "",
    newPassword: "",
    confirmation: "",
  });
  const [errors, setErrors] = useState<Partial<Record<PasswordField, string>>>({});
  const [status, setStatus] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const field = (key: PasswordField) => ({
    value: values[key],
    onChange: (value: string) => {
      setValues((current) => ({ ...current, [key]: value }));
    },
    error: errors[key],
  });

  async function onSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus(null);
    // Checked here and never sent: the confirmation is a typing aid, not data.
    if (values.newPassword !== values.confirmation) {
      setErrors({ confirmation: t("profile.password.mismatch") });
      return;
    }
    setErrors({});
    setPending(true);
    try {
      await callApi(changePasswordContract, {
        body: { currentPassword: values.currentPassword, newPassword: values.newPassword },
      });
      setValues({ currentPassword: "", newPassword: "", confirmation: "" });
      setStatus(t("profile.password.changed"));
    } catch (failure) {
      if (failure instanceof ApiFailure && failure.status === 429) {
        setStatus(waitMessage(t, failure.retryAfter));
      } else if (failure instanceof ApiFailure && failure.status === 400) {
        const failed = failedFields(failure);
        const known: Partial<Record<PasswordField, string>> = {
          ...(failed.has("currentPassword")
            ? {
                currentPassword:
                  values.currentPassword === ""
                    ? t("profile.password.currentRequired")
                    : t("profile.password.currentWrong"),
              }
            : {}),
          ...(failed.has("newPassword") ? { newPassword: t("profile.password.newInvalid") } : {}),
        };
        setErrors(known);
        if (Object.keys(known).length === 0) {
          setStatus(t("profile.password.check"));
        }
      } else {
        // No response, too, reads the fallback.
        setStatus(problemSentence(failure, t, { fallback: "profile.failed" }));
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={(event) => void onSubmit(event)} className="grid gap-4" noValidate>
      <Field
        label={t("profile.password.current")}
        name="currentPassword"
        type="password"
        autoComplete="current-password"
        {...field("currentPassword")}
      />
      <Field
        label={t("profile.password.new")}
        name="newPassword"
        type="password"
        autoComplete="new-password"
        {...field("newPassword")}
      />
      <Field
        label={t("profile.password.confirm")}
        name="confirmation"
        type="password"
        autoComplete="new-password"
        {...field("confirmation")}
      />
      {status !== null && (
        <p role="status" className="text-sm">
          {status}
        </p>
      )}
      <Button type="submit" disabled={pending} className="justify-self-start">
        {t("profile.password.submit")}
      </Button>
    </form>
  );
}

/**
 * The interface language switch (WS-179). The page follows the choice at once; a failed save
 * puts back the language the account still holds.
 */
function LanguageForm({ labelledBy }: Readonly<{ labelledBy: string }>) {
  const router = useRouter();
  const { language, setLanguage, t } = useInterfaceLanguage();
  // A key, not a sentence: it is said in the language the page went back to.
  const [failed, setFailed] = useState<MessageKey | null>(null);
  const [pending, setPending] = useState(false);

  async function choose(next: InterfaceLanguage) {
    if (next === language) return;
    const previous = language;
    setFailed(null);
    setPending(true);
    setLanguage(next);
    try {
      await callApi(updateMeContract, { body: { interfaceLanguage: next } });
      // The server components and the title follow the stored language.
      router.refresh();
    } catch (failure) {
      setLanguage(previous);
      setFailed(problemSentenceKey(failure, { fallback: "profile.language.failed" }));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="grid gap-2">
      <div role="radiogroup" aria-labelledby={labelledBy} className="flex flex-wrap gap-4">
        {INTERFACE_LANGUAGES.map((option) => (
          <label key={option} className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name="interfaceLanguage"
              value={option}
              lang={option}
              checked={language === option}
              disabled={pending}
              onChange={() => void choose(option)}
              className="size-4 accent-primary"
            />
            <span lang={option}>{INTERFACE_LANGUAGE_NAMES[option]}</span>
          </label>
        ))}
      </div>
      {failed !== null && (
        <p role="status" className="text-sm text-destructive">
          {t(failed)}
        </p>
      )}
    </div>
  );
}

/** The signed-in person's own name, interface language and password (WS-021, WS-179). */
export function ProfilePage({ name, email }: Readonly<{ name: string; email: string }>) {
  const { t } = useInterfaceLanguage();
  const languageHeading = useId();
  return (
    <Page kind="form" className="gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">{t("profile.title")}</h1>
      <Section title={t("profile.name.section")}>
        <NameForm name={name} email={email} />
      </Section>
      <Section title={t("profile.language.section")} headingId={languageHeading}>
        <LanguageForm labelledBy={languageHeading} />
      </Section>
      <Section title={t("profile.password.section")}>
        <PasswordForm />
      </Section>
    </Page>
  );
}
