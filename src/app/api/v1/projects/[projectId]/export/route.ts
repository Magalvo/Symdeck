import { exportProjectContract } from "@/lib/schemas/project-export";
import { json, route } from "@/server/http/route";
import { exportProject } from "@/server/services/project-export";

export const dynamic = "force-dynamic";

export const POST = route(exportProjectContract, async ({ params: { projectId } }, { actor }) => {
  const document = await exportProject(actor, projectId);
  const response = json(document);
  const name = encodeURIComponent(`${document.project.key}.symdeck-project.json`);
  response.headers.set("Content-Disposition", `attachment; filename*=UTF-8''${name}`);
  return response;
});
