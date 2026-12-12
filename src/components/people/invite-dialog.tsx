"use client";

import { useState } from "react";

import { FieldHelp } from "@/components/field-help/field-help";
import { useInterfaceLanguage } from "@/components/interface-language";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ApiFailure, callApi } from "@/lib/api-client";
import type { SuccessOf } from "@/lib/contract-client/core";
import type { MessageKey } from "@/lib/i18n";
import { problemSentenceKey } from "@/lib/i18n/problem-sentence";
import { inviteAccountContract, inviteRequestSchema } from "@/lib/schemas/accounts";

import { ROLE_KEY, ROLE_OPTIONS } from "./roles";

type Invited = SuccessOf<typeof inviteAccountContract>;
type Field = "name" | "email" | "role";

const FIELD_ERROR: Record<Field, MessageKey> = {
  name: "people.invite.nameTooLong",
  email: "people.invite.emailInvalid",
  role: "people.invite.roleInvalid",
};

/** The "Invite person" button and the dialog it opens. */
export function InviteDialog({ onInvited }: Readonly<{ onInvited: (invited: Invited) => void }>) {
  const { t } = useInterfaceLanguage();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("member");
  const [errors, setErrors] = useState<Partial<Record<Field, MessageKey>>>({});
  const [formError, setFormError] = useState<MessageKey | null>(null);
  const [pending, setPending] = useState(false);

  function reset() {
    setName("");
    setEmail("");
    setRole("member");
    setErrors({});
    setFormError(null);
  }

  async function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const parsed = inviteRequestSchema.safeParse({ name, email, role });
    if (!parsed.success) {
      setErrors({
        ...(name.trim() === ""
          ? { name: "people.invite.nameRequired" as const }
          : parsed.error.issues.some((issue) => issue.path[0] === "name")
            ? { name: "people.invite.nameTooLong" as const }
            : {}),
        ...(parsed.error.issues.some((issue) => issue.path[0] === "email")
          ? { email: "people.invite.emailInvalid" as const }
          : {}),
      });
      return;
    }
    setErrors({});
    setPending(true);

    try {
      const invited = await callApi(inviteAccountContract, { body: parsed.data });
      setOpen(false);
      reset();
      onInvited(invited);
    } catch (error) {
      if (error instanceof ApiFailure && error.status === 409) {
        setFormError("people.invite.duplicate");
      } else if (error instanceof ApiFailure && error.status === 400) {
        const next: Partial<Record<Field, MessageKey>> = {};
        for (const fieldError of error.errors) {
          if (
            fieldError.path === "name" ||
            fieldError.path === "email" ||
            fieldError.path === "role"
          ) {
            next[fieldError.path] = FIELD_ERROR[fieldError.path];
          }
        }
        setErrors(next);
        if (Object.keys(next).length === 0) setFormError("people.invite.check");
      } else {
        setFormError(problemSentenceKey(error, { fallback: "people.invite.failed" }));
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) reset();
      }}
    >
      <DialogTrigger asChild>
        <Button>{t("people.invite.open")}</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("people.invite.title")}</DialogTitle>
          <DialogDescription>{t("people.invite.description")}</DialogDescription>
        </DialogHeader>
        <form onSubmit={(event) => void submit(event)} className="grid gap-4" noValidate>
          <div className="grid gap-1.5">
            <label htmlFor="invite-name" className="text-sm font-medium">
              {t("people.invite.name")}
            </label>
            <Input
              id="invite-name"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
              }}
              aria-invalid={errors.name === undefined ? undefined : true}
              autoComplete="off"
            />
            {errors.name !== undefined && (
              <p className="text-sm text-destructive">{t(errors.name)}</p>
            )}
          </div>
          <div className="grid gap-1.5">
            <label htmlFor="invite-email" className="text-sm font-medium">
              {t("people.invite.email")}
            </label>
            <Input
              id="invite-email"
              type="email"
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
              }}
              aria-invalid={errors.email === undefined ? undefined : true}
              autoComplete="off"
            />
            {errors.email !== undefined && (
              <p className="text-sm text-destructive">{t(errors.email)}</p>
            )}
          </div>
          <div className="grid gap-1.5">
            <div className="flex items-center gap-1">
              <span id="invite-role-label" className="text-sm font-medium">
                {t("people.invite.role")}
              </span>
              <FieldHelp field="personRole" />
            </div>
            <Select value={role} onValueChange={setRole}>
              <SelectTrigger aria-labelledby="invite-role-label">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ROLE_OPTIONS.map((option) => (
                  <SelectItem key={option} value={option}>
                    {t(ROLE_KEY[option])}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {errors.role !== undefined && (
              <p className="text-sm text-destructive">{t(errors.role)}</p>
            )}
          </div>
          <p className="text-sm text-muted-foreground">{t("people.invite.hint")}</p>
          {formError !== null && (
            <p role="alert" className="text-sm text-destructive">
              {t(formError)}
            </p>
          )}
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? t("people.invite.pending") : t("people.invite.submit")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export type { Invited };
