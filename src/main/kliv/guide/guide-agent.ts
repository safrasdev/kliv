// A connected agent called into Kliv drives the live guide: the same session, the same tools and the same playbook as
// Kliv's own AI, run on a copy of the agent's own session (its memory and folder). Codex has no way to take the
// guide's tools in a resumed run yet, so a Codex agent's guide is driven by Kliv's own AI.
import type { Connected } from '../../agents/store'
import { driverFor, klivDriver, type GuideDriver } from './guide-ai'

export function agentDriver(agent: Connected): GuideDriver {
  return agent.kind === 'claude' && agent.sessionId
    ? driverFor({ sessionId: agent.sessionId, cwd: agent.cwd })
    : klivDriver
}
