// POST /api/agent — gia sư AI. Handler dùng chung ở packages/core-ai/ai.ts; ở đây nối nó với nơi
// giữ chỉ dẫn hệ thống của từng môn.
import { handleAgentRequest } from '@dhcb/core-ai/ai'
import { resolveAgentPrompt } from '../_lib/agentPrompts.js'

export default async function handler(req: Request): Promise<Response> {
  return handleAgentRequest(req, resolveAgentPrompt)
}
