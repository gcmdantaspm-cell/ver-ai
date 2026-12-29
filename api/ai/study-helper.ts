import { runStudyHelperServer } from "../_lib/discursivaService";
import { readNodeJsonBody, sendJson, setCorsHeaders } from "../_lib/httpHelper";

export const config = {
  maxDuration: 60,
};

export default async function handler(req: any, res: any) {
  setCorsHeaders(res);

  if (req.method === "OPTIONS") {
    res.statusCode = 200;
    res.end();
    return;
  }

  if (req.method !== "POST") {
    sendJson(res, 405, { error: "Método não permitido. Use POST." });
    return;
  }

  try {
    const body = await readNodeJsonBody<any>(req);
    const result = await runStudyHelperServer(body);
    sendJson(res, 200, result);
  } catch (err: any) {
    sendJson(res, 500, {
      error: err?.message || "Falha ao processar solicitação de estudo.",
    });
  }
}
