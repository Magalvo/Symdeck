import {
  acquireWorkItemContract,
  inspectWorkItemContract,
  releaseWorkItemContract,
  renewWorkItemContract,
} from "@/lib/schemas/work-item-reservations";
import { json, noContent, route } from "@/server/http/route";
import {
  acquireWorkItem,
  inspectWorkItem,
  releaseWorkItem,
  renewWorkItem,
} from "@/server/services/work-item-reservations";

export const dynamic = "force-dynamic";

export const GET = route(inspectWorkItemContract, async ({ params }, { actor }) =>
  json(await inspectWorkItem(actor, params)),
);

export const POST = route(acquireWorkItemContract, async ({ params, body }, { actor }) =>
  json(await acquireWorkItem(actor, params, body)),
);

export const PATCH = route(renewWorkItemContract, async ({ params, body }, { actor }) =>
  json(await renewWorkItem(actor, params, body)),
);

export const DELETE = route(releaseWorkItemContract, async ({ params, body }, { actor }) => {
  await releaseWorkItem(actor, params, body);
  return noContent();
});
