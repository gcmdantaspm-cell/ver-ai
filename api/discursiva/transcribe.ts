import {
  transcribeDiscursiva,
  TranscribeRequestPayload,
} from "../_lib/discursivaService";
import { readNodeJsonBody, sendJson, setCorsHeaders } from "../_lib/httpHelper";

export const config = {
  maxDuration: 60,
  api: {
    bodyParser: {
      sizeLimit: "10mb",
    },
  },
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
    const body = await readNodeJsonBody<TranscribeRequestPayload>(req);
    const result = await transcribeDiscursiva(body);
    sendJson(res, 200, result);
  } catch (err: any) {
    const message =
      err?.message || "Falha ao transcrever a folha manuscrita.";
    sendJson(res, 500, { error: message });
  }
}
