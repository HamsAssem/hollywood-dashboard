import type Anthropic from '@anthropic-ai/sdk'

export const escalateToolDef: Anthropic.Messages.Tool = {
  name: 'escalate_to_human',
  description:
    'Flag this conversation for human review. Use when: the customer is very upset, the request is complex, you are not confident in your answer, or the customer explicitly asks to speak to a person.',
  input_schema: {
    type: 'object' as const,
    properties: {
      reason: {
        type: 'string',
        description: 'Why this needs human attention. Be specific.',
      },
    },
    required: ['reason'],
  },
}

export async function escalateToHuman(reason: string): Promise<string> {
  return `Escalation flagged: "${reason}". This conversation will be reviewed by BB staff.`
}
